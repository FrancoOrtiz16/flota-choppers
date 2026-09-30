-- Tiempo esperado de entrega (comercio → cliente) según la distancia, aprendido del propio historial.
-- No requiere configuración: se recalcula solo con los pedidos entregados de los últimos 60 días.

-- Modelo por vehículo: minutos esperados = base_min + min_por_km × km.
--  · Regresión lineal cuando hay al menos 20 entregas válidas con distancias variadas.
--  · Si no, mediana de minutos por km (desde 5 entregas).
--  · Se descartan distancias de más de 50 km y velocidades imposibles (< 3 o > 90 km/h).
-- margen: la entrega se considera "Aceptable" hasta esperado × margen (percentil 80 del equipo, mínimo 1,10).
CREATE VIEW public.modelo_entrega WITH (security_invoker = true) AS
WITH muestra AS (
  SELECT CASE WHEN c.vehiculo = 'Carro' THEN 'Carro' ELSE 'Moto' END AS vehiculo,
    o.distancia_km AS km,
    public.stage_minutes(o.en_camino_at, o.entregado_at) AS minutos
  FROM public.orders o JOIN public.choppers c ON c.id = o.chopper_id
  WHERE NOT o.cancelado AND o.distancia_km > 0 AND o.distancia_km <= 50
    AND o.entregado_at >= now() - interval '60 days'
), limpia AS (
  SELECT * FROM muestra WHERE CASE WHEN minutos > 0 THEN km / (minutos / 60) BETWEEN 3 AND 90 ELSE false END
), ajuste AS (
  SELECT vehiculo, count(*) AS n,
    regr_slope(minutos, km) AS pendiente, regr_intercept(minutos, km) AS intercepto, var_samp(km) AS var_km,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos / km) AS min_km_mediana,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY km / (minutos / 60)) AS velocidad_mediana
  FROM limpia GROUP BY vehiculo
), modelo AS (
  SELECT vehiculo, n, velocidad_mediana,
    CASE WHEN n >= 20 AND var_km > 0 AND pendiente > 0 AND intercepto >= 0 THEN 'Regresión'
         WHEN n >= 5 THEN 'Mediana' END AS metodo,
    CASE WHEN n >= 20 AND var_km > 0 AND pendiente > 0 AND intercepto >= 0 THEN intercepto
         WHEN n >= 5 THEN 0 END AS base_min,
    CASE WHEN n >= 20 AND var_km > 0 AND pendiente > 0 AND intercepto >= 0 THEN pendiente
         WHEN n >= 5 THEN min_km_mediana END AS min_por_km
  FROM ajuste
), margen AS (
  SELECT m.vehiculo,
    percentile_cont(0.8) WITHIN GROUP (ORDER BY l.minutos / greatest(1, m.base_min + m.min_por_km * l.km)) AS p80
  FROM modelo m JOIN limpia l ON l.vehiculo = m.vehiculo
  WHERE m.metodo IS NOT NULL
  GROUP BY m.vehiculo
)
SELECT v.vehiculo,
  coalesce(m.n, 0)::integer AS pedidos_muestra,
  m.metodo,
  round(m.base_min::numeric, 2) AS base_min,
  round(m.min_por_km::numeric, 2) AS min_por_km,
  round(greatest(1.1, coalesce(g.p80, 1.3))::numeric, 2) AS margen,
  round(m.velocidad_mediana::numeric, 1) AS velocidad_mediana_kmh
FROM (VALUES ('Moto'), ('Carro')) AS v(vehiculo)
LEFT JOIN modelo m ON m.vehiculo = v.vehiculo
LEFT JOIN margen g ON g.vehiculo = v.vehiculo;
GRANT SELECT ON public.modelo_entrega TO authenticated;

-- orders_tiempos conserva todas sus columnas y agrega al final:
-- velocidad_kmh, entrega_esperada (min), entrega_desvio (real − esperado) y estado_entrega.
-- Más de 90 km/h indica km u horas mal cargados: se marca "Revisar datos" en lugar de evaluarse.
CREATE OR REPLACE VIEW public.orders_tiempos WITH (security_invoker = true) AS
SELECT t.*,
  CASE WHEN t.entrega_cliente > 0 AND t.distancia_km > 0 THEN round(t.distancia_km / (t.entrega_cliente / 60), 1) END AS velocidad_kmh,
  e.esperada AS entrega_esperada,
  CASE WHEN t.entrega_cliente IS NOT NULL THEN round(t.entrega_cliente - e.esperada, 1) END AS entrega_desvio,
  CASE WHEN t.entrega_cliente IS NULL OR e.esperada IS NULL THEN NULL
       WHEN t.entrega_cliente = 0 THEN 'Revisar datos'
       WHEN t.distancia_km / (t.entrega_cliente / 60) > 90 THEN 'Revisar datos'
       WHEN t.entrega_cliente <= e.esperada THEN 'A tiempo'
       WHEN t.entrega_cliente <= e.esperada * m.margen THEN 'Aceptable'
       ELSE 'Retraso' END AS estado_entrega
FROM (
  SELECT o.*, c.nombre AS chopper_nombre, c.flota, c.vehiculo,
    CASE WHEN o.cancelado OR o.tipo_programacion <> 'asap' THEN NULL ELSE public.stage_minutes(o.creado_at, o.asignado_at) END AS espera_asignacion,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.asignado_at, o.picking_at) END AS llegada_comercio,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.picking_at, o.checkout_at) END AS seleccion_productos,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.checkout_at, o.en_camino_at) END AS caja_pago,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.en_camino_at, o.entregado_at) END AS entrega_cliente,
    CASE WHEN o.cancelado OR o.creado_at IS NULL OR o.entregado_at IS NULL OR o.entregado_at < o.creado_at THEN NULL
         ELSE round(extract(epoch FROM o.entregado_at - o.creado_at)::numeric / 60, 2) END AS tiempo_total,
    CASE WHEN o.cantidad_productos_pedidos > 0 THEN round(o.cantidad_productos_surtidos::numeric / o.cantidad_productos_pedidos * 100, 1) END AS fill_rate
  FROM public.orders o LEFT JOIN public.choppers c ON c.id = o.chopper_id
) t
LEFT JOIN public.modelo_entrega m ON m.vehiculo = CASE WHEN t.vehiculo = 'Carro' THEN 'Carro' ELSE 'Moto' END
LEFT JOIN LATERAL (
  SELECT CASE WHEN NOT t.cancelado AND t.distancia_km > 0 AND m.metodo IS NOT NULL
              THEN round(greatest(1, m.base_min + m.min_por_km * t.distancia_km), 1) END AS esperada
) e ON true;
GRANT SELECT ON public.orders_tiempos TO authenticated;
