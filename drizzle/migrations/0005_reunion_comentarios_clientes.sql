CREATE OR REPLACE FUNCTION public.reunion_semanal(_semana date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF extract(isodow FROM _semana)<>1 THEN RAISE EXCEPTION 'La semana debe comenzar un lunes'; END IF;
 RETURN jsonb_build_object('semana',_semana,'fin',_semana+6,
 'general',COALESCE((SELECT to_jsonb(r) FROM public.resumen_cancelaciones_semanal r WHERE semana=_semana AND tipo_programacion='total'),'{}'::jsonb),
 'entregas',COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM public.resumen_entregas_semanal r WHERE semana=_semana),'[]'::jsonb),
 'etapas',COALESCE((SELECT to_jsonb(r) FROM public.resumen_etapas_semanal r WHERE semana=_semana),'{}'::jsonb),
 'choppers',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'chopper_id' ORDER BY pedidos DESC,nombre) FROM public.reunion_choppers_semanal r WHERE semana=_semana),'[]'::jsonb),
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