CREATE VIEW public.reunion_choppers_semanal WITH (security_invoker=true) AS
WITH base AS (
 SELECT t.*, public.semana_caracas(COALESCE(t.creado_at,t.created_at)) semana,
 public.pedido_cancelado(t.cancelado,t.estado_origen) es_cancelado,
 (NOT t.cancelado AND t.entregado_at IS NOT NULL AND NOT public.estado_no_completado(t.estado_origen)) es_entregado,
 extract(epoch FROM (t.entregado_at - CASE WHEN t.tipo_programacion='asap' THEN t.creado_at ELSE COALESCE(t.asignado_at,t.picking_at) END))/60 duracion
 FROM public.orders_tiempos t
), grupos AS (
 SELECT semana,chopper_id, count(*)::int pedidos,
 count(*) FILTER(WHERE es_entregado)::int entregados,
 count(*) FILTER(WHERE es_cancelado)::int cancelados,
 count(*) FILTER(WHERE NOT es_entregado AND NOT es_cancelado)::int otros,
 count(*) FILTER(WHERE tipo_programacion='asap')::int asap,
 count(*) FILTER(WHERE tipo_programacion='programmed')::int programados,
 count(*) FILTER(WHERE reasignado)::int reasignados,
 round(avg(duracion) FILTER(WHERE es_entregado AND tipo_programacion='asap' AND duracion BETWEEN 0 AND 1440),1) asap_min,
 round(avg(duracion) FILTER(WHERE es_entregado AND tipo_programacion='programmed' AND duracion BETWEEN 0 AND 1440),1) programados_min,
 round(avg(llegada_comercio) FILTER(WHERE NOT cancelado),1) llegada_comercio,
 round(avg(seleccion_productos) FILTER(WHERE NOT cancelado),1) seleccion_productos,
 round(avg(caja_pago) FILTER(WHERE NOT cancelado),1) caja_pago,
 round(avg(entrega_cliente) FILTER(WHERE NOT cancelado),1) entrega_cliente,
 round(avg(fill_rate) FILTER(WHERE NOT cancelado),1) fill_rate,
 round(avg(calificacion_cliente) FILTER(WHERE NOT cancelado),1) calificacion
 FROM base GROUP BY semana,chopper_id
), semanas AS (SELECT DISTINCT semana FROM base), filas AS (
 SELECT s.semana,c.id chopper_id,c.codigo,c.nombre,c.flota,c.vehiculo,
 COALESCE(g.pedidos,0) pedidos,COALESCE(g.entregados,0) entregados,COALESCE(g.cancelados,0) cancelados,COALESCE(g.otros,0) otros,
 COALESCE(g.asap,0) asap,COALESCE(g.programados,0) programados,COALESCE(g.reasignados,0) reasignados,
 g.asap_min,g.programados_min,g.llegada_comercio,g.seleccion_productos,g.caja_pago,g.entrega_cliente,g.fill_rate,g.calificacion
 FROM semanas s CROSS JOIN public.choppers c LEFT JOIN grupos g ON g.semana=s.semana AND g.chopper_id=c.id
 WHERE c.estado='Activo' OR g.pedidos>0
 UNION ALL
 SELECT semana,NULL::uuid,'—','Sin chopper asociado',NULL::text,NULL::text,pedidos,entregados,cancelados,otros,asap,programados,reasignados,asap_min,programados_min,llegada_comercio,seleccion_productos,caja_pago,entrega_cliente,fill_rate,calificacion FROM grupos WHERE chopper_id IS NULL
)
SELECT *,round(100.0*pedidos/NULLIF(sum(pedidos) OVER(PARTITION BY semana),0),1) participacion FROM filas;
GRANT SELECT ON public.reunion_choppers_semanal TO authenticated,service_role;
CREATE FUNCTION public.reunion_semanal(_semana date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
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
 FROM public.orders WHERE public.semana_caracas(COALESCE(creado_at,created_at))=_semana GROUP BY 1) r),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.reunion_semanal(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reunion_semanal(date) TO authenticated;
CREATE TABLE public.reunion_enlaces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), semana date NOT NULL, informe jsonb NOT NULL,
 token_hash text NOT NULL UNIQUE, creado_por uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(), vence_at timestamptz NOT NULL DEFAULT now()+interval '30 days', revocado boolean NOT NULL DEFAULT false
);
GRANT SELECT,UPDATE ON public.reunion_enlaces TO authenticated;
GRANT ALL ON public.reunion_enlaces TO service_role;
ALTER TABLE public.reunion_enlaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY reunion_enlaces_lectura ON public.reunion_enlaces FOR SELECT TO authenticated USING(public.is_active_staff());
CREATE POLICY reunion_enlaces_revocar ON public.reunion_enlaces FOR UPDATE TO authenticated USING(public.is_active_staff()) WITH CHECK(public.is_active_staff());
REVOKE UPDATE ON public.reunion_enlaces FROM authenticated;
GRANT UPDATE(revocado) ON public.reunion_enlaces TO authenticated;
CREATE FUNCTION public.compartir_reunion(_semana date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE token text; reporte jsonb; enlace public.reunion_enlaces;
BEGIN
 IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
 reporte:=public.reunion_semanal(_semana);
 token:=encode(extensions.gen_random_bytes(32),'hex');
 INSERT INTO public.reunion_enlaces(semana,informe,token_hash) VALUES(_semana,reporte,encode(extensions.digest(token,'sha256'),'hex')) RETURNING * INTO enlace;
 RETURN jsonb_build_object('id',enlace.id,'token',token,'vence_at',enlace.vence_at);
END $$;
REVOKE ALL ON FUNCTION public.compartir_reunion(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.compartir_reunion(date) TO authenticated;
CREATE FUNCTION public.leer_reunion_compartida(_token text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT informe || jsonb_build_object('compartido_at',created_at,'vence_at',vence_at) FROM public.reunion_enlaces
 WHERE length(_token)=64 AND _token ~ '^[0-9a-f]{64}$' AND token_hash=encode(extensions.digest(_token,'sha256'),'hex') AND NOT revocado AND vence_at>now()
$$;
REVOKE ALL ON FUNCTION public.leer_reunion_compartida(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leer_reunion_compartida(text) TO anon,authenticated;
COMMENT ON TABLE public.reunion_enlaces IS 'Informes operativos congelados para reuniones; acceso externo solo mediante token aleatorio SHA256, revocable y con vencimiento. Sin datos de contacto ni deudas.';