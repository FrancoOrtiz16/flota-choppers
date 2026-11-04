CREATE OR REPLACE FUNCTION public.chopper_score_nivel(_score numeric) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE WHEN _score IS NULL THEN NULL WHEN _score>=90 THEN 'Élite' WHEN _score>=75 THEN 'Destacado' WHEN _score>=60 THEN 'Regular' ELSE 'En observación' END $$;

-- Pesos: servicio 35, tiempos 25, efectividad 20 (éxito 10 + fill rate 10), compromiso 20 (turnos 10 + volumen 10). Sin bonificaciones.
CREATE VIEW public.chopper_score_semanal WITH (security_invoker=true) AS
WITH est AS (
 SELECT vehiculo,
 max(maximo_min) FILTER(WHERE etapa='llegada_comercio') llegada,
 max(maximo_min) FILTER(WHERE etapa='caja_pago') caja,
 max(maximo_min) FILTER(WHERE etapa='entrega_cliente') entrega,
 max(maximo_min) FILTER(WHERE etapa='min_por_producto') por_producto
 FROM public.time_standards GROUP BY vehiculo
), ped AS (
 SELECT public.semana_caracas(COALESCE(t.creado_at,t.created_at)) semana, t.chopper_id, t.cancelado, t.fill_rate, t.calificacion_cliente,
 (NOT t.cancelado AND t.entregado_at IS NOT NULL AND NOT public.estado_no_completado(t.estado_origen)) entregado,
 (COALESCE(t.llegada_comercio<=e.llegada,true) AND COALESCE(t.seleccion_productos<=e.por_producto*NULLIF(t.cantidad_productos_pedidos,0),true)
  AND COALESCE(t.caja_pago<=e.caja,true) AND COALESCE(t.entrega_cliente<=e.entrega,true)) a_tiempo
 FROM public.orders_tiempos t LEFT JOIN est e ON e.vehiculo=t.vehiculo WHERE t.chopper_id IS NOT NULL
), g AS (
 SELECT semana,chopper_id,count(*)::int asignados,count(*) FILTER(WHERE entregado)::int entregados,
 count(*) FILTER(WHERE entregado AND a_tiempo)::int a_tiempo,
 avg(fill_rate) FILTER(WHERE NOT cancelado) fill, avg(calificacion_cliente) FILTER(WHERE NOT cancelado) cal
 FROM ped GROUP BY 1,2
), c AS (
 SELECT g.*, ch.codigo, ch.nombre, ch.flota,
 ((ch.lun='NC')::int+(ch.mar='NC')::int+(ch.mie='NC')::int+(ch.jue='NC')::int+(ch.vie='NC')::int+(ch.sab='NC')::int+(ch.dom='NC')::int) sin_confirmar,
 max(g.entregados) OVER(PARTITION BY g.semana,ch.flota) max_flota
 FROM g JOIN public.choppers ch ON ch.id=g.chopper_id
), p AS (
 SELECT semana,chopper_id,codigo,nombre,flota,asignados,entregados,a_tiempo,sin_confirmar,
 round(cal,2) calificacion, round(fill,1) fill_rate,
 round(COALESCE(cal,4.5)/5*35,2) servicio,
 round(CASE WHEN entregados>0 THEN a_tiempo::numeric/entregados*25 ELSE 0 END,2) tiempos,
 round(entregados::numeric/NULLIF(asignados,0)*10 + LEAST(COALESCE(fill,100),100)/100*10,2) efectividad,
 round(GREATEST(0,10-3*sin_confirmar) + LEAST(10,COALESCE(entregados::numeric/NULLIF(max_flota,0),0)*10),2) compromiso
 FROM c
)
SELECT *, round(servicio+tiempos+efectividad+compromiso,1) score, public.chopper_score_nivel(round(servicio+tiempos+efectividad+compromiso,1)) nivel FROM p;
GRANT SELECT ON public.chopper_score_semanal TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.reunion_semanal(_semana date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF extract(isodow FROM _semana)<>1 THEN RAISE EXCEPTION 'La semana debe comenzar un lunes'; END IF;
 RETURN jsonb_build_object('semana',_semana,'fin',_semana+6,
 'general',COALESCE((SELECT to_jsonb(r) FROM public.resumen_cancelaciones_semanal r WHERE semana=_semana AND tipo_programacion='total'),'{}'::jsonb),
 'entregas',COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM public.resumen_entregas_semanal r WHERE semana=_semana),'[]'::jsonb),
 'etapas',COALESCE((SELECT to_jsonb(r) FROM public.resumen_etapas_semanal r WHERE semana=_semana),'{}'::jsonb),
 'choppers',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'chopper_id' ORDER BY pedidos DESC,nombre) FROM public.reunion_choppers_semanal r WHERE semana=_semana),'[]'::jsonb),
 'score',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'chopper_id'-'semana' ORDER BY score DESC,nombre) FROM public.chopper_score_semanal r WHERE semana=_semana),'[]'::jsonb),
 'dias',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY dia) FROM (
 SELECT (COALESCE(creado_at,created_at) AT TIME ZONE 'America/Caracas')::date dia,count(*)::int pedidos,
 count(*) FILTER(WHERE NOT cancelado AND entregado_at IS NOT NULL AND NOT public.estado_no_completado(estado_origen))::int entregados,
 count(*) FILTER(WHERE public.pedido_cancelado(cancelado,estado_origen))::int cancelados
 FROM public.orders WHERE public.semana_caracas(COALESCE(creado_at,created_at))=_semana GROUP BY 1) r),'[]'::jsonb),
 'comentarios',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.fecha DESC) FROM (
 SELECT COALESCE(o.creado_at,o.created_at) fecha,o.codigo_pedido,COALESCE(c.nombre,'Sin chopper asociado') nombre,COALESCE(c.codigo,'—') codigo,
 o.calificacion_cliente calificacion,NULLIF(btrim(o.comentario_cliente),'') comentario,NULLIF(btrim(o.comentarios_predefinidos),'') predefinidos
 FROM public.orders o LEFT JOIN public.choppers c ON c.id=o.chopper_id
 WHERE public.semana_caracas(COALESCE(o.creado_at,o.created_at))=_semana
 AND (o.calificacion_cliente IS NOT NULL OR NULLIF(btrim(o.comentario_cliente),'') IS NOT NULL OR NULLIF(btrim(o.comentarios_predefinidos),'') IS NOT NULL)) r),'[]'::jsonb));
END $$;