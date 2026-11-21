-- Rol «fill_rate»: una persona que solo sigue el fill rate de los comercios (página /fill-rate).
-- · No es personal del panel: is_active_staff() pasa a exigir admin o soporte, así que este rol no lee choppers,
--   pedidos, deudas ni nada de lo que protege esa función (antes bastaba con tener cualquier rol).
-- · Todo lo que ve sale de las funciones fill_rate_* (SECURITY DEFINER, solo para admin, soporte o fill_rate), con
--   la misma regla de metricas_comercios: promedio del fill rate de los pedidos del comercio (día del pedido en hora
--   de Caracas), sin pedidos de prueba ni cancelados. No devuelven choppers, clientes ni montos.
-- · El valor nuevo del enum se compara como texto (role::text) para poder usarlo en esta misma migración.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'fill_rate';

CREATE OR REPLACE FUNCTION public.is_active_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.id
    WHERE p.id = auth.uid() AND p.activo AND r.role::text IN ('admin', 'soporte'))
$$;

CREATE OR REPLACE FUNCTION public.puede_ver_fill_rate() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.id
    WHERE p.id = auth.uid() AND p.activo AND r.role::text IN ('admin', 'soporte', 'fill_rate'))
$$;
REVOKE ALL ON FUNCTION public.puede_ver_fill_rate() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.puede_ver_fill_rate() TO authenticated;

-- Mínimo de fill rate de Configuración (el resto de ajustes_operacion sigue solo para el personal).
CREATE OR REPLACE FUNCTION public.fill_rate_minimo() RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.puede_ver_fill_rate() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  RETURN coalesce((SELECT fill_rate_minimo FROM public.ajustes_operacion LIMIT 1), 90);
END $$;

-- Por comercio: fill rate del rango y del anterior (desde _desde_anterior hasta el día antes de _desde; por defecto,
-- un rango de igual largo), productos y faltantes.
CREATE OR REPLACE FUNCTION public.fill_rate_comercios(_desde date, _hasta date, _desde_anterior date DEFAULT NULL)
RETURNS TABLE (comercio_id uuid, comercio text, zona text, pedidos integer, productos_pedidos integer, productos_surtidos integer,
  fill_rate numeric, pedidos_anterior integer, fill_rate_anterior numeric, pedidos_con_faltantes integer, no_encontrados integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.puede_ver_fill_rate() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _desde IS NULL OR _hasta IS NULL OR _hasta < _desde OR _hasta - _desde > 400 THEN RAISE EXCEPTION 'Rango de fechas no válido'; END IF;
  _desde_anterior := coalesce(_desde_anterior, _desde - (_hasta - _desde + 1));
  IF _desde_anterior > _desde OR _desde - _desde_anterior > 400 THEN RAISE EXCEPTION 'Rango anterior no válido'; END IF;
  RETURN QUERY
  WITH base AS (
    SELECT t.id, trim(t.comercio) AS comercio, t.fill_rate, t.cantidad_productos_pedidos AS pedidos, t.cantidad_productos_surtidos AS surtidos,
      public.dia_pedido(t.creado_at, t.created_at) >= _desde AS actual
    FROM public.orders_tiempos t
    WHERE NOT t.es_prueba AND NOT t.cancelado AND trim(t.comercio) NOT IN ('', 'Sin comercio')
      AND public.dia_pedido(t.creado_at, t.created_at) BETWEEN _desde_anterior AND _hasta
  ), faltas AS (
    SELECT a.pedido_id, count(*)::int AS lineas
    FROM public.pedido_articulos a JOIN base b ON b.id = a.pedido_id AND b.actual
    WHERE a.estado = 'No encontrado'
    GROUP BY a.pedido_id
  )
  SELECT c.id, b.comercio, c.zona,
    count(b.fill_rate) FILTER (WHERE b.actual)::int,
    sum(b.pedidos) FILTER (WHERE b.actual AND b.fill_rate IS NOT NULL)::int,
    sum(b.surtidos) FILTER (WHERE b.actual AND b.fill_rate IS NOT NULL)::int,
    round(avg(b.fill_rate) FILTER (WHERE b.actual), 1),
    count(b.fill_rate) FILTER (WHERE NOT b.actual)::int,
    round(avg(b.fill_rate) FILTER (WHERE NOT b.actual), 1),
    count(f.pedido_id)::int,
    coalesce(sum(f.lineas), 0)::int
  FROM base b
  LEFT JOIN faltas f ON f.pedido_id = b.id
  LEFT JOIN public.comercios c ON trim(c.nombre) = b.comercio
  GROUP BY c.id, b.comercio, c.zona
  HAVING count(b.fill_rate) FILTER (WHERE b.actual) > 0 OR count(f.pedido_id) > 0;
END $$;

-- Fill rate por semana (lunes) de todos los comercios o de uno.
CREATE OR REPLACE FUNCTION public.fill_rate_tendencia(_desde date, _hasta date, _comercio text DEFAULT NULL)
RETURNS TABLE (semana date, pedidos integer, fill_rate numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.puede_ver_fill_rate() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _desde IS NULL OR _hasta IS NULL OR _hasta < _desde OR _hasta - _desde > 800 THEN RAISE EXCEPTION 'Rango de fechas no válido'; END IF;
  RETURN QUERY
  SELECT date_trunc('week', public.dia_pedido(t.creado_at, t.created_at))::date AS s, count(*)::int, round(avg(t.fill_rate), 1)
  FROM public.orders_tiempos t
  WHERE NOT t.es_prueba AND NOT t.cancelado AND t.fill_rate IS NOT NULL AND trim(t.comercio) NOT IN ('', 'Sin comercio')
    AND (_comercio IS NULL OR trim(t.comercio) = trim(_comercio))
    AND public.dia_pedido(t.creado_at, t.created_at) BETWEEN _desde AND _hasta
  GROUP BY s ORDER BY s;
END $$;

-- Productos «No encontrado» del rango por comercio, con cuántos pedidos y si cruzan el umbral de aviso.
CREATE OR REPLACE FUNCTION public.fill_rate_faltantes(_desde date, _hasta date, _comercio text DEFAULT NULL)
RETURNS TABLE (comercio text, producto_clave text, producto text, sku text, pedidos integer, ultima timestamptz, en_alerta boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.puede_ver_fill_rate() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _desde IS NULL OR _hasta IS NULL OR _hasta < _desde OR _hasta - _desde > 400 THEN RAISE EXCEPTION 'Rango de fechas no válido'; END IF;
  RETURN QUERY
  SELECT trim(t.comercio), a.producto_clave, max(coalesce(nullif(a.nombre, ''), a.sku)), max(a.sku),
    count(DISTINCT t.id)::int, max(coalesce(t.creado_at, t.created_at)),
    EXISTS (SELECT 1 FROM public.productos_no_encontrados_alertas al WHERE al.comercio = trim(t.comercio) AND al.producto_clave = a.producto_clave)
  FROM public.pedido_articulos a
  JOIN public.orders_tiempos t ON t.id = a.pedido_id
  WHERE a.estado = 'No encontrado' AND NOT t.es_prueba AND NOT t.cancelado AND trim(t.comercio) NOT IN ('', 'Sin comercio')
    AND (_comercio IS NULL OR trim(t.comercio) = trim(_comercio))
    AND public.dia_pedido(t.creado_at, t.created_at) BETWEEN _desde AND _hasta
  GROUP BY trim(t.comercio), a.producto_clave
  ORDER BY count(DISTINCT t.id) DESC, max(coalesce(t.creado_at, t.created_at)) DESC
  LIMIT 1000;
END $$;

-- Pedidos de un comercio con fill rate bajo 100 % o con productos no encontrados (sin chopper ni cliente).
CREATE OR REPLACE FUNCTION public.fill_rate_pedidos(_desde date, _hasta date, _comercio text)
RETURNS TABLE (codigo_pedido text, creado_at timestamptz, fill_rate numeric, productos_pedidos integer, productos_surtidos integer,
  faltantes jsonb, reemplazos jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.puede_ver_fill_rate() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _desde IS NULL OR _hasta IS NULL OR _hasta < _desde OR _hasta - _desde > 400 THEN RAISE EXCEPTION 'Rango de fechas no válido'; END IF;
  RETURN QUERY
  SELECT t.codigo_pedido, coalesce(t.creado_at, t.created_at), t.fill_rate, t.cantidad_productos_pedidos, t.cantidad_productos_surtidos,
    coalesce((SELECT jsonb_agg(jsonb_build_object('producto', coalesce(nullif(a.nombre, ''), a.sku), 'sku', a.sku, 'cantidad_pedida', a.cantidad_pedida) ORDER BY a.linea)
      FROM public.pedido_articulos a WHERE a.pedido_id = t.id AND a.estado = 'No encontrado'), '[]'::jsonb),
    coalesce((SELECT jsonb_agg(jsonb_build_object('producto', coalesce(nullif(a.nombre, ''), a.sku), 'reemplazo', a.reemplazo) ORDER BY a.linea)
      FROM public.pedido_articulos a WHERE a.pedido_id = t.id AND a.estado = 'Reemplazado' AND a.reemplazo <> ''), '[]'::jsonb)
  FROM public.orders_tiempos t
  WHERE NOT t.es_prueba AND NOT t.cancelado AND trim(t.comercio) = trim(_comercio)
    AND public.dia_pedido(t.creado_at, t.created_at) BETWEEN _desde AND _hasta
    AND (t.fill_rate < 100 OR EXISTS (SELECT 1 FROM public.pedido_articulos a WHERE a.pedido_id = t.id AND a.estado = 'No encontrado'))
  ORDER BY coalesce(t.creado_at, t.created_at) DESC
  LIMIT 500;
END $$;

REVOKE ALL ON FUNCTION public.fill_rate_minimo() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fill_rate_comercios(date, date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fill_rate_tendencia(date, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fill_rate_faltantes(date, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fill_rate_pedidos(date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fill_rate_minimo() TO authenticated;
GRANT EXECUTE ON FUNCTION public.fill_rate_comercios(date, date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fill_rate_tendencia(date, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fill_rate_faltantes(date, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fill_rate_pedidos(date, date, text) TO authenticated;
