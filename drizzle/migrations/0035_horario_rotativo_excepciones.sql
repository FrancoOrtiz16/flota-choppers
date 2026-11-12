-- Horario rotativo (un turno cada N días, p. ej. día por medio) y cambios de horario por fecha.
-- El turno de un chopper en una fecha se decide aquí, en este orden:
--   1) cambio por fecha (turnos_excepciones), 2) rotativo desde su fecha de referencia, 3) horario semanal (lun…dom).
-- turno_programado (Asistencia, fuera de turno / Reconocimiento) y choppers_resumen.semana (Flota, Mapas, cobertura)
-- usan la misma función turno_en_fecha.

ALTER TABLE public.choppers
  ADD COLUMN rotativo_turno text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD COLUMN rotativo_cada smallint,
  ADD COLUMN rotativo_desde date,
  ADD CONSTRAINT choppers_rotativo_ok CHECK (
    (rotativo_turno IS NULL AND rotativo_cada IS NULL AND rotativo_desde IS NULL)
    OR (rotativo_turno IS NOT NULL AND rotativo_cada BETWEEN 2 AND 14 AND rotativo_desde IS NOT NULL));
COMMENT ON COLUMN public.choppers.rotativo_desde IS 'Día en que le toca trabajar; desde ahí trabaja cada rotativo_cada días y los demás quedan LIB. Antes de esa fecha rige el horario semanal.';

CREATE TABLE public.turnos_excepciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id) ON DELETE CASCADE,
  fecha date NOT NULL,
  turno text NOT NULL REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  motivo text NOT NULL DEFAULT '' CHECK (length(motivo) <= 300),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT turnos_excepciones_unico UNIQUE (chopper_id, fecha)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.turnos_excepciones TO authenticated;
GRANT ALL ON public.turnos_excepciones TO service_role;
ALTER TABLE public.turnos_excepciones ENABLE ROW LEVEL SECURITY;
CREATE POLICY turnos_excepciones_select ON public.turnos_excepciones FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY turnos_excepciones_insert ON public.turnos_excepciones FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte'));
CREATE POLICY turnos_excepciones_update ON public.turnos_excepciones FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte'));
CREATE POLICY turnos_excepciones_delete ON public.turnos_excepciones FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte'));
CREATE TRIGGER turnos_excepciones_audit AFTER INSERT OR UPDATE OR DELETE ON public.turnos_excepciones
  FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('turnos_excepciones');

-- Regla única: turno de un chopper en una fecha a partir de los datos de su fila.
CREATE OR REPLACE FUNCTION public.turno_en_fecha(_chopper uuid, _semanal text[], _rot_turno text, _rot_cada int, _rot_desde date, _fecha date)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(
    (SELECT e.turno FROM public.turnos_excepciones e WHERE e.chopper_id = _chopper AND e.fecha = _fecha),
    CASE
      WHEN _rot_turno IS NOT NULL AND _fecha >= _rot_desde
        THEN CASE WHEN (_fecha - _rot_desde) % _rot_cada = 0 THEN _rot_turno ELSE 'LIB' END
      ELSE _semanal[extract(isodow FROM _fecha)::int]
    END)
$$;
REVOKE EXECUTE ON FUNCTION public.turno_en_fecha(uuid, text[], text, int, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.turno_en_fecha(uuid, text[], text, int, date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.turno_programado(_chopper uuid, _fecha date) RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.turno_en_fecha(c.id, ARRAY[c.lun,c.mar,c.mie,c.jue,c.vie,c.sab,c.dom], c.rotativo_turno, c.rotativo_cada, c.rotativo_desde, _fecha)
  FROM public.choppers c WHERE c.id = _chopper
$$;

-- Turno de cada chopper en las fechas pedidas (lista de activos por Slack: hoy, mañana o cualquier día).
CREATE OR REPLACE FUNCTION public.turnos_en_fechas(_fechas date[])
RETURNS TABLE (fecha date, chopper_id uuid, turno text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT f.fecha, c.id,
    public.turno_en_fecha(c.id, ARRAY[c.lun,c.mar,c.mie,c.jue,c.vie,c.sab,c.dom], c.rotativo_turno, c.rotativo_cada, c.rotativo_desde, f.fecha)
  FROM unnest(_fechas) AS f(fecha) CROSS JOIN public.choppers c
$$;
REVOKE EXECUTE ON FUNCTION public.turnos_en_fechas(date[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.turnos_en_fechas(date[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.turno_uso(_codigo text)
RETURNS int LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT count(*)::int FROM public.choppers WHERE _codigo IN (lun,mar,mie,jue,vie,sab,dom) OR rotativo_turno = _codigo
$$;

-- lun…dom siguen siendo el horario semanal base (el que se edita). «semana» es el turno real de cada día de la
-- semana en curso (lunes = semana_desde, hora de Caracas) con rotativo y cambios por fecha; horas, días y la
-- alerta de días por confirmar se calculan sobre ella.
DROP VIEW public.choppers_resumen;
CREATE VIEW public.choppers_resumen WITH (security_invoker = true) AS
SELECT c.id, c.codigo, c.nombre, c.cedula, c.whatsapp, c.correo, c.flota, c.vehiculo, c.tipo, c.estado,
  c.tiene_camisa, c.firmo_contrato, c.comentarios, c.id_sistema,
  c.lun, c.mar, c.mie, c.jue, c.vie, c.sab, c.dom,
  c.created_by, c.created_at, c.updated_at,
  (SELECT coalesce(sum(t.horas_efectivas),0) FROM unnest(s.semana) d JOIN public.turnos t ON t.codigo = d) AS horas_semana,
  (SELECT count(*) FROM unnest(s.semana) d JOIN public.turnos t ON t.codigo = d WHERE t.horas_efectivas > 0)::int AS dias_semana,
  (c.estado = 'Activo' AND c.rotativo_turno IS NULL AND c.lun IS NULL AND c.mar IS NULL AND c.mie IS NULL AND c.jue IS NULL
    AND c.vie IS NULL AND c.sab IS NULL AND c.dom IS NULL) AS alerta_sin_horario,
  coalesce('NC' = ANY(s.semana), false) AS alerta_por_confirmar,
  c.rotativo_turno, c.rotativo_cada, c.rotativo_desde,
  s.semana_desde, s.semana
FROM public.choppers c
CROSS JOIN LATERAL (
  SELECT l.lunes AS semana_desde,
    ARRAY(SELECT public.turno_en_fecha(c.id, ARRAY[c.lun,c.mar,c.mie,c.jue,c.vie,c.sab,c.dom], c.rotativo_turno,
                   c.rotativo_cada, c.rotativo_desde, l.lunes + i)
          FROM generate_series(0, 6) AS i ORDER BY i) AS semana
  FROM (SELECT date_trunc('week', now() AT TIME ZONE 'America/Caracas')::date AS lunes) l
) s;
GRANT SELECT ON public.choppers_resumen TO authenticated;
