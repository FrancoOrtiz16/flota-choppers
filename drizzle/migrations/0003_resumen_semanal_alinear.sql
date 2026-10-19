CREATE OR REPLACE VIEW public.resumen_cancelaciones_semanal WITH (security_invoker = true) AS
WITH base AS (
  SELECT public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana, o.tipo_programacion,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AND public.cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos
  FROM public.orders o
)
SELECT semana, tipo_programacion, count(*)::int AS pedidos, count(*) FILTER (WHERE cancelado)::int AS cancelados,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*), 0), 1) AS porcentaje_cancelados,
  count(*) FILTER (WHERE sin_fondos)::int AS sin_fondos
FROM base GROUP BY semana, tipo_programacion
UNION ALL
SELECT semana, 'total', count(*)::int, count(*) FILTER (WHERE cancelado)::int,
  round(100.0 * count(*) FILTER (WHERE cancelado AND NOT sin_fondos) / nullif(count(*), 0), 1),
  count(*) FILTER (WHERE sin_fondos)::int
FROM base GROUP BY semana;

CREATE OR REPLACE VIEW public.resumen_etapas_semanal WITH (security_invoker = true) AS
SELECT public.semana_caracas(coalesce(creado_at, created_at)) AS semana,
  round(avg(espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(caja_pago)::numeric, 1) AS caja_pago,
  round(avg(entrega_cliente)::numeric, 1) AS entrega_cliente,
  round(avg(min_por_producto)::numeric, 2) AS min_por_producto,
  count(*) FILTER (WHERE reasignado)::int AS reasignados,
  round(avg(tiempo_reasignacion)::numeric, 1) AS tiempo_reasignacion
FROM public.orders_tiempos WHERE NOT cancelado GROUP BY 1;

CREATE OR REPLACE VIEW public.pedidos_cancelados WITH (security_invoker = true) AS
SELECT o.id, o.codigo_pedido, o.tipo_programacion, o.comercio,
  coalesce(o.creado_at, o.created_at) AS fecha,
  coalesce(nullif(trim(o.motivo_cancelacion), ''), nullif(trim(o.estado_origen), ''), 'Sin motivo') AS motivo,
  o.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.flota,
  public.mes_caracas(coalesce(o.creado_at, o.created_at)) AS mes,
  public.cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos,
  public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana
FROM public.orders o
LEFT JOIN public.choppers c ON c.id = o.chopper_id
WHERE public.pedido_cancelado(o.cancelado, o.estado_origen);