-- Cancelaciones por pago no validado (el cliente no tenía fondos): se siguen mostrando como canceladas,
-- pero no cuentan en el % de cancelaciones porque no dependen de la operación.

CREATE OR REPLACE FUNCTION public.cancelacion_sin_fondos(_motivo text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT coalesce(lower(trim(_motivo)) = 'payment_not_validated', false)
$$;

-- % = (cancelados − sin fondos) ÷ todos los pedidos × 100. «cancelados» sigue contando todos.
CREATE OR REPLACE VIEW public.resumen_cancelaciones WITH (security_invoker = true) AS
WITH base AS (
  SELECT o.tipo_programacion, public.pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AND public.cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos
  FROM public.orders o
)
SELECT tipo_programacion,
  count(*)::int AS pedidos,
  count(*) FILTER (WHERE cancelado)::int AS cancelados,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*), 0), 1) AS porcentaje_cancelados,
  count(*) FILTER (WHERE sin_fondos)::int AS sin_fondos
FROM base GROUP BY tipo_programacion
UNION ALL
SELECT 'total', count(*)::int, count(*) FILTER (WHERE cancelado)::int,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*), 0), 1),
  count(*) FILTER (WHERE sin_fondos)::int
FROM base;

CREATE OR REPLACE VIEW public.resumen_cancelaciones_mensual WITH (security_invoker = true) AS
WITH base AS (
  SELECT public.mes_caracas(coalesce(o.creado_at, o.created_at)) AS mes, o.tipo_programacion,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AND public.cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos
  FROM public.orders o
)
SELECT mes, tipo_programacion, count(*)::int AS pedidos, count(*) FILTER (WHERE cancelado)::int AS cancelados,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*), 0), 1) AS porcentaje_cancelados,
  count(*) FILTER (WHERE sin_fondos)::int AS sin_fondos
FROM base GROUP BY mes, tipo_programacion
UNION ALL
SELECT mes, 'total', count(*)::int, count(*) FILTER (WHERE cancelado)::int,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*), 0), 1),
  count(*) FILTER (WHERE sin_fondos)::int
FROM base GROUP BY mes;

-- La lista de cancelados indica cuáles no cuentan en el %.
CREATE OR REPLACE VIEW public.pedidos_cancelados WITH (security_invoker = true) AS
SELECT o.id, o.codigo_pedido, o.tipo_programacion, o.comercio,
  coalesce(o.creado_at, o.created_at) AS fecha,
  coalesce(nullif(trim(o.motivo_cancelacion), ''), nullif(trim(o.estado_origen), ''), 'Sin motivo') AS motivo,
  o.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.flota,
  public.mes_caracas(coalesce(o.creado_at, o.created_at)) AS mes,
  public.cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos
FROM public.orders o
LEFT JOIN public.choppers c ON c.id = o.chopper_id
WHERE public.pedido_cancelado(o.cancelado, o.estado_origen);
