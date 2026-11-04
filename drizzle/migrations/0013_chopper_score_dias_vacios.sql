CREATE OR REPLACE VIEW public.chopper_score_semanal WITH (security_invoker=true) AS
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
 ((ch.lun IS NOT DISTINCT FROM 'NC')::int+(ch.mar IS NOT DISTINCT FROM 'NC')::int+(ch.mie IS NOT DISTINCT FROM 'NC')::int+(ch.jue IS NOT DISTINCT FROM 'NC')::int+(ch.vie IS NOT DISTINCT FROM 'NC')::int+(ch.sab IS NOT DISTINCT FROM 'NC')::int+(ch.dom IS NOT DISTINCT FROM 'NC')::int) sin_confirmar,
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