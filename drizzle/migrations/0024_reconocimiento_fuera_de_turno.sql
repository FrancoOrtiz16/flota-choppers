-- Reconocimiento: no sale del ranking de Score. Lo decide la directiva para choppers FIJOS (nunca regulares) que en el mes
-- hicieron al menos N pedidos fuera de su turno (N en ajustes_operacion), cumpliendo los tiempos (ninguna etapa de esos
-- pedidos sobre el máximo sin justificar) y sin incidencias disciplinarias. La base propone candidatos; la directiva otorga.
DROP VIEW public.ranking_mensual_score;

ALTER TABLE public.ajustes_operacion
  ADD COLUMN reconocimiento_min_fuera_turno integer NOT NULL DEFAULT 10 CHECK (reconocimiento_min_fuera_turno > 0);
COMMENT ON COLUMN public.ajustes_operacion.reconocimiento_min_fuera_turno IS 'Pedidos fuera de turno (a tiempo) en el mes que necesita un chopper fijo para ser candidato a reconocimiento.';

-- ¿El pedido tomado a esa hora queda fuera del turno del chopper ese día? Según su horario semanal vigente
-- (sin turno, día libre o turno sin horario = fuera de turno). Los breaks son parte del turno.
CREATE OR REPLACE FUNCTION public.fuera_de_turno(_chopper uuid, _t timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT NOT coalesce((
    SELECT l.t::time >= tu.hora_inicio AND l.t::time < tu.hora_fin
    FROM public.turnos tu
    WHERE tu.codigo = public.turno_programado(_chopper, l.t::date) AND tu.hora_inicio IS NOT NULL AND tu.hora_fin IS NOT NULL
  ), false)
  FROM (SELECT _t AT TIME ZONE 'America/Caracas' AS t) l
$$;
GRANT EXECUTE ON FUNCTION public.fuera_de_turno(uuid, timestamptz) TO authenticated;

-- Fijos activos (o con pedidos en el mes) con sus pedidos fuera de turno del mes (_mes = día 1), por fecha de creación.
-- La hora que cuenta es la asignación al chopper (o la creación si no la hay).
CREATE OR REPLACE FUNCTION public.candidatos_reconocimiento(_mes date)
RETURNS TABLE (chopper_id uuid, codigo text, nombre text, flota text, pedidos integer, fuera_turno integer,
  fuera_turno_a_tiempo integer, tardanzas_sin_justificar integer, incidencias integer, minimo integer, cumple boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH p AS (
    SELECT t.id, t.chopper_id, public.fuera_de_turno(t.chopper_id, coalesce(t.asignado_at, t.creado_at, t.created_at)) AS fuera,
      (SELECT count(*)::int FROM public.etapas_sobre_maximo(public.dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos,
          t.productos_recogidos, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s
        LEFT JOIN public.justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
        WHERE coalesce(j.estado, 'pendiente') <> 'justificado') AS tarde
    FROM public.orders_tiempos t
    WHERE NOT t.es_prueba AND NOT public.pedido_cancelado(t.cancelado, t.estado_origen) AND t.entregado_at IS NOT NULL
      AND date_trunc('month', public.dia_pedido(t.creado_at, t.created_at))::date = _mes
  ), inc AS (
    SELECT i.chopper_id, count(*)::int AS n FROM public.incidencias i JOIN public.tipos_incidencia ti ON ti.nombre = i.tipo
    WHERE ti.disciplinaria AND date_trunc('month', i.ocurrido_at AT TIME ZONE 'America/Caracas')::date = _mes
    GROUP BY 1
  ), a AS (SELECT reconocimiento_min_fuera_turno AS minimo FROM public.ajustes_operacion)
  SELECT c.id, c.codigo, c.nombre, c.flota,
    count(p.id)::int, count(p.id) FILTER (WHERE p.fuera)::int,
    count(p.id) FILTER (WHERE p.fuera AND p.tarde = 0)::int,
    coalesce(sum(p.tarde) FILTER (WHERE p.fuera), 0)::int,
    coalesce(max(inc.n), 0)::int, max(a.minimo),
    count(p.id) FILTER (WHERE p.fuera AND p.tarde = 0) >= max(a.minimo) AND coalesce(sum(p.tarde) FILTER (WHERE p.fuera), 0) = 0 AND coalesce(max(inc.n), 0) = 0
  FROM public.choppers c
  CROSS JOIN a
  LEFT JOIN p ON p.chopper_id = c.id
  LEFT JOIN inc ON inc.chopper_id = c.id
  WHERE c.tipo = 'Fijo' AND (c.estado = 'Activo' OR p.id IS NOT NULL)
  GROUP BY c.id, c.codigo, c.nombre, c.flota
$$;
GRANT EXECUTE ON FUNCTION public.candidatos_reconocimiento(date) TO authenticated;

-- Registro de lo que otorgó la directiva: sin puesto ni Score; con los pedidos fuera de turno del mes.
ALTER TABLE public.reconocimientos ALTER COLUMN posicion DROP NOT NULL, ALTER COLUMN score DROP NOT NULL, ALTER COLUMN nivel DROP NOT NULL;
ALTER TABLE public.reconocimientos ADD COLUMN pedidos_fuera_turno integer CHECK (pedidos_fuera_turno >= 0);
COMMENT ON TABLE public.reconocimientos IS 'Reconocimientos otorgados por la directiva a choppers fijos (pedidos fuera de turno a tiempo y sin incidencias). posicion, score y nivel: solo registros anteriores.';
COMMENT ON COLUMN public.reconocimientos.reconocimiento IS 'Lo que otorgó la directiva (p. ej. bono, certificado).';

-- Solo choppers fijos.
CREATE OR REPLACE FUNCTION public.guard_reconocimientos() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.choppers WHERE id = NEW.chopper_id AND tipo = 'Fijo') THEN
    RAISE EXCEPTION 'El reconocimiento es solo para choppers fijos.';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_reconocimientos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reconocimientos_guard BEFORE INSERT ON public.reconocimientos FOR EACH ROW EXECUTE FUNCTION public.guard_reconocimientos();
