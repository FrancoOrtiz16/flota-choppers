-- Misma población de pedidos que fill_rate_comercios, solo para el personal interno.
CREATE FUNCTION public.metricas_fill_choppers(_mes date, _zona text DEFAULT NULL)
RETURNS TABLE (
  chopper_id uuid, codigo text, nombre text, pedidos integer, fill_rate numeric,
  productos_pedidos bigint, productos_surtidos bigint, pedidos_anterior integer, fill_rate_anterior numeric
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH limites AS (SELECT date_trunc('month', _mes::timestamp)::date AS inicio),
  base AS (
    SELECT t.chopper_id, t.fill_rate, t.cantidad_productos_pedidos, t.cantidad_productos_surtidos,
      public.dia_pedido(t.creado_at,t.created_at) >= l.inicio AS actual
    FROM public.orders_tiempos t CROSS JOIN limites l
    WHERE public.is_active_staff() AND NOT t.es_prueba AND NOT t.cancelado
      AND t.fill_rate IS NOT NULL AND trim(t.comercio) NOT IN ('','Sin comercio')
      AND public.dia_pedido(t.creado_at,t.created_at) >= (l.inicio - interval '1 month')::date
      AND public.dia_pedido(t.creado_at,t.created_at) < (l.inicio + interval '1 month')::date
      AND (_zona IS NULL OR EXISTS (
        SELECT FROM public.comercios c WHERE trim(c.nombre)=trim(t.comercio) AND c.zona=_zona
      ))
  )
  SELECT ch.id,ch.codigo::text,ch.nombre::text,count(*) FILTER (WHERE b.actual)::integer,
    round(avg(b.fill_rate) FILTER (WHERE b.actual),1),
    sum(b.cantidad_productos_pedidos) FILTER (WHERE b.actual)::bigint,
    sum(b.cantidad_productos_surtidos) FILTER (WHERE b.actual)::bigint,
    count(*) FILTER (WHERE NOT b.actual)::integer,
    round(avg(b.fill_rate) FILTER (WHERE NOT b.actual),1)
  FROM base b JOIN public.choppers ch ON ch.id=b.chopper_id
  GROUP BY ch.id,ch.codigo,ch.nombre HAVING bool_or(b.actual)
  ORDER BY 5,4 DESC,ch.nombre,ch.id
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.metricas_fill_choppers(date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.metricas_fill_choppers(date,text) TO authenticated;
