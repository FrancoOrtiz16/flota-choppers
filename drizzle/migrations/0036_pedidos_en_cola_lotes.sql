ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS cliente_id text,
ADD COLUMN IF NOT EXISTS lote_id text,
ADD COLUMN IF NOT EXISTS posicion_en_lote integer,
ADD COLUMN IF NOT EXISTS pedidos_en_lote integer NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS lote_manual boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders
ADD CONSTRAINT orders_posicion_en_lote_check CHECK (posicion_en_lote IS NULL OR posicion_en_lote BETWEEN 1 AND 50),
ADD CONSTRAINT orders_pedidos_en_lote_check CHECK (pedidos_en_lote BETWEEN 1 AND 50);
COMMENT ON COLUMN public.orders.cliente_id IS 'ID del cliente en el sistema de origen; con el mismo chopper detecta pedidos en cola (lotes).';
COMMENT ON COLUMN public.orders.lote_manual IS 'true cuando lote_id/posición/total vinieron en el archivo: recalcular_lotes no los toca.';
CREATE INDEX IF NOT EXISTS idx_orders_lote ON public.orders (lote_id) WHERE lote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_cliente ON public.orders (cliente_id) WHERE cliente_id IS NOT NULL;
ALTER TABLE public.motivos_demora ADD COLUMN IF NOT EXISTS clave text;
CREATE UNIQUE INDEX IF NOT EXISTS motivos_demora_clave_key ON public.motivos_demora (clave) WHERE clave IS NOT NULL;
COMMENT ON COLUMN public.motivos_demora.clave IS 'Motivos que usa la base automáticamente (cola_mismo_cliente).';
CREATE OR REPLACE VIEW public.pedidos_reales WITH (security_invoker = true) AS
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
ultimo_producto_at,
reemplazos_rechazados,
comentarios_predefinidos,
vehiculo_pedido,
programado_para,
es_prueba,
motivo_reasignacion,
motivo_cancelacion_catalogo,
temas_comentario,
cliente_id,
lote_id,
posicion_en_lote,
pedidos_en_lote,
lote_manual
FROM orders
WHERE NOT es_prueba;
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
fin_anterior_at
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
o.inicio_picking_at IS NULL AND o.picking_at IS NOT NULL AND NOT lc.en_cola AS seleccion_estimada,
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
AND stage_minutes(o.asignado_at, o.inicio_picking_at) > lc.max_llegada
AND (lc.mismo_comercio OR lc.traslado IS NULL OR lc.traslado <= lc.max_llegada) AS cola_justificable,
lc.fin_anterior AS fin_anterior_at
FROM orders o
LEFT JOIN choppers c ON c.id = o.chopper_id
CROSS JOIN LATERAL ( SELECT LEAST(o.primera_asignacion_at, o.asignado_at) AS primera,
o.reasignaciones > 0 OR COALESCE(o.primera_asignacion_at < o.asignado_at, false) AS reasignado,
COALESCE(o.asignado_at > o.primera_asignacion_at, false) AS hora_conocida,
CASE
WHEN o.posicion_en_lote >= 2 AND o.pedidos_en_lote > 1 THEN o.inicio_picking_at
ELSE COALESCE(o.inicio_picking_at, o.picking_at)
END AS inicio_sel,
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
WHEN prev.checkout_at IS NOT NULL AND (prev.ultimo_producto_at IS NULL OR prev.checkout_at > prev.ultimo_producto_at) THEN prev.checkout_at
WHEN prev.ultimo_producto_at IS NOT NULL THEN prev.ultimo_producto_at + make_interval(secs => (60::numeric * LEAST(COALESCE(stage_minutes(prev.ultimo_producto_at, prev.en_camino_at), est.max_caja_min, 0::numeric), COALESCE(est.max_caja_min, 0::numeric)))::double precision)
ELSE NULL::timestamp with time zone
END AS fin_bruto) fb
CROSS JOIN LATERAL ( SELECT f.en_cola, f.fin_anterior, f.max_llegada, f.mismo_comercio,
stage_minutes(o.asignado_at, f.fin_anterior) AS espera,
stage_minutes(f.fin_anterior, o.inicio_picking_at) AS traslado
FROM ( SELECT COALESCE(o.posicion_en_lote >= 2 AND o.pedidos_en_lote > 1, false) AS en_cola,
CASE
WHEN o.posicion_en_lote >= 2 AND o.pedidos_en_lote > 1 AND o.inicio_picking_at IS NOT NULL THEN LEAST(GREATEST(COALESCE(fb.fin_bruto, o.inicio_picking_at), o.asignado_at), o.inicio_picking_at)
ELSE NULL::timestamp with time zone
END AS fin_anterior,
est.max_llegada_min AS max_llegada,
COALESCE(lower(btrim(prev.comercio)) = lower(btrim(o.comercio)), false) AS mismo_comercio) f) lc
CROSS JOIN LATERAL ( SELECT COALESCE(o.pedidos_en_lote, 1) <= 1 OR o.lote_id IS NULL OR NOT (EXISTS ( SELECT 1
FROM orders q
WHERE q.lote_id = o.lote_id AND q.id <> o.id AND q.pedidos_en_lote > 1 AND NOT q.es_prueba
AND COALESCE(NULLIF(btrim(q.id_chopper_sistema), ''::text), q.chopper_id::text) IS NOT DISTINCT FROM COALESCE(NULLIF(btrim(o.id_chopper_sistema), ''::text), o.chopper_id::text)
AND (q.entregado_at > o.entregado_at OR q.entregado_at = o.entregado_at AND q.posicion_en_lote > o.posicion_en_lote OR o.entregado_at IS NULL AND q.entregado_at IS NOT NULL))) AS evaluada) lu) t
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
CREATE OR REPLACE VIEW public.lotes_grupos WITH (security_invoker = true) AS
SELECT min(semana_caracas(COALESCE(t.creado_at, t.created_at))) AS semana,
min((t.entregado_at AT TIME ZONE 'America/Caracas')::date) AS dia,
t.chopper_id,
t.pedidos_en_lote > 1 AS en_lote,
CASE WHEN t.pedidos_en_lote > 1 THEN t.lote_id ELSE t.id::text END AS grupo,
count(*)::integer AS pedidos,
CASE WHEN max(t.entregado_at) > min(t.asignado_at) AND max(t.entregado_at) - min(t.asignado_at) <= interval '12 hours'
THEN round((EXTRACT(epoch FROM max(t.entregado_at) - min(t.asignado_at)) / 3600)::numeric, 4) END AS horas
FROM public.orders_tiempos t
WHERE NOT t.es_prueba AND NOT t.cancelado AND t.entregado_at IS NOT NULL AND NOT public.estado_no_completado(t.estado_origen)
GROUP BY t.chopper_id, t.pedidos_en_lote > 1, CASE WHEN t.pedidos_en_lote > 1 THEN t.lote_id ELSE t.id::text END;
CREATE OR REPLACE VIEW public.lotes_chopper_semanal WITH (security_invoker = true) AS
SELECT g.semana, g.chopper_id,
sum(g.pedidos)::integer AS entregados,
COALESCE(sum(g.pedidos) FILTER (WHERE g.en_lote), 0)::integer AS en_lote,
count(*) FILTER (WHERE g.en_lote)::integer AS lotes,
round(100.0 * COALESCE(sum(g.pedidos) FILTER (WHERE g.en_lote), 0) / NULLIF(sum(g.pedidos), 0), 1) AS pct_lote,
COALESCE(sum(g.pedidos) FILTER (WHERE g.en_lote AND g.horas IS NOT NULL), 0)::integer AS pedidos_lote_validos,
COALESCE(sum(g.horas) FILTER (WHERE g.en_lote), 0) AS horas_lote,
COALESCE(sum(g.pedidos) FILTER (WHERE NOT g.en_lote AND g.horas IS NOT NULL), 0)::integer AS pedidos_sin_lote_validos,
COALESCE(sum(g.horas) FILTER (WHERE NOT g.en_lote), 0) AS horas_sin_lote,
round(sum(g.pedidos) FILTER (WHERE g.en_lote AND g.horas IS NOT NULL) / NULLIF(sum(g.horas) FILTER (WHERE g.en_lote), 0), 2) AS pph_lote,
round(sum(g.pedidos) FILTER (WHERE NOT g.en_lote AND g.horas IS NOT NULL) / NULLIF(sum(g.horas) FILTER (WHERE NOT g.en_lote), 0), 2) AS pph_sin_lote
FROM public.lotes_grupos g
GROUP BY g.semana, g.chopper_id;
CREATE OR REPLACE VIEW public.lotes_chopper_diario WITH (security_invoker = true) AS
SELECT g.dia, g.chopper_id,
sum(g.pedidos)::integer AS entregados,
COALESCE(sum(g.pedidos) FILTER (WHERE g.en_lote), 0)::integer AS en_lote,
count(*) FILTER (WHERE g.en_lote)::integer AS lotes,
COALESCE(sum(g.pedidos) FILTER (WHERE g.en_lote AND g.horas IS NOT NULL), 0)::integer AS pedidos_lote_validos,
COALESCE(sum(g.horas) FILTER (WHERE g.en_lote), 0) AS horas_lote,
COALESCE(sum(g.pedidos) FILTER (WHERE NOT g.en_lote AND g.horas IS NOT NULL), 0)::integer AS pedidos_sin_lote_validos,
COALESCE(sum(g.horas) FILTER (WHERE NOT g.en_lote), 0) AS horas_sin_lote
FROM public.lotes_grupos g
GROUP BY g.dia, g.chopper_id;
REVOKE ALL ON public.lotes_grupos, public.lotes_chopper_semanal, public.lotes_chopper_diario FROM anon;
GRANT SELECT ON public.lotes_grupos, public.lotes_chopper_semanal, public.lotes_chopper_diario TO authenticated;
GRANT ALL ON public.lotes_grupos, public.lotes_chopper_semanal, public.lotes_chopper_diario TO service_role;
CREATE OR REPLACE FUNCTION public.recalcular_lotes(_claves text[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _n integer; _m integer;
BEGIN
IF auth.uid() IS NOT NULL AND NOT public.es_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
WITH base AS (
SELECT o.id, o.codigo_pedido, coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) AS clave,
btrim(o.cliente_id) AS cliente, o.asignado_at, o.entregado_at, o.inicio_picking_at
FROM public.orders o
WHERE NOT o.lote_manual AND NOT o.es_prueba AND NOT public.pedido_cancelado(o.cancelado, o.estado_origen)
AND nullif(btrim(o.cliente_id),'') IS NOT NULL AND o.asignado_at IS NOT NULL
AND coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) IS NOT NULL
AND (_claves IS NULL OR coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) = ANY(_claves))
), previos AS (
SELECT b.*, max(b.entregado_at) OVER (PARTITION BY b.clave, b.cliente ORDER BY b.asignado_at, b.codigo_pedido
ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_max
FROM base b
), islas AS (
SELECT pv.*, sum(CASE WHEN pv.prev_max IS NOT NULL AND pv.asignado_at < pv.prev_max THEN 0 ELSE 1 END)
OVER (PARTITION BY pv.clave, pv.cliente ORDER BY pv.asignado_at, pv.codigo_pedido) AS isla
FROM previos pv
), lotes AS (
SELECT i.id, count(*) OVER (PARTITION BY i.clave, i.cliente, i.isla) AS total,
first_value(i.codigo_pedido) OVER (PARTITION BY i.clave, i.cliente, i.isla ORDER BY i.asignado_at, i.codigo_pedido) AS lote,
row_number() OVER (PARTITION BY i.clave, i.cliente, i.isla ORDER BY coalesce(i.inicio_picking_at, i.asignado_at), i.asignado_at, i.codigo_pedido) AS pos
FROM islas i
), objetivo AS (
SELECT o.id,
CASE WHEN l.total > 1 THEN l.lote END AS lote_id,
CASE WHEN l.total > 1 THEN l.pos::integer END AS pos,
CASE WHEN l.total > 1 THEN least(l.total, 50)::integer ELSE 1 END AS total
FROM public.orders o LEFT JOIN lotes l ON l.id = o.id
WHERE NOT o.lote_manual
AND (_claves IS NULL OR coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) = ANY(_claves))
)
UPDATE public.orders o SET lote_id = x.lote_id, posicion_en_lote = x.pos, pedidos_en_lote = x.total
FROM objetivo x
WHERE x.id = o.id AND (o.lote_id, o.posicion_en_lote, o.pedidos_en_lote) IS DISTINCT FROM (x.lote_id, x.pos, x.total);
GET DIAGNOSTICS _n = ROW_COUNT;
WITH conteo AS (
SELECT o.id, count(*) OVER (PARTITION BY o.lote_id) AS total,
row_number() OVER (PARTITION BY o.lote_id ORDER BY coalesce(o.inicio_picking_at, o.asignado_at), o.asignado_at, o.codigo_pedido) AS pos
FROM public.orders o WHERE o.lote_manual AND o.lote_id IS NOT NULL
)
UPDATE public.orders o SET
pedidos_en_lote = CASE WHEN o.pedidos_en_lote <= 1 THEN least(k.total, 50)::integer ELSE o.pedidos_en_lote END,
posicion_en_lote = coalesce(o.posicion_en_lote, least(k.pos, 50)::integer)
FROM conteo k WHERE k.id = o.id AND k.total > 1 AND (o.pedidos_en_lote <= 1 OR o.posicion_en_lote IS NULL);
GET DIAGNOSTICS _m = ROW_COUNT;
RETURN _n + _m;
END $$;
REVOKE ALL ON FUNCTION public.recalcular_lotes(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalcular_lotes(text[]) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.justificar_colas(_pedidos uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _mot uuid; _n integer;
BEGIN
SELECT id INTO _mot FROM public.motivos_demora WHERE clave = 'cola_mismo_cliente' AND activo AND 'llegada' = ANY(etapas) LIMIT 1;
IF _mot IS NULL THEN RETURN 0; END IF;
INSERT INTO public.justificaciones (pedido_id, etapa, estado, motivo_id, detalle)
SELECT t.id, 'llegada', 'justificado', _mot, 'Automático: espera por cola del mismo cliente.'
FROM public.orders_tiempos t
WHERE t.cola_justificable AND (_pedidos IS NULL OR t.id = ANY(_pedidos))
ON CONFLICT (pedido_id, etapa) DO UPDATE SET estado = 'justificado', motivo_id = EXCLUDED.motivo_id, detalle = EXCLUDED.detalle
WHERE public.justificaciones.estado = 'pendiente';
GET DIAGNOSTICS _n = ROW_COUNT;
RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.justificar_colas(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.justificar_colas(uuid[]) TO service_role;
CREATE OR REPLACE FUNCTION public.crear_justificaciones_pendientes(_pedidos uuid[] DEFAULT NULL::uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
PERFORM public.justificar_colas(_pedidos);
INSERT INTO public.justificaciones (pedido_id, etapa)
SELECT pedido_id, etapa FROM public.tardanzas_pedido
WHERE justificacion_id IS NULL AND (_pedidos IS NULL OR pedido_id = ANY(_pedidos))
ON CONFLICT (pedido_id, etapa) DO NOTHING;
GET DIAGNOSTICS n = ROW_COUNT;
RETURN n;
END $function$;
ALTER FUNCTION public.importar_pedidos_json(jsonb) RENAME TO importar_pedidos_json_base;
CREATE OR REPLACE FUNCTION public.importar_pedidos_json(_pedidos jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE _r jsonb; _claves text[]; _lotes int; _en_lote int;
BEGIN
_r := public.importar_pedidos_json_base(_pedidos);
WITH archivo AS (
SELECT DISTINCT ON (btrim(a.codigo_pedido)) btrim(a.codigo_pedido) AS codigo, nullif(btrim(a.cliente_id),'') AS cliente_id, nullif(btrim(a.lote_id),'') AS lote_id,
CASE WHEN a.posicion_en_lote BETWEEN 1 AND 50 THEN a.posicion_en_lote END AS pos,
CASE WHEN a.pedidos_en_lote BETWEEN 1 AND 50 THEN a.pedidos_en_lote END AS total
FROM jsonb_to_recordset(_pedidos) AS a(codigo_pedido text, cliente_id text, lote_id text, posicion_en_lote int, pedidos_en_lote int, orden int)
WHERE coalesce(btrim(a.codigo_pedido),'') <> ''
ORDER BY btrim(a.codigo_pedido), a.orden DESC NULLS LAST
), nuevo AS (
SELECT o.id, coalesce(x.cliente_id, o.cliente_id) AS cliente_id, coalesce(x.lote_id, o.lote_id) AS lote_id,
CASE WHEN x.lote_id IS NOT NULL THEN x.pos ELSE o.posicion_en_lote END AS pos,
CASE WHEN x.lote_id IS NOT NULL THEN coalesce(x.total, 1) ELSE o.pedidos_en_lote END AS total,
o.lote_manual OR x.lote_id IS NOT NULL AS manual
FROM archivo x JOIN public.orders o ON o.codigo_pedido = x.codigo
WHERE x.cliente_id IS NOT NULL OR x.lote_id IS NOT NULL
)
UPDATE public.orders o SET cliente_id = nv.cliente_id, lote_id = nv.lote_id, posicion_en_lote = nv.pos, pedidos_en_lote = nv.total, lote_manual = nv.manual
FROM nuevo nv WHERE nv.id = o.id
AND (o.cliente_id, o.lote_id, o.posicion_en_lote, o.pedidos_en_lote, o.lote_manual) IS DISTINCT FROM (nv.cliente_id, nv.lote_id, nv.pos, nv.total, nv.manual);
SELECT coalesce(array_agg(DISTINCT coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text)), '{}') INTO _claves
FROM jsonb_to_recordset(_pedidos) AS a(codigo_pedido text) JOIN public.orders o ON o.codigo_pedido = btrim(a.codigo_pedido)
WHERE coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) IS NOT NULL AND (o.cliente_id IS NOT NULL OR o.lote_id IS NOT NULL);
IF cardinality(_claves) > 0 THEN
PERFORM public.recalcular_lotes(_claves);
PERFORM public.crear_justificaciones_pendientes(ARRAY(SELECT o.id FROM public.orders o WHERE o.pedidos_en_lote > 1
AND coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) = ANY(_claves)));
END IF;
SELECT count(DISTINCT o.lote_id), count(*) INTO _lotes, _en_lote
FROM public.orders o WHERE o.pedidos_en_lote > 1 AND o.codigo_pedido IN (SELECT btrim(y.codigo_pedido) FROM jsonb_to_recordset(_pedidos) AS y(codigo_pedido text));
RETURN _r || jsonb_build_object('lotes', _lotes, 'pedidos_en_lote', _en_lote);
END $$;
REVOKE ALL ON FUNCTION public.importar_pedidos_json(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_pedidos_json(jsonb) TO authenticated, service_role;
ALTER FUNCTION public.reunion_semanal(date) RENAME TO reunion_semanal_base;
CREATE OR REPLACE FUNCTION public.reunion_semanal(_semana date)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
BEGIN
RETURN public.reunion_semanal_base(_semana) || jsonb_build_object('lotes', (
SELECT jsonb_build_object(
'entregados', coalesce(sum(l.entregados),0)::int, 'en_lote', coalesce(sum(l.en_lote),0)::int, 'lotes', coalesce(sum(l.lotes),0)::int,
'pct_lote', round(100.0*sum(l.en_lote)/NULLIF(sum(l.entregados),0),1),
'pph_lote', round(sum(l.pedidos_lote_validos)/NULLIF(sum(l.horas_lote),0),2),
'pph_sin_lote', round(sum(l.pedidos_sin_lote_validos)/NULLIF(sum(l.horas_sin_lote),0),2),
'choppers', coalesce(jsonb_agg(jsonb_build_object('codigo', coalesce(c.codigo,'—'), 'nombre', coalesce(c.nombre,'Sin chopper asociado'),
'entregados', l.entregados, 'en_lote', l.en_lote, 'lotes', l.lotes, 'pct_lote', l.pct_lote, 'pph_lote', l.pph_lote, 'pph_sin_lote', l.pph_sin_lote)
ORDER BY l.en_lote DESC, l.entregados DESC, c.nombre), '[]'::jsonb))
FROM public.lotes_chopper_semanal l LEFT JOIN public.choppers c ON c.id = l.chopper_id
WHERE l.semana = _semana));
END $$;
REVOKE ALL ON FUNCTION public.reunion_semanal(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reunion_semanal(date) TO authenticated, service_role;