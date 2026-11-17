-- Pedidos en lote (pedidos_en_lote > 1):
-- 1. La entrega del lote se evalúa una vez, en el pedido entregado de último, y se mide desde la salida de la
--    última tienda (el en_camino_at más tardío del lote) hasta esa entrega. Nunca con el en_camino_at propio.
-- 2. Sin inicio_picking_at, el inicio es picking_at (traslado y selección); sin último producto, la selección
--    termina en el checkout. traslado_estimado / seleccion_estimada / fin_seleccion_estimado marcan esos valores (≈).
CREATE OR REPLACE VIEW public.orders_tiempos WITH (security_invoker = true) AS
SELECT id,
codigo_pedido,
chopper_id,
id_chopper_sistema,
cedula_chopper,
comercio,
tipo_programacion,
creado_at,
asignado_at,
picking_at,
checkout_at,
en_camino_at,
entregado_at,
cantidad_productos_pedidos,
cantidad_productos_surtidos,
productos_eliminados,
reemplazos_ofrecidos,
reemplazos_aceptados,
distancia_km,
calificacion_cliente,
comentario_cliente,
cancelado,
motivo_cancelacion,
created_at,
updated_at,
estado_origen,
inicio_picking_at,
primera_asignacion_at,
reasignaciones,
chopper_nombre,
flota,
vehiculo,
espera_asignacion,
llegada_comercio,
seleccion_productos,
caja_pago,
entrega_cliente,
tiempo_total,
fill_rate,
espera_inicio_picking,
tiempo_picking,
productos_recogidos,
reasignado,
tiempo_reasignacion,
velocidad_kmh,
entrega_esperada,
entrega_desvio,
estado_entrega,
min_por_producto,
seleccion_estimada,
entrega_maxima,
es_prueba,
programado_para,
puntualidad_min,
estado_puntualidad,
cliente_id,
lote_id,
posicion_en_lote,
pedidos_en_lote,
espera_cola_min,
traslado_min,
mismo_comercio,
entrega_evaluada,
cola_justificable,
fin_anterior_at,
traslado_estimado,
fin_seleccion_estimado
FROM ( SELECT t.id,
t.codigo_pedido,
t.chopper_id,
t.id_chopper_sistema,
t.cedula_chopper,
t.comercio,
t.tipo_programacion,
t.creado_at,
t.asignado_at,
t.picking_at,
t.checkout_at,
t.en_camino_at,
t.entregado_at,
t.cantidad_productos_pedidos,
t.cantidad_productos_surtidos,
t.productos_eliminados,
t.reemplazos_ofrecidos,
t.reemplazos_aceptados,
t.distancia_km,
t.calificacion_cliente,
t.comentario_cliente,
t.cancelado,
t.motivo_cancelacion,
t.created_at,
t.updated_at,
t.estado_origen,
t.inicio_picking_at,
t.primera_asignacion_at,
t.reasignaciones,
t.ultimo_producto_at,
t.reemplazos_rechazados,
t.comentarios_predefinidos,
t.vehiculo_pedido,
t.programado_para,
t.es_prueba,
t.chopper_nombre,
t.flota,
t.vehiculo,
t.espera_asignacion,
t.llegada_comercio,
t.seleccion_productos,
t.caja_pago,
t.entrega_cliente,
t.tiempo_total,
t.fill_rate,
t.espera_inicio_picking,
t.tiempo_picking,
t.productos_recogidos,
t.reasignado,
t.tiempo_reasignacion,
t.seleccion_estimada,
t.cliente_id,
t.lote_id,
t.posicion_en_lote,
t.pedidos_en_lote,
t.espera_cola_min,
t.traslado_min,
t.mismo_comercio,
t.entrega_evaluada,
t.cola_justificable,
t.fin_anterior_at,
t.traslado_estimado,
t.fin_seleccion_estimado,
CASE
WHEN t.entrega_cliente > 0::numeric AND t.distancia_km > 0::numeric THEN round(t.distancia_km / (t.entrega_cliente / 60::numeric), 1)
ELSE NULL::numeric
END AS velocidad_kmh,
e.esperada AS entrega_esperada,
CASE
WHEN t.entrega_cliente IS NOT NULL THEN round(t.entrega_cliente - e.esperada, 1)
ELSE NULL::numeric
END AS entrega_desvio,
CASE
WHEN t.entrega_cliente IS NULL OR e.esperada IS NULL THEN NULL::text
WHEN t.entrega_cliente = 0::numeric THEN 'Revisar datos'::text
WHEN (t.distancia_km / (t.entrega_cliente / 60::numeric)) > 90::numeric THEN 'Revisar datos'::text
WHEN t.entrega_cliente <= e.esperada THEN 'A tiempo'::text
WHEN t.entrega_cliente <= (e.esperada * m.margen) THEN 'Aceptable'::text
ELSE 'Retraso'::text
END AS estado_entrega,
CASE
WHEN t.tiempo_picking IS NOT NULL AND t.productos_recogidos > 0 THEN round(t.tiempo_picking / t.productos_recogidos::numeric, 2)
ELSE NULL::numeric
END AS min_por_producto,
CASE
WHEN t.entrega_cliente > 0::numeric AND (t.distancia_km / (t.entrega_cliente / 60::numeric)) <= 90::numeric THEN round(e.esperada * m.margen, 1)
ELSE NULL::numeric
END AS entrega_maxima,
CASE
WHEN p.minutos IS NULL THEN NULL::text
WHEN p.minutos <= aj.a_tiempo_max_min THEN 'A tiempo'::text
WHEN p.minutos <= aj.tarde_leve_max_min THEN 'Tarde leve'::text
ELSE 'Tarde'::text
END AS estado_puntualidad,
p.minutos AS puntualidad_min
FROM ( SELECT o.id,
o.codigo_pedido,
o.chopper_id,
o.id_chopper_sistema,
o.cedula_chopper,
o.comercio,
o.tipo_programacion,
o.creado_at,
o.asignado_at,
o.picking_at,
o.checkout_at,
o.en_camino_at,
o.entregado_at,
o.cantidad_productos_pedidos,
o.cantidad_productos_surtidos,
o.productos_eliminados,
o.reemplazos_ofrecidos,
o.reemplazos_aceptados,
o.distancia_km,
o.calificacion_cliente,
o.comentario_cliente,
o.cancelado,
o.motivo_cancelacion,
o.created_at,
o.updated_at,
o.estado_origen,
o.inicio_picking_at,
o.primera_asignacion_at,
o.reasignaciones,
o.ultimo_producto_at,
o.reemplazos_rechazados,
o.comentarios_predefinidos,
o.vehiculo_pedido,
o.programado_para,
o.es_prueba,
c.nombre AS chopper_nombre,
c.flota,
c.vehiculo,
CASE
WHEN o.cancelado OR o.tipo_programacion <> 'asap'::text THEN NULL::numeric
ELSE stage_minutes(o.creado_at, r.primera)
END AS espera_asignacion,
CASE
WHEN o.cancelado OR r.reasignado AND NOT r.hora_conocida THEN NULL::numeric
WHEN lc.en_cola THEN CASE WHEN lc.mismo_comercio THEN NULL::numeric ELSE lc.traslado END
ELSE stage_minutes(o.asignado_at, o.picking_at)
END AS llegada_comercio,
CASE
WHEN o.cancelado OR r.reasignado AND r.inicio_sel < o.asignado_at THEN NULL::numeric
ELSE stage_minutes(r.inicio_sel, r.fin_sel)
END AS seleccion_productos,
CASE
WHEN o.cancelado OR r.reasignado AND r.fin_sel < o.asignado_at THEN NULL::numeric
ELSE stage_minutes(r.fin_sel, o.en_camino_at)
END AS caja_pago,
CASE
WHEN o.cancelado OR r.reasignado AND o.en_camino_at < o.asignado_at THEN NULL::numeric
WHEN NOT lu.evaluada THEN NULL::numeric
WHEN o.pedidos_en_lote > 1 AND o.lote_id IS NOT NULL THEN stage_minutes(COALESCE(ls.salida, o.en_camino_at), o.entregado_at)
ELSE stage_minutes(o.en_camino_at, o.entregado_at)
END AS entrega_cliente,
CASE
WHEN o.cancelado OR o.entregado_at IS NULL THEN NULL::numeric
ELSE ( SELECT round(EXTRACT(epoch FROM o.entregado_at - i.desde) / 60::numeric, 2) AS round
FROM ( SELECT
CASE
WHEN o.tipo_programacion = 'asap'::text THEN o.creado_at
ELSE COALESCE(r.primera, o.picking_at)
END AS desde) i
WHERE i.desde IS NOT NULL AND o.entregado_at >= i.desde)
END AS tiempo_total,
CASE
WHEN o.cantidad_productos_pedidos > 0 THEN round(o.cantidad_productos_surtidos::numeric / o.cantidad_productos_pedidos::numeric * 100::numeric, 1)
ELSE NULL::numeric
END AS fill_rate,
CASE
WHEN o.cancelado OR r.reasignado AND o.picking_at < o.asignado_at THEN NULL::numeric
WHEN lc.en_cola THEN NULL::numeric
ELSE stage_minutes(o.picking_at, o.inicio_picking_at)
END AS espera_inicio_picking,
CASE
WHEN o.cancelado OR r.reasignado AND r.inicio_sel < o.asignado_at THEN NULL::numeric
ELSE stage_minutes(r.inicio_sel, r.fin_sel)
END AS tiempo_picking,
COALESCE(o.cantidad_productos_surtidos, o.cantidad_productos_pedidos) AS productos_recogidos,
r.reasignado,
CASE
WHEN o.cancelado OR NOT r.reasignado OR NOT r.hora_conocida THEN NULL::numeric
ELSE stage_minutes(r.primera, o.asignado_at)
END AS tiempo_reasignacion,
o.inicio_picking_at IS NULL AND o.picking_at IS NOT NULL AS seleccion_estimada,
o.cliente_id,
o.lote_id,
o.posicion_en_lote,
o.pedidos_en_lote,
CASE
WHEN lc.en_cola AND NOT o.cancelado THEN lc.espera
ELSE NULL::numeric
END AS espera_cola_min,
CASE
WHEN lc.en_cola AND NOT o.cancelado THEN lc.traslado
ELSE NULL::numeric
END AS traslado_min,
lc.en_cola AND lc.mismo_comercio AS mismo_comercio,
lu.evaluada AS entrega_evaluada,
lc.en_cola AND NOT o.cancelado AND COALESCE(lc.espera, 0::numeric) > 0::numeric
AND stage_minutes(o.asignado_at, r.inicio_sel) > lc.max_llegada
AND (lc.mismo_comercio OR lc.traslado IS NULL OR lc.traslado <= lc.max_llegada) AS cola_justificable,
lc.fin_anterior AS fin_anterior_at,
lc.en_cola AND NOT o.cancelado AND o.inicio_picking_at IS NULL AND o.picking_at IS NOT NULL AS traslado_estimado,
COALESCE(o.pedidos_en_lote > 1, false) AND o.lote_id IS NOT NULL AND NOT o.cancelado AND o.ultimo_producto_at IS NULL AND o.checkout_at IS NOT NULL AND r.inicio_sel IS NOT NULL AS fin_seleccion_estimado
FROM orders o
LEFT JOIN choppers c ON c.id = o.chopper_id
CROSS JOIN LATERAL ( SELECT LEAST(o.primera_asignacion_at, o.asignado_at) AS primera,
o.reasignaciones > 0 OR COALESCE(o.primera_asignacion_at < o.asignado_at, false) AS reasignado,
COALESCE(o.asignado_at > o.primera_asignacion_at, false) AS hora_conocida,
COALESCE(o.inicio_picking_at, o.picking_at) AS inicio_sel,
COALESCE(o.ultimo_producto_at, o.checkout_at) AS fin_sel) r
LEFT JOIN LATERAL ( SELECT p.comercio, p.ultimo_producto_at, p.checkout_at, p.en_camino_at
FROM orders p
WHERE o.posicion_en_lote >= 2 AND o.pedidos_en_lote > 1 AND p.lote_id = o.lote_id AND p.posicion_en_lote = (o.posicion_en_lote - 1) AND p.id <> o.id AND NOT p.es_prueba
AND COALESCE(NULLIF(btrim(p.id_chopper_sistema), ''::text), p.chopper_id::text) IS NOT DISTINCT FROM COALESCE(NULLIF(btrim(o.id_chopper_sistema), ''::text), o.chopper_id::text)
LIMIT 1) prev ON true
LEFT JOIN LATERAL ( SELECT es.max_llegada_min, es.max_caja_min
FROM estandares_tiempo es
WHERE es.vigente_desde <= dia_pedido(o.creado_at, o.created_at)
ORDER BY es.vigente_desde DESC
LIMIT 1) est ON o.posicion_en_lote >= 2 AND o.pedidos_en_lote > 1
CROSS JOIN LATERAL ( SELECT
CASE
WHEN prev.en_camino_at IS NOT NULL THEN prev.en_camino_at
WHEN prev.checkout_at IS NOT NULL AND (prev.ultimo_producto_at IS NULL OR prev.checkout_at > prev.ultimo_producto_at) THEN prev.checkout_at
WHEN prev.ultimo_producto_at IS NOT NULL THEN prev.ultimo_producto_at + make_interval(secs => (60::numeric * LEAST(COALESCE(stage_minutes(prev.ultimo_producto_at, prev.en_camino_at), est.max_caja_min, 0::numeric), COALESCE(est.max_caja_min, 0::numeric)))::double precision)
ELSE NULL::timestamp with time zone
END AS fin_bruto) fb
CROSS JOIN LATERAL ( SELECT f.en_cola, f.fin_anterior, f.max_llegada, f.mismo_comercio,
stage_minutes(o.asignado_at, f.fin_anterior) AS espera,
stage_minutes(f.fin_anterior, r.inicio_sel) AS traslado
FROM ( SELECT COALESCE(o.posicion_en_lote >= 2 AND o.pedidos_en_lote > 1, false) AS en_cola,
CASE
WHEN o.posicion_en_lote >= 2 AND o.pedidos_en_lote > 1 AND r.inicio_sel IS NOT NULL THEN LEAST(GREATEST(COALESCE(fb.fin_bruto, r.inicio_sel), o.asignado_at), r.inicio_sel)
ELSE NULL::timestamp with time zone
END AS fin_anterior,
est.max_llegada_min AS max_llegada,
COALESCE(lower(btrim(prev.comercio)) = lower(btrim(o.comercio)), false) AS mismo_comercio) f) lc
CROSS JOIN LATERAL ( SELECT COALESCE(o.pedidos_en_lote, 1) <= 1 OR o.lote_id IS NULL OR NOT (EXISTS ( SELECT 1
FROM orders q
WHERE q.lote_id = o.lote_id AND q.id <> o.id AND q.pedidos_en_lote > 1 AND NOT q.es_prueba
AND COALESCE(NULLIF(btrim(q.id_chopper_sistema), ''::text), q.chopper_id::text) IS NOT DISTINCT FROM COALESCE(NULLIF(btrim(o.id_chopper_sistema), ''::text), o.chopper_id::text)
AND (q.entregado_at > o.entregado_at OR q.entregado_at = o.entregado_at AND q.posicion_en_lote > o.posicion_en_lote OR o.entregado_at IS NULL AND q.entregado_at IS NOT NULL))) AS evaluada) lu
LEFT JOIN LATERAL ( SELECT max(q.en_camino_at) AS salida
FROM orders q
WHERE o.pedidos_en_lote > 1 AND q.lote_id = o.lote_id AND q.pedidos_en_lote > 1 AND NOT q.es_prueba AND NOT q.cancelado
AND COALESCE(NULLIF(btrim(q.id_chopper_sistema), ''::text), q.chopper_id::text) IS NOT DISTINCT FROM COALESCE(NULLIF(btrim(o.id_chopper_sistema), ''::text), o.chopper_id::text)) ls ON true) t
LEFT JOIN modelo_entrega m ON m.vehiculo =
CASE
WHEN t.vehiculo = 'Carro'::text THEN 'Carro'::text
ELSE 'Moto'::text
END
LEFT JOIN LATERAL ( SELECT
CASE
WHEN NOT t.cancelado AND t.distancia_km > 0::numeric AND m.metodo IS NOT NULL THEN round(GREATEST(1::numeric, m.base_min + m.min_por_km * t.distancia_km), 1)
ELSE NULL::numeric
END AS esperada) e ON true
LEFT JOIN LATERAL ( SELECT
CASE
WHEN NOT t.cancelado AND t.tipo_programacion = 'programmed'::text AND t.programado_para IS NOT NULL AND t.entregado_at IS NOT NULL THEN round(EXTRACT(epoch FROM t.entregado_at - t.programado_para) / 60::numeric, 1)
ELSE NULL::numeric
END AS minutos) p ON true
LEFT JOIN ajustes_puntualidad aj ON true) v;

-- Recalcular los lotes ya importados: la vista recalcula los tiempos sola; se rehacen las justificaciones
-- automáticas de «espera por cola» (las que la base puso y nadie editó) y las pendientes de los lotes.
DELETE FROM public.justificaciones j
USING public.motivos_demora m, public.orders_tiempos t
WHERE j.motivo_id = m.id AND m.clave = 'cola_mismo_cliente'
AND j.etapa = 'llegada' AND j.estado = 'justificado'
AND j.detalle = 'Automático: espera por cola del mismo cliente.'
AND t.id = j.pedido_id AND NOT coalesce(t.cola_justificable, false);
SELECT public.crear_justificaciones_pendientes(ARRAY(SELECT o.id FROM public.orders o WHERE o.pedidos_en_lote > 1 AND NOT o.es_prueba));
