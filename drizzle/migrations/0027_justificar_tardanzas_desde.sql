-- Justificar tardanzas desde una fecha: las etapas sobre el máximo de pedidos anteriores a la modalidad de
-- justificación no quedan pendientes. No salen en la bandeja «Pendientes por justificar», ni en su contador, ni en
-- la Reunión semanal, ni como alerta o chip en Feedback; tampoco se les crea una justificación. Si alguna ya se
-- había justificado (o marcado no justificada) se sigue viendo. El Score y los promedios no cambian: siguen
-- comparando cada etapa con su máximo.
-- El día que cuenta es el de la entrega en Caracas (el de la bandeja); sin entrega, el de creación.

ALTER TABLE public.ajustes_operacion ADD COLUMN justificar_desde date NOT NULL DEFAULT DATE '2026-11-10';
COMMENT ON COLUMN public.ajustes_operacion.justificar_desde IS 'Las etapas sobre el máximo de pedidos entregados antes de esta fecha no se justifican.';

-- SECURITY DEFINER: las vistas son security_invoker y quien las lee no siempre puede leer ajustes_operacion.
CREATE OR REPLACE FUNCTION public.justificacion_exigida(_dia date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(_dia >= (SELECT justificar_desde FROM public.ajustes_operacion LIMIT 1), true)
$$;
REVOKE EXECUTE ON FUNCTION public.justificacion_exigida(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.justificacion_exigida(date) TO authenticated, service_role;

-- ============ Etapas sobre el máximo (desde justificar_desde) ============
CREATE OR REPLACE VIEW public.tardanzas_pedido WITH (security_invoker = true) AS
SELECT t.id AS pedido_id, t.codigo_pedido, t.comercio, t.chopper_id, t.chopper_nombre, c.codigo AS chopper_codigo,
  CASE WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas')::date END AS dia,
  public.semana_caracas(coalesce(t.creado_at, t.created_at)) AS semana,
  s.etapa, s.orden, s.minutos, s.maximo, round(s.minutos - s.maximo, 1) AS exceso,
  (s.etapa = 'seleccion' AND t.seleccion_estimada) AS estimado,
  coalesce(j.estado, 'pendiente') AS estado,
  j.id AS justificacion_id, j.motivo_id, m.nombre AS motivo, coalesce(j.detalle, '') AS detalle, j.adjunto_path,
  j.actualizado_at, CASE WHEN j.estado <> 'pendiente' THEN p.nombre END AS actualizado_por_nombre
FROM public.orders_tiempos t
LEFT JOIN public.choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL public.etapas_sobre_maximo(public.dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos,
  t.productos_recogidos, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s
LEFT JOIN public.justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
LEFT JOIN public.profiles p ON p.id = j.actualizado_por
WHERE NOT public.pedido_cancelado(t.cancelado, t.estado_origen) AND NOT t.es_prueba
  AND (j.estado IN ('justificado', 'no_justificado')
    OR public.justificacion_exigida(coalesce((t.entregado_at AT TIME ZONE 'America/Caracas')::date, public.dia_pedido(t.creado_at, t.created_at))));

-- ============ Pedidos para feedback (tardanzas desde justificar_desde) ============
CREATE OR REPLACE VIEW public.pedidos_feedback WITH (security_invoker = true) AS
SELECT
  t.id, t.codigo_pedido, t.comercio, t.tipo_programacion, x.cancelado, t.motivo_cancelacion, t.estado_origen,
  t.chopper_id, t.chopper_nombre, c.codigo AS chopper_codigo, t.flota,
  coalesce(o.vehiculo_pedido, CASE WHEN t.vehiculo IN ('Moto','Carro') THEN t.vehiculo END) AS vehiculo_pedido, c.tipo AS tipo_chopper,
  t.reasignado, t.reasignaciones,
  t.creado_at, t.asignado_at, t.picking_at AS llegada_comercio_at, t.inicio_picking_at, o.ultimo_producto_at, t.checkout_at, t.en_camino_at, t.entregado_at,
  t.espera_asignacion, t.llegada_comercio, t.espera_inicio_picking AS espera_inicio, t.seleccion_productos AS seleccion, t.caja_pago AS caja,
  t.entrega_cliente AS entrega, t.tiempo_total AS total,
  CASE WHEN o.ultimo_producto_at IS NOT NULL THEN 'ultimo_producto' WHEN t.checkout_at IS NOT NULL THEN 'checkout' END AS fin_seleccion_origen,
  t.cantidad_productos_pedidos AS productos_pedidos, t.cantidad_productos_surtidos AS productos_surtidos, t.productos_eliminados,
  t.reemplazos_ofrecidos, t.reemplazos_aceptados, o.reemplazos_rechazados,
  t.fill_rate, t.productos_recogidos AS productos_seleccion, t.min_por_producto,
  t.distancia_km, t.entrega_esperada AS entrega_esperada_min, t.entrega_desvio AS entrega_desvio_min,
  t.calificacion_cliente, t.comentario_cliente, o.comentarios_predefinidos,
  CASE WHEN x.cancelado OR t.es_prueba THEN '' ELSE array_to_string(array_remove(ARRAY[
    -- Marcas que existen, en orden. En un pedido reasignado, la asignación final puede ser posterior a etapas del chopper anterior.
    CASE WHEN EXISTS (
      SELECT 1 FROM (
        SELECT u.m, lag(u.m) OVER (ORDER BY u.i) AS previa
        FROM unnest(ARRAY[t.creado_at, CASE WHEN NOT t.reasignado THEN t.asignado_at END, t.picking_at, t.inicio_picking_at, t.checkout_at, t.en_camino_at, t.entregado_at]) WITH ORDINALITY AS u(m, i)
        WHERE u.m IS NOT NULL
      ) s WHERE s.m < s.previa) THEN 'marcas fuera de orden' END,
    CASE WHEN o.ultimo_producto_at > t.checkout_at THEN 'último producto después del checkout' END,
    CASE WHEN t.cantidad_productos_surtidos > t.cantidad_productos_pedidos THEN 'surtidos > pedidos' END,
    CASE WHEN t.calificacion_cliente <= 3 THEN 'calificación ' || t.calificacion_cliente END,
    tz.pendientes
  ], NULL), ' | ') END AS revisar,
  CASE WHEN x.cancelado THEN public.dia_pedido(t.creado_at, t.created_at)
       WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas')::date END AS dia,
  CASE WHEN x.cancelado OR t.es_prueba THEN '' ELSE array_to_string(array_remove(ARRAY[
    CASE WHEN t.creado_at IS NULL THEN 'falta marca de tiempo creado_at' END,
    CASE WHEN t.asignado_at IS NULL THEN 'falta marca de tiempo asignado_at' END,
    CASE WHEN t.picking_at IS NULL THEN 'falta marca de tiempo llegada_comercio_at' END,
    CASE WHEN t.seleccion_estimada THEN 'selección estimada (sin inicio del picking)' END,
    CASE WHEN t.checkout_at IS NULL AND o.ultimo_producto_at IS NULL THEN 'falta marca de tiempo checkout_at' END,
    CASE WHEN t.en_camino_at IS NULL THEN 'falta marca de tiempo en_camino_at' END,
    CASE WHEN t.entregado_at IS NULL THEN 'falta marca de tiempo entregado_at' END,
    CASE WHEN t.llegada_comercio < 1 THEN 'llegada < 1 min (ya estaba en el comercio)' END,
    CASE WHEN coalesce(t.cantidad_productos_pedidos, 0) = 0 AND coalesce(t.productos_recogidos, 0) = 0 THEN 'sin productos' END,
    CASE WHEN t.calificacion_cliente IS NULL THEN 'sin calificación' END
  ], NULL), ' | ') END AS avisos,
  t.seleccion_estimada,
  CASE WHEN x.cancelado OR t.es_prueba THEN '[]'::jsonb ELSE coalesce(tz.lista, '[]'::jsonb) END AS tardanzas,
  t.es_prueba, t.programado_para, t.puntualidad_min, t.estado_puntualidad
FROM public.orders_tiempos t
JOIN public.orders o ON o.id = t.id
LEFT JOIN public.choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL (SELECT public.pedido_cancelado(t.cancelado, t.estado_origen) AS cancelado) x
CROSS JOIN LATERAL (SELECT public.justificacion_exigida(coalesce((t.entregado_at AT TIME ZONE 'America/Caracas')::date,
  public.dia_pedido(t.creado_at, t.created_at))) AS exigida) e
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object('etapa', s.etapa, 'minutos', s.minutos, 'maximo', s.maximo, 'exceso', round(s.minutos - s.maximo, 1),
      'estado', coalesce(j.estado, 'pendiente'), 'motivo', m.nombre, 'estimado', s.etapa = 'seleccion' AND t.seleccion_estimada) ORDER BY s.orden) AS lista,
    string_agg(CASE WHEN coalesce(j.estado, 'pendiente') = 'pendiente' THEN
      CASE s.etapa WHEN 'llegada' THEN 'llegada' WHEN 'seleccion' THEN 'selección' WHEN 'caja' THEN 'caja' ELSE 'entrega' END || ' sobre el máximo' END, ' | ' ORDER BY s.orden) AS pendientes
  FROM public.etapas_sobre_maximo(public.dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos,
    t.productos_recogidos, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s
  LEFT JOIN public.justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
  LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
  WHERE e.exigida OR j.estado IN ('justificado', 'no_justificado')
) tz ON true;

-- Cambiar la fecha hacia atrás crea las pendientes que ahora sí corresponden.
CREATE OR REPLACE FUNCTION public.justificaciones_por_ajustes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.justificar_desde IS DISTINCT FROM OLD.justificar_desde THEN PERFORM public.crear_justificaciones_pendientes(NULL); END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.justificaciones_por_ajustes() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ajustes_operacion_justificaciones AFTER UPDATE ON public.ajustes_operacion FOR EACH ROW EXECUTE FUNCTION public.justificaciones_por_ajustes();
