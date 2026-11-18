-- Productos de cada pedido y avisos de productos «No encontrado» repetidos.
-- · pedido_articulos: una fila por producto del pedido, cargada por importar_pedidos_json cuando el JSON trae
--   «productos_detalle» (si el pedido no lo trae, sus productos guardados no se tocan). El estado es Encontrado,
--   No encontrado, Reemplazado o Parcial.
-- · productos_no_encontrados_alertas: el mismo producto (por SKU, o por nombre sin SKU) marcado «No encontrado» en
--   faltante_umbral pedidos o más del mismo comercio en los últimos faltante_dias días (ajustes_operacion; 3 en 7 por
--   defecto). Sin pedidos de prueba ni cancelados.
-- · faltantes_notificados: cuándo se avisó por Slack cada producto y comercio. Un producto se vuelve a avisar solo
--   cuando pasó la ventana desde el último aviso y sigue cruzando el umbral.
ALTER TABLE public.ajustes_operacion
ADD COLUMN IF NOT EXISTS faltante_umbral integer NOT NULL DEFAULT 3,
ADD COLUMN IF NOT EXISTS faltante_dias integer NOT NULL DEFAULT 7;
ALTER TABLE public.ajustes_operacion
ADD CONSTRAINT ajustes_operacion_faltante_umbral_check CHECK (faltante_umbral BETWEEN 2 AND 100),
ADD CONSTRAINT ajustes_operacion_faltante_dias_check CHECK (faltante_dias BETWEEN 1 AND 90);
COMMENT ON COLUMN public.ajustes_operacion.faltante_umbral IS 'Veces que un producto debe salir «No encontrado» en el mismo comercio para avisar.';
COMMENT ON COLUMN public.ajustes_operacion.faltante_dias IS 'Ventana en días para contar los «No encontrado» de un producto.';

-- Clave del producto: el SKU si viene; si no, el nombre normalizado (sin mayúsculas, acentos ni espacios extra).
CREATE OR REPLACE FUNCTION public.clave_producto(_sku text, _nombre text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN nullif(btrim(coalesce(_sku, '')), '') IS NOT NULL THEN 'sku:' || lower(btrim(_sku))
              ELSE 'nombre:' || public.clave_comercio(_nombre) END
$$;

CREATE TABLE IF NOT EXISTS public.pedido_articulos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  linea integer NOT NULL CHECK (linea BETWEEN 1 AND 500),
  sku text NOT NULL DEFAULT '' CHECK (length(sku) <= 100),
  nombre text NOT NULL DEFAULT '' CHECK (length(nombre) <= 300),
  cantidad_pedida numeric(10,3) CHECK (cantidad_pedida IS NULL OR cantidad_pedida >= 0),
  cantidad_surtida numeric(10,3) CHECK (cantidad_surtida IS NULL OR cantidad_surtida >= 0),
  estado text NOT NULL CHECK (estado IN ('Encontrado', 'No encontrado', 'Reemplazado', 'Parcial')),
  reemplazo text NOT NULL DEFAULT '' CHECK (length(reemplazo) <= 300),
  producto_clave text GENERATED ALWAYS AS (public.clave_producto(sku, nombre)) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pedido_id, linea),
  CHECK (btrim(sku) <> '' OR btrim(nombre) <> '')
);
COMMENT ON TABLE public.pedido_articulos IS 'Productos de cada pedido con su estado (Encontrado, No encontrado, Reemplazado, Parcial), cargados con la importación de pedidos.';
CREATE INDEX IF NOT EXISTS idx_pedido_articulos_no_encontrado ON public.pedido_articulos (producto_clave, pedido_id) WHERE estado = 'No encontrado';
ALTER TABLE public.pedido_articulos ENABLE ROW LEVEL SECURITY;
CREATE POLICY pedido_articulos_read ON public.pedido_articulos FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY pedido_articulos_create ON public.pedido_articulos FOR INSERT TO authenticated WITH CHECK (public.es_staff());
CREATE POLICY pedido_articulos_remove ON public.pedido_articulos FOR DELETE TO authenticated USING (public.es_staff());
REVOKE ALL ON public.pedido_articulos FROM anon;
GRANT SELECT, INSERT, DELETE ON public.pedido_articulos TO authenticated;
GRANT ALL ON public.pedido_articulos TO service_role;

CREATE TABLE IF NOT EXISTS public.faltantes_notificados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio text NOT NULL,
  producto_clave text NOT NULL,
  veces integer NOT NULL CHECK (veces >= 1),
  notificado_at timestamptz NOT NULL DEFAULT now(),
  notificado_por uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS idx_faltantes_notificados ON public.faltantes_notificados (comercio, producto_clave, notificado_at DESC);
ALTER TABLE public.faltantes_notificados ENABLE ROW LEVEL SECURITY;
CREATE POLICY faltantes_notificados_read ON public.faltantes_notificados FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY faltantes_notificados_create ON public.faltantes_notificados FOR INSERT TO authenticated WITH CHECK (public.es_staff());
REVOKE ALL ON public.faltantes_notificados FROM anon;
GRANT SELECT, INSERT ON public.faltantes_notificados TO authenticated;
GRANT ALL ON public.faltantes_notificados TO service_role;

-- Productos que cruzan el umbral ahora, con sus pedidos y si toca avisar.
CREATE OR REPLACE VIEW public.productos_no_encontrados_alertas WITH (security_invoker = true) AS
WITH aj AS (SELECT faltante_umbral, faltante_dias FROM public.ajustes_operacion LIMIT 1),
nf AS (
  SELECT btrim(o.comercio) AS comercio, p.producto_clave, p.sku, p.nombre, o.id AS pedido_id, o.codigo_pedido,
    coalesce(o.creado_at, o.created_at) AS fecha
  FROM public.pedido_articulos p
  JOIN public.orders o ON o.id = p.pedido_id
  CROSS JOIN aj
  WHERE p.estado = 'No encontrado' AND NOT o.es_prueba AND NOT public.pedido_cancelado(o.cancelado, o.estado_origen)
    AND coalesce(o.creado_at, o.created_at) >= now() - make_interval(days => aj.faltante_dias)
), grupos AS (
  SELECT nf.comercio, nf.producto_clave,
    (array_agg(nullif(nf.sku, '') ORDER BY nf.fecha DESC) FILTER (WHERE nf.sku <> ''))[1] AS sku,
    (array_agg(nullif(nf.nombre, '') ORDER BY nf.fecha DESC) FILTER (WHERE nf.nombre <> ''))[1] AS nombre,
    count(DISTINCT nf.pedido_id)::integer AS veces,
    array_agg(DISTINCT nf.codigo_pedido) AS pedidos,
    min(nf.fecha) AS primera, max(nf.fecha) AS ultima
  FROM nf GROUP BY nf.comercio, nf.producto_clave
)
SELECT g.comercio, c.id AS comercio_id, g.producto_clave, coalesce(g.sku, '') AS sku, coalesce(g.nombre, g.sku, '') AS nombre,
  g.veces, g.pedidos, g.primera, g.ultima, aj.faltante_umbral AS umbral, aj.faltante_dias AS dias,
  n.ultimo_aviso,
  (n.ultimo_aviso IS NULL OR n.ultimo_aviso < now() - make_interval(days => aj.faltante_dias)) AS pendiente_aviso
FROM grupos g
CROSS JOIN aj
LEFT JOIN public.comercios c ON c.nombre = g.comercio
LEFT JOIN LATERAL (SELECT max(f.notificado_at) AS ultimo_aviso FROM public.faltantes_notificados f
  WHERE f.comercio = g.comercio AND f.producto_clave = g.producto_clave) n ON true
WHERE g.veces >= aj.faltante_umbral;
REVOKE ALL ON public.productos_no_encontrados_alertas FROM anon;
GRANT SELECT ON public.productos_no_encontrados_alertas TO authenticated;
GRANT ALL ON public.productos_no_encontrados_alertas TO service_role;

-- Estado normalizado de un producto del JSON: el texto que traiga o, si no trae, lo que digan las cantidades.
CREATE OR REPLACE FUNCTION public.estado_producto(_estado text, _pedida numeric, _surtida numeric) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN e ~ '(no ?encontrad|no surtid|not ?found|notfound|missing|unavailable|no disponible|sin stock|agotad|out ?of ?stock)' THEN 'No encontrado'
    WHEN e ~ '(reemplaz|sustitu|replac|substitut)' THEN 'Reemplazado'
    WHEN e ~ '(parcial|partial|incomplet)' THEN 'Parcial'
    WHEN e ~ '(encontrad|found|picked|surtid|ok|complet)' THEN 'Encontrado'
    WHEN _pedida > 0 AND coalesce(_surtida, 0) = 0 AND _surtida IS NOT NULL THEN 'No encontrado'
    WHEN _pedida > 0 AND _surtida < _pedida THEN 'Parcial'
    ELSE 'Encontrado' END
  FROM (SELECT public.clave_comercio(replace(coalesce(_estado, ''), '_', ' ')) AS e) x
$$;

-- La importación de pedidos sigue igual y, además, guarda los productos de los pedidos que traen «productos_detalle».
ALTER FUNCTION public.importar_pedidos_json(jsonb) RENAME TO importar_pedidos_json_sin_productos;
-- Pedidos del archivo que traen la lista de productos (si un código se repite, vale el de mayor «orden»).
CREATE OR REPLACE FUNCTION public.productos_en_importacion(_pedidos jsonb)
RETURNS TABLE (pedido_id uuid, productos jsonb) LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT o.id, x.productos_detalle
  FROM (SELECT DISTINCT ON (btrim(a.codigo_pedido)) btrim(a.codigo_pedido) AS codigo, a.productos_detalle
        FROM jsonb_to_recordset(_pedidos) AS a(codigo_pedido text, productos_detalle jsonb, orden int)
        WHERE coalesce(btrim(a.codigo_pedido), '') <> '' AND jsonb_typeof(a.productos_detalle) = 'array'
        ORDER BY btrim(a.codigo_pedido), a.orden DESC NULLS LAST) x
  JOIN public.orders o ON o.codigo_pedido = x.codigo
$$;
REVOKE ALL ON FUNCTION public.productos_en_importacion(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.productos_en_importacion(jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.importar_pedidos_json(_pedidos jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE _r jsonb; _con integer := 0; _lineas integer := 0;
BEGIN
  _r := public.importar_pedidos_json_sin_productos(_pedidos);
  SELECT count(*) INTO _con FROM public.productos_en_importacion(_pedidos);
  IF _con = 0 THEN RETURN _r || jsonb_build_object('pedidos_con_productos', 0, 'productos', 0); END IF;

  -- Los productos de esos pedidos se reemplazan por los del archivo (en dos pasos: primero se borran, luego se insertan).
  DELETE FROM public.pedido_articulos pp USING public.productos_en_importacion(_pedidos) t WHERE pp.pedido_id = t.pedido_id;
  INSERT INTO public.pedido_articulos (pedido_id, linea, sku, nombre, cantidad_pedida, cantidad_surtida, estado, reemplazo)
  SELECT t.pedido_id, l.n::integer,
    left(btrim(coalesce(l.v->>'sku', '')), 100), left(btrim(coalesce(l.v->>'nombre', '')), 300),
    CASE WHEN q.pedida >= 0 THEN q.pedida END, CASE WHEN q.surtida >= 0 THEN q.surtida END,
    public.estado_producto(l.v->>'estado', q.pedida, q.surtida), left(btrim(coalesce(l.v->>'reemplazo', '')), 300)
  FROM public.productos_en_importacion(_pedidos) t
  CROSS JOIN LATERAL jsonb_array_elements(t.productos) WITH ORDINALITY AS l(v, n)
  CROSS JOIN LATERAL (SELECT public.numero_o_nulo(l.v->>'cantidad_pedida') AS pedida, public.numero_o_nulo(l.v->>'cantidad_surtida') AS surtida) q
  WHERE jsonb_typeof(l.v) = 'object' AND l.n <= 500
    AND (btrim(coalesce(l.v->>'sku', '')) <> '' OR btrim(coalesce(l.v->>'nombre', '')) <> '');
  GET DIAGNOSTICS _lineas = ROW_COUNT;
  RETURN _r || jsonb_build_object('pedidos_con_productos', _con, 'productos', _lineas);
END $$;
REVOKE ALL ON FUNCTION public.importar_pedidos_json(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_pedidos_json(jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.importar_pedidos_json_sin_productos(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_pedidos_json_sin_productos(jsonb) TO authenticated, service_role;
