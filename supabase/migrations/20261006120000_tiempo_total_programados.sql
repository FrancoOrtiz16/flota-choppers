-- Total de los pedidos programados: se cuenta desde la asignación al chopper (o la llegada al comercio si falta),
-- no desde la creación, que puede ser horas o días antes. Mismo criterio que resumen_entregas_mensual.
-- Solo cambia la expresión de tiempo_total; las columnas siguen iguales, así que la vista se reemplaza sin tocar las dependientes.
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
       ELSE 'Retraso' END AS estado_entrega,
  CASE WHEN t.tiempo_picking IS NOT NULL AND t.productos_recogidos > 0
       THEN round(t.tiempo_picking / t.productos_recogidos, 2) END AS min_por_producto
FROM (
  SELECT o.*, c.nombre AS chopper_nombre, c.flota, c.vehiculo,
    CASE WHEN o.cancelado OR o.tipo_programacion <> 'asap' THEN NULL ELSE public.stage_minutes(o.creado_at, o.asignado_at) END AS espera_asignacion,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.asignado_at, o.picking_at) END AS llegada_comercio,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.picking_at, o.checkout_at) END AS seleccion_productos,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.checkout_at, o.en_camino_at) END AS caja_pago,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.en_camino_at, o.entregado_at) END AS entrega_cliente,
    CASE WHEN o.cancelado OR o.entregado_at IS NULL THEN NULL
         ELSE (SELECT round(extract(epoch FROM o.entregado_at - i.desde)::numeric / 60, 2)
               FROM (SELECT CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(o.asignado_at, o.picking_at) END AS desde) i
               WHERE i.desde IS NOT NULL AND o.entregado_at >= i.desde) END AS tiempo_total,
    CASE WHEN o.cantidad_productos_pedidos > 0 THEN round(o.cantidad_productos_surtidos::numeric / o.cantidad_productos_pedidos * 100, 1) END AS fill_rate,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.picking_at, o.inicio_picking_at) END AS espera_inicio_picking,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(coalesce(o.inicio_picking_at, o.picking_at), o.checkout_at) END AS tiempo_picking,
    coalesce(o.cantidad_productos_surtidos, o.cantidad_productos_pedidos) AS productos_recogidos
  FROM public.orders o LEFT JOIN public.choppers c ON c.id = o.chopper_id
) t
LEFT JOIN public.modelo_entrega m ON m.vehiculo = CASE WHEN t.vehiculo = 'Carro' THEN 'Carro' ELSE 'Moto' END
LEFT JOIN LATERAL (
  SELECT CASE WHEN NOT t.cancelado AND t.distancia_km > 0 AND m.metodo IS NOT NULL
              THEN round(greatest(1, m.base_min + m.min_por_km * t.distancia_km), 1) END AS esperada
) e ON true;
