CREATE OR REPLACE VIEW public.reunion_choppers_semanal WITH (security_invoker=true) AS
WITH base AS (
 SELECT t.*, public.semana_caracas(COALESCE(t.creado_at,t.created_at)) semana,
 public.pedido_cancelado(t.cancelado,t.estado_origen) es_cancelado,
 (NOT t.cancelado AND t.entregado_at IS NOT NULL AND NOT public.estado_no_completado(t.estado_origen)) es_entregado,
 extract(epoch FROM (t.entregado_at - CASE WHEN t.tipo_programacion='asap' THEN t.creado_at ELSE COALESCE(t.asignado_at,t.picking_at) END))/60 duracion
 FROM public.orders_tiempos t
), soltados AS (
 -- Una reasignación cuenta para el chopper que tenía el pedido y lo perdió, no para quien lo recibió.
 SELECT public.semana_caracas(COALESCE(o.creado_at,o.created_at)) semana, a.chopper_id, count(DISTINCT a.order_id)::int reasignados
 FROM public.pedido_asignaciones a JOIN public.orders o ON o.id=a.order_id
 WHERE NOT a.actual AND a.chopper_id IS DISTINCT FROM o.chopper_id
 GROUP BY 1,2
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
 COALESCE(g.asap,0) asap,COALESCE(g.programados,0) programados,COALESCE(r.reasignados,0) reasignados,
 g.asap_min,g.programados_min,g.llegada_comercio,g.seleccion_productos,g.caja_pago,g.entrega_cliente,g.fill_rate,g.calificacion
 FROM semanas s CROSS JOIN public.choppers c LEFT JOIN grupos g ON g.semana=s.semana AND g.chopper_id=c.id
 LEFT JOIN soltados r ON r.semana=s.semana AND r.chopper_id=c.id
 WHERE c.estado='Activo' OR g.pedidos>0 OR r.reasignados>0
 UNION ALL
 SELECT semana,NULL::uuid,'—','Sin chopper asociado',NULL::text,NULL::text,pedidos,entregados,cancelados,otros,asap,programados,0,asap_min,programados_min,llegada_comercio,seleccion_productos,caja_pago,entrega_cliente,fill_rate,calificacion FROM grupos WHERE chopper_id IS NULL
)
SELECT *,round(100.0*pedidos/NULLIF(sum(pedidos) OVER(PARTITION BY semana),0),1) participacion FROM filas;