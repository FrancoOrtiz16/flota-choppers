-- Pedidos cancelados y porcentaje de cancelación.
-- Un pedido cuenta como cancelado si está marcado (orders.cancelado) o si el sistema de origen lo informa
-- como cancelado o anulado (orders.estado_origen), por si llegó sin la marca.

CREATE OR REPLACE FUNCTION public.pedido_cancelado(_cancelado boolean, _estado text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT coalesce(_cancelado, false) OR coalesce(lower(_estado) ~ '(cancel|anulad)', false)
$$;

-- Una fila por tipo (asap / programmed) y una fila «total».
-- % = cancelados ÷ todos los pedidos de ese tipo × 100.
CREATE VIEW public.resumen_cancelaciones WITH (security_invoker = true) AS
WITH base AS (
  SELECT o.tipo_programacion, public.pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado
  FROM public.orders o
)
SELECT tipo_programacion,
  count(*)::int AS pedidos,
  count(*) FILTER (WHERE cancelado)::int AS cancelados,
  round(100.0 * count(*) FILTER (WHERE cancelado) / nullif(count(*), 0), 1) AS porcentaje_cancelados
FROM base GROUP BY tipo_programacion
UNION ALL
SELECT 'total', count(*)::int, count(*) FILTER (WHERE cancelado)::int,
  round(100.0 * count(*) FILTER (WHERE cancelado) / nullif(count(*), 0), 1)
FROM base;
GRANT SELECT ON public.resumen_cancelaciones TO authenticated;

-- Detalle de cada pedido cancelado, del más reciente al más antiguo.
CREATE VIEW public.pedidos_cancelados WITH (security_invoker = true) AS
SELECT o.id, o.codigo_pedido, o.tipo_programacion, o.comercio,
  coalesce(o.creado_at, o.created_at) AS fecha,
  coalesce(nullif(trim(o.motivo_cancelacion), ''), nullif(trim(o.estado_origen), ''), 'Sin motivo') AS motivo,
  o.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.flota
FROM public.orders o
LEFT JOIN public.choppers c ON c.id = o.chopper_id
WHERE public.pedido_cancelado(o.cancelado, o.estado_origen);
GRANT SELECT ON public.pedidos_cancelados TO authenticated;
