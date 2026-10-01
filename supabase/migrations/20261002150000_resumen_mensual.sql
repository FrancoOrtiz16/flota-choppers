-- Resumen por mes: los contadores del Resumen muestran el mes elegido (por defecto el actual, así que arrancan en 0
-- cada mes) y los meses anteriores quedan como histórico. El mes de un pedido es el de su creación, en hora de Caracas.

CREATE OR REPLACE FUNCTION public.mes_caracas(_t timestamptz) RETURNS date LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT date_trunc('month', _t AT TIME ZONE 'America/Caracas')::date
$$;
GRANT EXECUTE ON FUNCTION public.mes_caracas(timestamptz) TO authenticated;

-- Entregas por mes y tipo, con las mismas reglas que resumen_entregas:
-- ASAP de la creación a la entrega; programados de la asignación (o llegada al comercio) a la entrega;
-- tiempos negativos o de más de 24 h no promedian; estados de origen no completados no cuentan como entregados.
CREATE VIEW public.resumen_entregas_mensual WITH (security_invoker = true) AS
WITH base AS (
  SELECT public.mes_caracas(coalesce(o.creado_at, o.created_at)) AS mes, o.tipo_programacion,
    public.estado_no_completado(o.estado_origen) AS otro_estado,
    o.estado_origen IS NULL AS sin_estado,
    extract(epoch FROM o.entregado_at - CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(o.asignado_at, o.picking_at) END) / 60 AS minutos
  FROM public.orders o
  WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL
)
SELECT mes, tipo_programacion,
  count(*) FILTER (WHERE NOT otro_estado)::int AS entregados,
  count(*) FILTER (WHERE otro_estado)::int AS con_otro_estado,
  count(*) FILTER (WHERE sin_estado)::int AS sin_estado_origen,
  round((avg(minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS promedio_min,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS mediana_min,
  count(*) FILTER (WHERE NOT otro_estado AND (minutos IS NULL OR minutos < 0 OR minutos > 1440))::int AS sin_tiempo_valido
FROM base
GROUP BY mes, tipo_programacion;
GRANT SELECT ON public.resumen_entregas_mensual TO authenticated;

-- Estados de origen que se dejaron fuera, por mes.
CREATE VIEW public.resumen_estados_excluidos_mensual WITH (security_invoker = true) AS
SELECT public.mes_caracas(coalesce(creado_at, created_at)) AS mes, estado_origen, count(*)::int AS pedidos
FROM public.orders
WHERE NOT cancelado AND entregado_at IS NOT NULL AND public.estado_no_completado(estado_origen)
GROUP BY 1, 2;
GRANT SELECT ON public.resumen_estados_excluidos_mensual TO authenticated;

-- Cancelaciones por mes: una fila por tipo y una «total».
CREATE VIEW public.resumen_cancelaciones_mensual WITH (security_invoker = true) AS
WITH base AS (
  SELECT public.mes_caracas(coalesce(o.creado_at, o.created_at)) AS mes, o.tipo_programacion,
    public.pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado
  FROM public.orders o
)
SELECT mes, tipo_programacion, count(*)::int AS pedidos, count(*) FILTER (WHERE cancelado)::int AS cancelados,
  round(100.0 * count(*) FILTER (WHERE cancelado) / nullif(count(*), 0), 1) AS porcentaje_cancelados
FROM base GROUP BY mes, tipo_programacion
UNION ALL
SELECT mes, 'total', count(*)::int, count(*) FILTER (WHERE cancelado)::int,
  round(100.0 * count(*) FILTER (WHERE cancelado) / nullif(count(*), 0), 1)
FROM base GROUP BY mes;
GRANT SELECT ON public.resumen_cancelaciones_mensual TO authenticated;

-- Tiempo promedio de cada etapa por mes (pedidos no cancelados), con los minutos que ya calcula orders_tiempos.
CREATE VIEW public.resumen_etapas_mensual WITH (security_invoker = true) AS
SELECT public.mes_caracas(coalesce(creado_at, created_at)) AS mes,
  round(avg(espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(caja_pago)::numeric, 1) AS caja_pago,
  round(avg(entrega_cliente)::numeric, 1) AS entrega_cliente
FROM public.orders_tiempos
WHERE NOT cancelado
GROUP BY 1;
GRANT SELECT ON public.resumen_etapas_mensual TO authenticated;

-- La lista de cancelados también sabe de qué mes es cada uno.
CREATE OR REPLACE VIEW public.pedidos_cancelados WITH (security_invoker = true) AS
SELECT o.id, o.codigo_pedido, o.tipo_programacion, o.comercio,
  coalesce(o.creado_at, o.created_at) AS fecha,
  coalesce(nullif(trim(o.motivo_cancelacion), ''), nullif(trim(o.estado_origen), ''), 'Sin motivo') AS motivo,
  o.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.flota,
  public.mes_caracas(coalesce(o.creado_at, o.created_at)) AS mes
FROM public.orders o
LEFT JOIN public.choppers c ON c.id = o.chopper_id
WHERE public.pedido_cancelado(o.cancelado, o.estado_origen);
GRANT SELECT ON public.pedidos_cancelados TO authenticated;
