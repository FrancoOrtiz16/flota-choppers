-- Aviso de faltantes por pedido: agrega el fill rate mensual del comercio del pedido (mes del pedido y mes anterior).
-- Misma regla que metricas_comercios (Comercios): promedio del fill rate de los pedidos del comercio en el mes
-- (día del pedido en hora de Caracas), sin pedidos de prueba ni cancelados.
-- Cambia las columnas que devuelve faltantes_por_avisar, por eso se borra y se vuelve a crear.
DROP FUNCTION IF EXISTS public.faltantes_por_avisar(text[]);
CREATE FUNCTION public.faltantes_por_avisar(_codigos text[])
RETURNS TABLE (pedido_id uuid, codigo_pedido text, comercio text, chopper_nombre text, creado_at timestamptz,
  productos_surtidos integer, productos_pedidos integer, faltantes jsonb, reemplazos jsonb,
  mes date, fill_rate_mes numeric, fill_rate_mes_anterior numeric)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT o.id, o.codigo_pedido, o.comercio, c.nombre, coalesce(o.creado_at, o.created_at),
    o.cantidad_productos_surtidos, o.cantidad_productos_pedidos, f.faltantes, r.reemplazos,
    m.mes, fr.actual, fr.anterior
  FROM public.orders o
  LEFT JOIN public.choppers c ON c.id = o.chopper_id
  CROSS JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object('clave', a.producto_clave, 'producto', coalesce(nullif(a.nombre, ''), a.sku), 'sku', a.sku,
      'cantidad_pedida', a.cantidad_pedida) ORDER BY a.linea) AS faltantes
    FROM public.pedido_articulos a
    WHERE a.pedido_id = o.id AND a.estado = 'No encontrado'
      AND NOT EXISTS (SELECT 1 FROM public.avisos_faltantes av, jsonb_array_elements(av.productos) p
        WHERE av.pedido_id = o.id AND p->>'clave' = a.producto_clave)
  ) f
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(jsonb_build_object('producto', coalesce(nullif(a.nombre, ''), a.sku), 'reemplazo', a.reemplazo) ORDER BY a.linea), '[]'::jsonb) AS reemplazos
    FROM public.pedido_articulos a
    WHERE a.pedido_id = o.id AND a.estado = 'Reemplazado' AND a.reemplazo <> ''
  ) r
  CROSS JOIN LATERAL (SELECT date_trunc('month', public.dia_pedido(o.creado_at, o.created_at))::date AS mes) m
  CROSS JOIN LATERAL (
    SELECT round(avg(t.fill_rate) FILTER (WHERE public.dia_pedido(t.creado_at, t.created_at) >= m.mes), 1) AS actual,
      round(avg(t.fill_rate) FILTER (WHERE public.dia_pedido(t.creado_at, t.created_at) < m.mes), 1) AS anterior
    FROM public.orders_tiempos t
    WHERE trim(t.comercio) = trim(o.comercio) AND NOT t.es_prueba AND NOT t.cancelado AND t.fill_rate IS NOT NULL
      AND public.dia_pedido(t.creado_at, t.created_at) >= (m.mes - interval '1 month')::date
      AND public.dia_pedido(t.creado_at, t.created_at) < (m.mes + interval '1 month')::date
  ) fr
  WHERE o.codigo_pedido = ANY(_codigos)
    AND NOT o.es_prueba AND NOT public.pedido_cancelado(o.cancelado, o.estado_origen)
    AND f.faltantes IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.pedido_articulos a WHERE a.pedido_id = o.id AND a.estado = 'Pendiente')
$$;
REVOKE ALL ON FUNCTION public.faltantes_por_avisar(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.faltantes_por_avisar(text[]) TO authenticated, service_role;
