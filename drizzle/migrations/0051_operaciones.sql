-- Mantener las decisiones históricas y las firmas que usan las importaciones anteriores.
DROP TRIGGER IF EXISTS orders_justificaciones_insert ON public.orders;
DROP TRIGGER IF EXISTS orders_justificaciones_update ON public.orders;
DROP TRIGGER IF EXISTS ajustes_operacion_justificaciones ON public.ajustes_operacion;
DROP TRIGGER IF EXISTS estandares_tiempo_justificaciones ON public.estandares_tiempo;
CREATE OR REPLACE FUNCTION public.crear_justificaciones_pendientes(_pedidos uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
CREATE OR REPLACE FUNCTION public.justificar_colas(_pedidos uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
CREATE OR REPLACE FUNCTION public.revisar_justificaciones_lotes(_claves text[])
RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
REVOKE INSERT, UPDATE, DELETE ON public.justificaciones FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guardar_justificacion(uuid,text,text,uuid,text,text)
  FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Retirar los excesos de tiempo de la cola de revisión sin modificar las otras alertas.
-- Conservar las columnas de la versión instalada (incluidas las de lotes).
DO $$
DECLARE definicion text := pg_get_viewdef('public.pedidos_feedback'::regclass, true);
BEGIN
  IF definicion ~ '([[:alnum:]_]+[.])?pendientes[]]' THEN
    EXECUTE 'CREATE OR REPLACE VIEW public.pedidos_feedback WITH (security_invoker=true) AS ' ||
      regexp_replace(definicion, '([[:alnum:]_]+[.])?pendientes[]]', 'NULL::text]');
  END IF;
END $$;
--> statement-breakpoint
-- Último día con pedidos reales. La carga suele hacerse al día siguiente.
CREATE FUNCTION public.resumen_ultima_carga()
RETURNS TABLE(dia date, pedidos bigint, fill_rate numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  SELECT public.dia_pedido(t.creado_at,t.created_at), count(*),
    round(avg(t.fill_rate) FILTER (WHERE trim(t.comercio) NOT IN ('','Sin comercio')),1)
  FROM public.orders_tiempos t
  WHERE public.is_active_staff() AND NOT t.es_prueba AND NOT t.cancelado
  GROUP BY 1 ORDER BY 1 DESC NULLS LAST LIMIT 1
$$;
--> statement-breakpoint
CREATE FUNCTION public.buscar_operacion(_texto text)
RETURNS TABLE(tipo text, id uuid, titulo text, detalle text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  WITH filtro AS (
    SELECT lower(trim(_texto)) q WHERE public.is_active_staff() AND length(trim(_texto)) BETWEEN 2 AND 80
  )
  (SELECT 'Chopper', c.id, c.nombre::text, c.codigo::text
    FROM public.choppers c CROSS JOIN filtro
    WHERE strpos(lower(concat_ws(' ',c.nombre,c.codigo,c.cedula,c.id_sistema)),q)>0
    ORDER BY lower(c.codigo)=q DESC,c.nombre LIMIT 6)
  UNION ALL
  (SELECT 'Pedido', o.id, o.codigo_pedido::text, o.comercio::text
    FROM public.orders o CROSS JOIN filtro
    WHERE NOT o.es_prueba AND strpos(lower(o.codigo_pedido),q)>0
    ORDER BY lower(o.codigo_pedido)=q DESC,o.created_at DESC LIMIT 5)
  UNION ALL
  (SELECT 'Comercio', c.id, c.nombre::text, c.zona::text
    FROM public.comercios c CROSS JOIN filtro
    WHERE strpos(lower(c.nombre),q)>0 ORDER BY c.nombre LIMIT 5)
  UNION ALL
  (SELECT 'Deuda', d.chopper_id, d.codigo::text, concat_ws(' · ',c.nombre,d.concepto)
    FROM public.debts d JOIN public.choppers c ON c.id=d.chopper_id CROSS JOIN filtro
    WHERE strpos(lower(d.codigo),q)>0 ORDER BY lower(d.codigo)=q DESC,d.codigo LIMIT 5)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.buscar_operacion(text), public.resumen_ultima_carga() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.buscar_operacion(text), public.resumen_ultima_carga() TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE VIEW public.movimientos_abonos WITH (security_invoker=true) AS
WITH historial AS (
  SELECT p.*,d.numero_cuotas,d.monto_total,d.total_cubierto-d.monto_pagado+
    sum(CASE WHEN p.anulado THEN 0 ELSE p.monto END) OVER
    (PARTITION BY p.debt_id ORDER BY p.fecha,p.created_at,p.id) AS acumulado
  FROM public.payments p JOIN public.debts_resumen d ON d.id=p.debt_id
)
SELECT h.*, greatest(monto_total-acumulado,0) saldo_posterior,
  public.cuotas_cubiertas(monto_total,numero_cuotas,acumulado) completas,
  public.cuotas_cubiertas(monto_total,numero_cuotas,acumulado-CASE WHEN anulado THEN 0 ELSE monto END) anteriores,
  greatest(monto_total-acumulado+CASE WHEN anulado THEN 0 ELSE monto END,0) saldo_anterior
FROM historial h;
