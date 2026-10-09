-- Asistencia de choppers fijos (solo administración).
-- Un fijo trabaja, por contrato, los días de su horario semanal con turno con horario. Solo se registran las excepciones:
--   · Falta: no trabajó un día de su horario. No se paga hasta compensarla.
--   · Justificada: no trabajó un día de su horario por permiso o reposo; no queda pendiente.
--   · Compensación: trabajó un día libre para pagar una falta (por defecto, la más antigua sin compensar).
-- Los días del horario sin registro cuentan como trabajados. Los cálculos viven en funciones SQL; la interfaz solo registra.

CREATE TABLE public.asistencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id) ON DELETE CASCADE,
  fecha date NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('Falta','Justificada','Compensación')),
  -- Turno programado ese día al registrar: copia del código para que el historial no cambie si luego se edita el horario.
  turno text,
  compensa_falta_id uuid UNIQUE REFERENCES public.asistencias(id) ON DELETE RESTRICT,
  nota text NOT NULL DEFAULT '',
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chopper_id, fecha),
  CONSTRAINT asistencia_compensacion CHECK ((tipo = 'Compensación') = (compensa_falta_id IS NOT NULL))
);
CREATE INDEX idx_asistencias_chopper ON public.asistencias (chopper_id, fecha);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.asistencias TO authenticated;
GRANT ALL ON public.asistencias TO service_role;
ALTER TABLE public.asistencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY asistencias_read ON public.asistencias FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY asistencias_create ON public.asistencias FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') AND registrado_por = auth.uid());
CREATE POLICY asistencias_edit ON public.asistencias FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY asistencias_remove ON public.asistencias FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- Código del turno que el chopper tiene en su horario semanal para el día de la semana de _fecha.
CREATE OR REPLACE FUNCTION public.turno_programado(_chopper uuid, _fecha date) RETURNS text
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT CASE extract(isodow FROM _fecha)::int
    WHEN 1 THEN c.lun WHEN 2 THEN c.mar WHEN 3 THEN c.mie WHEN 4 THEN c.jue
    WHEN 5 THEN c.vie WHEN 6 THEN c.sab ELSE c.dom END
  FROM public.choppers c WHERE c.id = _chopper
$$;

CREATE OR REPLACE FUNCTION public.guard_asistencias() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
  _tipo text;
  _con_horario boolean;
  _falta public.asistencias%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.chopper_id, NEW.fecha, NEW.tipo, NEW.turno, NEW.compensa_falta_id, NEW.registrado_por)
       IS DISTINCT FROM (OLD.chopper_id, OLD.fecha, OLD.tipo, OLD.turno, OLD.compensa_falta_id, OLD.registrado_por) THEN
      RAISE EXCEPTION 'Solo se puede editar la nota. Para cambiar el día, bórralo y regístralo de nuevo.';
    END IF;
    RETURN NEW;
  END IF;

  SELECT tipo INTO _tipo FROM public.choppers WHERE id = NEW.chopper_id;
  IF _tipo IS DISTINCT FROM 'Fijo' THEN
    RAISE EXCEPTION 'La asistencia solo se registra para choppers fijos.';
  END IF;
  IF NEW.fecha > (now() AT TIME ZONE 'America/Caracas')::date THEN
    RAISE EXCEPTION 'No se puede registrar asistencia de un día futuro.';
  END IF;

  NEW.turno := public.turno_programado(NEW.chopper_id, NEW.fecha);
  SELECT t.hora_inicio IS NOT NULL INTO _con_horario FROM public.turnos t WHERE t.codigo = NEW.turno;
  _con_horario := coalesce(_con_horario, false);

  IF NEW.tipo IN ('Falta','Justificada') AND NOT _con_horario THEN
    RAISE EXCEPTION 'Ese día no está en su horario: no puede ser falta.';
  END IF;

  IF NEW.tipo = 'Compensación' THEN
    IF _con_horario THEN
      RAISE EXCEPTION 'Ese día ya está en su horario: la compensación debe ser en un día libre.';
    END IF;
    IF NEW.compensa_falta_id IS NULL THEN
      SELECT a.* INTO _falta FROM public.asistencias a
      WHERE a.chopper_id = NEW.chopper_id AND a.tipo = 'Falta'
        AND NOT EXISTS (SELECT 1 FROM public.asistencias c WHERE c.compensa_falta_id = a.id)
      ORDER BY a.fecha LIMIT 1;
      IF _falta.id IS NULL THEN
        RAISE EXCEPTION 'No tiene faltas pendientes por compensar.';
      END IF;
      NEW.compensa_falta_id := _falta.id;
    ELSE
      SELECT a.* INTO _falta FROM public.asistencias a WHERE a.id = NEW.compensa_falta_id;
      IF _falta.id IS NULL OR _falta.chopper_id <> NEW.chopper_id OR _falta.tipo <> 'Falta' THEN
        RAISE EXCEPTION 'La compensación debe pagar una falta del mismo chopper.';
      END IF;
    END IF;
  ELSE
    NEW.compensa_falta_id := NULL;
  END IF;
  NEW.nota := trim(NEW.nota);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_asistencias() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER asistencias_guard BEFORE INSERT OR UPDATE ON public.asistencias FOR EACH ROW EXECUTE FUNCTION public.guard_asistencias();
CREATE TRIGGER asistencias_updated BEFORE UPDATE ON public.asistencias FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER asistencias_audit AFTER INSERT OR UPDATE OR DELETE ON public.asistencias FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('asistencias');

-- Calendario de un chopper entre dos fechas: un día por fila con su turno y su estado.
-- Estados: Trabajado, Falta (sin pagar), Falta compensada, Justificada, Compensación, Libre, Por confirmar,
-- Programado / Libre (días futuros) y Antes de su ingreso. «pedidos» ayuda a detectar faltas no registradas.
CREATE OR REPLACE FUNCTION public.asistencia_chopper(_chopper uuid, _desde date, _hasta date)
RETURNS TABLE (
  fecha date, turno text, hora_inicio time, hora_fin time, estado text, asistencia_id uuid, nota text,
  compensa_fecha date, compensada_por date, pedidos int
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'Solo administración puede ver la asistencia.';
  END IF;
  IF _hasta < _desde OR _hasta - _desde > 400 THEN
    RAISE EXCEPTION 'Rango de fechas no válido.';
  END IF;
  RETURN QUERY
  WITH dias AS (
    SELECT d::date AS fecha FROM generate_series(_desde, _hasta, interval '1 day') d
  ), base AS (
    SELECT dias.fecha, a.id AS asistencia_id, a.tipo, a.nota, a.compensa_falta_id,
           coalesce(a.turno, public.turno_programado(_chopper, dias.fecha)) AS turno
    FROM dias LEFT JOIN public.asistencias a ON a.chopper_id = _chopper AND a.fecha = dias.fecha
  )
  SELECT b.fecha, b.turno, t.hora_inicio, t.hora_fin,
    CASE
      WHEN b.tipo = 'Falta' AND comp.id IS NOT NULL THEN 'Falta compensada'
      WHEN b.tipo IS NOT NULL THEN b.tipo
      WHEN b.fecha < (SELECT (c.created_at AT TIME ZONE 'America/Caracas')::date FROM public.choppers c WHERE c.id = _chopper) THEN 'Antes de su ingreso'
      WHEN b.fecha > (now() AT TIME ZONE 'America/Caracas')::date THEN CASE WHEN t.hora_inicio IS NOT NULL THEN 'Programado' ELSE 'Libre' END
      WHEN t.hora_inicio IS NOT NULL THEN 'Trabajado'
      WHEN b.turno = 'NC' THEN 'Por confirmar'
      ELSE 'Libre'
    END,
    b.asistencia_id, b.nota,
    (SELECT f.fecha FROM public.asistencias f WHERE f.id = b.compensa_falta_id),
    comp.fecha,
    (SELECT count(*)::int FROM public.orders o
      WHERE o.chopper_id = _chopper AND NOT o.cancelado AND public.dia_pedido(o.creado_at, o.created_at) = b.fecha)
  FROM base b
  LEFT JOIN public.turnos t ON t.codigo = b.turno
  LEFT JOIN public.asistencias comp ON comp.compensa_falta_id = b.asistencia_id
  ORDER BY b.fecha;
END $$;
REVOKE EXECUTE ON FUNCTION public.asistencia_chopper(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asistencia_chopper(uuid, date, date) TO authenticated;

-- Resumen por chopper fijo en un período, más las faltas que tiene sin compensar en total (no se le pagan).
CREATE OR REPLACE FUNCTION public.asistencia_fijos(_desde date, _hasta date)
RETURNS TABLE (
  chopper_id uuid, nombre text, codigo text, flota text, estado text,
  programados int, trabajados int, faltas int, justificadas int, compensaciones int, pendientes_total int
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'Solo administración puede ver la asistencia.';
  END IF;
  RETURN QUERY
  SELECT c.id, c.nombre, c.codigo, c.flota, c.estado,
    count(*) FILTER (WHERE d.estado IN ('Trabajado','Falta','Falta compensada','Justificada'))::int,
    count(*) FILTER (WHERE d.estado IN ('Trabajado','Compensación'))::int,
    count(*) FILTER (WHERE d.estado IN ('Falta','Falta compensada'))::int,
    count(*) FILTER (WHERE d.estado = 'Justificada')::int,
    count(*) FILTER (WHERE d.estado = 'Compensación')::int,
    (SELECT count(*)::int FROM public.asistencias a
      WHERE a.chopper_id = c.id AND a.tipo = 'Falta'
        AND NOT EXISTS (SELECT 1 FROM public.asistencias x WHERE x.compensa_falta_id = a.id))
  FROM public.choppers c
  CROSS JOIN LATERAL public.asistencia_chopper(c.id, _desde, _hasta) d
  WHERE c.tipo = 'Fijo'
    AND (c.estado = 'Activo' OR EXISTS (SELECT 1 FROM public.asistencias a WHERE a.chopper_id = c.id))
  GROUP BY c.id
  ORDER BY c.nombre;
END $$;
REVOKE EXECUTE ON FUNCTION public.asistencia_fijos(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asistencia_fijos(date, date) TO authenticated;
