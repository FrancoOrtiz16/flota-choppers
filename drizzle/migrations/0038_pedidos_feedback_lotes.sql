CREATE OR REPLACE VIEW public.pedidos_feedback WITH (security_invoker = true) AS
SELECT t.id,
t.codigo_pedido,
t.comercio,
t.tipo_programacion,
x.cancelado,
t.motivo_cancelacion,
t.estado_origen,
t.chopper_id,
t.chopper_nombre,
c.codigo AS chopper_codigo,
t.flota,
COALESCE(o.vehiculo_pedido,
CASE
WHEN t.vehiculo = ANY (ARRAY['Moto'::text, 'Carro'::text]) THEN t.vehiculo
ELSE NULL::text
END) AS vehiculo_pedido,
c.tipo AS tipo_chopper,
t.reasignado,
t.reasignaciones,
t.creado_at,
t.asignado_at,
t.picking_at AS llegada_comercio_at,
t.inicio_picking_at,
o.ultimo_producto_at,
t.checkout_at,
t.en_camino_at,
t.entregado_at,
t.espera_asignacion,
t.llegada_comercio,
t.espera_inicio_picking AS espera_inicio,
t.seleccion_productos AS seleccion,
t.caja_pago AS caja,
t.entrega_cliente AS entrega,
t.tiempo_total AS total,
CASE
WHEN o.ultimo_producto_at IS NOT NULL THEN 'ultimo_producto'::text
WHEN t.checkout_at IS NOT NULL THEN 'checkout'::text
ELSE NULL::text
END AS fin_seleccion_origen,
t.cantidad_productos_pedidos AS productos_pedidos,
t.cantidad_productos_surtidos AS productos_surtidos,
t.productos_eliminados,
t.reemplazos_ofrecidos,
t.reemplazos_aceptados,
o.reemplazos_rechazados,
t.fill_rate,
t.productos_recogidos AS productos_seleccion,
t.min_por_producto,
t.distancia_km,
t.entrega_esperada AS entrega_esperada_min,
t.entrega_desvio AS entrega_desvio_min,
t.calificacion_cliente,
t.comentario_cliente,
o.comentarios_predefinidos,
CASE
WHEN x.cancelado OR t.es_prueba THEN ''::text
ELSE array_to_string(array_remove(ARRAY[
CASE
WHEN (EXISTS ( SELECT 1
FROM ( SELECT u.m,
lag(u.m) OVER (ORDER BY u.i) AS previa
FROM unnest(ARRAY[t.creado_at,
CASE
WHEN NOT t.reasignado THEN t.asignado_at
ELSE NULL::timestamp with time zone
END, t.picking_at, t.inicio_picking_at, t.checkout_at, t.en_camino_at, t.entregado_at]) WITH ORDINALITY u(m, i)
WHERE u.m IS NOT NULL) s
WHERE s.m < s.previa)) THEN 'marcas fuera de orden'::text
ELSE NULL::text
END,
CASE
WHEN o.ultimo_producto_at > t.checkout_at THEN 'último producto después del checkout'::text
ELSE NULL::text
END,
CASE
WHEN t.cantidad_productos_surtidos > t.cantidad_productos_pedidos THEN 'surtidos > pedidos'::text
ELSE NULL::text
END,
CASE
WHEN t.calificacion_cliente <= 3 THEN 'calificación '::text || t.calificacion_cliente
ELSE NULL::text
END, tz.pendientes], NULL::text), ' | '::text)
END AS revisar,
CASE
WHEN x.cancelado THEN dia_pedido(t.creado_at, t.created_at)
WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas'::text)::date
ELSE NULL::date
END AS dia,
CASE
WHEN x.cancelado OR t.es_prueba THEN ''::text
ELSE array_to_string(array_remove(ARRAY[
CASE
WHEN t.creado_at IS NULL THEN 'falta marca de tiempo creado_at'::text
ELSE NULL::text
END,
CASE
WHEN t.asignado_at IS NULL THEN 'falta marca de tiempo asignado_at'::text
ELSE NULL::text
END,
CASE
WHEN t.picking_at IS NULL THEN 'falta marca de tiempo llegada_comercio_at'::text
ELSE NULL::text
END,
CASE
WHEN t.seleccion_estimada THEN 'selección estimada (sin inicio del picking)'::text
ELSE NULL::text
END,
CASE
WHEN t.checkout_at IS NULL AND o.ultimo_producto_at IS NULL THEN 'falta marca de tiempo checkout_at'::text
ELSE NULL::text
END,
CASE
WHEN t.en_camino_at IS NULL THEN 'falta marca de tiempo en_camino_at'::text
ELSE NULL::text
END,
CASE
WHEN t.entregado_at IS NULL THEN 'falta marca de tiempo entregado_at'::text
ELSE NULL::text
END,
CASE
WHEN t.llegada_comercio < 1::numeric THEN 'llegada < 1 min (ya estaba en el comercio)'::text
ELSE NULL::text
END,
CASE
WHEN COALESCE(t.cantidad_productos_pedidos, 0) = 0 AND COALESCE(t.productos_recogidos, 0) = 0 THEN 'sin productos'::text
ELSE NULL::text
END,
CASE
WHEN t.calificacion_cliente IS NULL THEN 'sin calificación'::text
ELSE NULL::text
END], NULL::text), ' | '::text)
END AS avisos,
t.seleccion_estimada,
CASE
WHEN x.cancelado OR t.es_prueba THEN '[]'::jsonb
ELSE COALESCE(tz.lista, '[]'::jsonb)
END AS tardanzas,
t.es_prueba,
t.programado_para,
t.puntualidad_min,
t.estado_puntualidad,
t.cliente_id,
t.lote_id,
t.posicion_en_lote,
t.pedidos_en_lote,
t.espera_cola_min,
t.traslado_min,
t.mismo_comercio,
t.entrega_evaluada,
t.cola_justificable,
t.fin_anterior_at
FROM orders_tiempos t
JOIN orders o ON o.id = t.id
LEFT JOIN choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL ( SELECT pedido_cancelado(t.cancelado, t.estado_origen) AS cancelado) x
CROSS JOIN LATERAL ( SELECT justificacion_exigida(COALESCE((t.entregado_at AT TIME ZONE 'America/Caracas'::text)::date, dia_pedido(t.creado_at, t.created_at))) AS exigida) e
LEFT JOIN LATERAL ( SELECT jsonb_agg(jsonb_build_object('etapa', s.etapa, 'minutos', s.minutos, 'maximo', s.maximo, 'exceso', round(s.minutos - s.maximo, 1), 'estado', COALESCE(j.estado, 'pendiente'::text), 'motivo', m.nombre, 'estimado', s.etapa = 'seleccion'::text AND t.seleccion_estimada) ORDER BY s.orden) AS lista,
string_agg(
CASE
WHEN COALESCE(j.estado, 'pendiente'::text) = 'pendiente'::text THEN
CASE s.etapa
WHEN 'llegada'::text THEN 'llegada'::text
WHEN 'seleccion'::text THEN 'selección'::text
WHEN 'caja'::text THEN 'caja'::text
ELSE 'entrega'::text
END || ' sobre el máximo'::text
ELSE NULL::text
END, ' | '::text ORDER BY s.orden) AS pendientes
FROM etapas_sobre_maximo(dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos, t.productos_recogidos::numeric, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s(etapa, orden, minutos, maximo)
LEFT JOIN justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
LEFT JOIN motivos_demora m ON m.id = j.motivo_id
WHERE e.exigida OR (j.estado = ANY (ARRAY['justificado'::text, 'no_justificado'::text]))) tz ON true;