CREATE OR REPLACE FUNCTION public.semana_caracas(_t timestamptz) RETURNS date LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT date_trunc('week', _t AT TIME ZONE 'America/Caracas')::date
$$;
GRANT EXECUTE ON FUNCTION public.semana_caracas(timestamptz) TO authenticated;

CREATE VIEW public.resumen_entregas_semanal WITH (security_invoker = true) AS
WITH base AS (
  SELECT public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana, o.tipo_programacion,
    public.estado_no_completado(o.estado_origen) AS otro_estado,
    o.estado_origen IS NULL AS sin_estado,
    extract(epoch FROM o.entregado_at - CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(o.asignado_at, o.picking_at) END) / 60 AS minutos
  FROM public.orders o
  WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL
)
SELECT semana, tipo_programacion,
  count(*) FILTER (WHERE NOT otro_estado)::int AS entregados,
  count(*) FILTER (WHERE otro_estado)::int AS con_otro_estado,
  count(*) FILTER (WHERE sin_estado)::int AS sin_estado_origen,
  round((avg(minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS promedio_min,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS mediana_min,
  count(*) FILTER (WHERE NOT otro_estado AND (minutos IS NULL OR minutos < 0 OR minutos > 1440))::int AS sin_tiempo_valido
FROM base GROUP BY semana, tipo_programacion;
GRANT SELECT ON public.resumen_entregas_semanal TO authenticated;

CREATE VIEW public.resumen_estados_excluidos_semanal WITH (security_invoker = true) AS
SELECT public.semana_caracas(coalesce(creado_at, created_at)) AS semana, estado_origen, count(*)::int AS pedidos
FROM public.orders
WHERE NOT cancelado AND entregado_at IS NOT NULL AND public.estado_no_completado(estado_origen)
GROUP BY 1, 2;
GRANT SELECT ON public.resumen_estados_excluidos_semanal TO authenticated;

CREATE VIEW public.resumen_cancelaciones_semanal WITH (security_invoker = true) AS
WITH base AS (
  SELECT public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana, o.tipo_programacion,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AND lower(trim(coalesce(o.motivo_cancelacion, o.estado_origen, ''))) = 'payment_not_validated' AS sin_fondos
  FROM public.orders o
)
SELECT semana, tipo_programacion, count(*)::int AS pedidos, count(*) FILTER (WHERE cancelado)::int AS cancelados,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*) FILTER (WHERE NOT sin_fondos), 0), 1) AS porcentaje_cancelados,
  count(*) FILTER (WHERE sin_fondos)::int AS sin_fondos
FROM base GROUP BY semana, tipo_programacion
UNION ALL
SELECT semana, 'total', count(*)::int, count(*) FILTER (WHERE cancelado)::int,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*) FILTER (WHERE NOT sin_fondos), 0), 1),
  count(*) FILTER (WHERE sin_fondos)::int
FROM base GROUP BY semana;
GRANT SELECT ON public.resumen_cancelaciones_semanal TO authenticated;

CREATE VIEW public.resumen_etapas_semanal WITH (security_invoker = true) AS
SELECT public.semana_caracas(coalesce(creado_at, created_at)) AS semana,
  round(avg(espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(caja_pago)::numeric, 1) AS caja_pago,
  round(avg(entrega_cliente)::numeric, 1) AS entrega_cliente
FROM public.orders_tiempos WHERE NOT cancelado GROUP BY 1;
GRANT SELECT ON public.resumen_etapas_semanal TO authenticated;