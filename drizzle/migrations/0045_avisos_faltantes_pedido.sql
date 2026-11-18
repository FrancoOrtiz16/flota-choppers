-- Avisos de faltantes por pedido a Slack (edge function enviar-aviso-slack).
-- · Estados de producto: «faltante» cuenta como No encontrado; «pendiente» (aún sin resolver) es un estado nuevo.
--   Un pedido con algún producto Pendiente no se avisa todavía.
-- · avisos_faltantes: un aviso por pedido con los faltantes que se avisaron, el mensaje, y si Slack lo aceptó o falló
--   (con el error). Un faltante ya registrado en un aviso de ese pedido no se vuelve a avisar; los que fallaron se
--   reintentan desde Configuración.
-- · ajustes_operacion.avisos_faltantes_slack: interruptor de los avisos.
ALTER TABLE public.ajustes_operacion ADD COLUMN IF NOT EXISTS avisos_faltantes_slack boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.ajustes_operacion.avisos_faltantes_slack IS 'Avisar por Slack los faltantes de cada pedido importado (edge function enviar-aviso-slack).';

ALTER TABLE public.pedido_articulos DROP CONSTRAINT IF EXISTS pedido_articulos_estado_check;
ALTER TABLE public.pedido_articulos ADD CONSTRAINT pedido_articulos_estado_check
  CHECK (estado IN ('Encontrado', 'No encontrado', 'Reemplazado', 'Parcial', 'Pendiente'));

CREATE OR REPLACE FUNCTION public.estado_producto(_estado text, _pedida numeric, _surtida numeric) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN e ~ '(pendient|pending|por surtir|en proceso|sin revisar)' THEN 'Pendiente'
    WHEN e ~ '(faltant|no ?encontrad|no surtid|not ?found|notfound|missing|unavailable|no disponible|sin stock|agotad|out ?of ?stock)' THEN 'No encontrado'
    WHEN e ~ '(reemplaz|sustitu|replac|substitut)' THEN 'Reemplazado'
    WHEN e ~ '(parcial|partial|incomplet)' THEN 'Parcial'
    WHEN e ~ '(encontrad|found|picked|surtid|ok|complet)' THEN 'Encontrado'
    WHEN _pedida > 0 AND coalesce(_surtida, 0) = 0 AND _surtida IS NOT NULL THEN 'No encontrado'
    WHEN _pedida > 0 AND _surtida < _pedida THEN 'Parcial'
    ELSE 'Encontrado' END
  FROM (SELECT public.clave_comercio(replace(coalesce(_estado, ''), '_', ' ')) AS e) x
$$;

CREATE TABLE IF NOT EXISTS public.avisos_faltantes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  codigo_pedido text NOT NULL,
  productos jsonb NOT NULL DEFAULT '[]'::jsonb,
  cantidad integer NOT NULL CHECK (cantidad >= 1),
  mensaje text NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'enviado', 'fallido')),
  error text,
  intentos integer NOT NULL DEFAULT 0,
  creado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  enviado_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.avisos_faltantes IS 'Avisos a Slack de los productos faltantes de cada pedido: qué se avisó y si Slack lo aceptó.';
CREATE INDEX IF NOT EXISTS idx_avisos_faltantes_pedido ON public.avisos_faltantes (pedido_id);
CREATE INDEX IF NOT EXISTS idx_avisos_faltantes_fecha ON public.avisos_faltantes (created_at DESC);
ALTER TABLE public.avisos_faltantes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS avisos_faltantes_read ON public.avisos_faltantes;
CREATE POLICY avisos_faltantes_read ON public.avisos_faltantes FOR SELECT TO authenticated USING (public.is_active_staff());
DROP POLICY IF EXISTS avisos_faltantes_create ON public.avisos_faltantes;
CREATE POLICY avisos_faltantes_create ON public.avisos_faltantes FOR INSERT TO authenticated WITH CHECK (public.es_staff());
DROP POLICY IF EXISTS avisos_faltantes_edit ON public.avisos_faltantes;
CREATE POLICY avisos_faltantes_edit ON public.avisos_faltantes FOR UPDATE TO authenticated USING (public.es_staff()) WITH CHECK (public.es_staff());
REVOKE ALL ON public.avisos_faltantes FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.avisos_faltantes TO authenticated;
GRANT ALL ON public.avisos_faltantes TO service_role;
DROP TRIGGER IF EXISTS avisos_faltantes_updated ON public.avisos_faltantes;
CREATE TRIGGER avisos_faltantes_updated BEFORE UPDATE ON public.avisos_faltantes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Pedidos (por código) con faltantes que todavía no están en ningún aviso de ese pedido. Sin cancelados, sin pedidos de
-- prueba y sin pedidos con algún producto Pendiente. Trae lo que lleva el mensaje.
CREATE OR REPLACE FUNCTION public.faltantes_por_avisar(_codigos text[])
RETURNS TABLE (pedido_id uuid, codigo_pedido text, comercio text, chopper_nombre text, creado_at timestamptz,
  productos_surtidos integer, productos_pedidos integer, faltantes jsonb, reemplazos jsonb)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT o.id, o.codigo_pedido, o.comercio, c.nombre, coalesce(o.creado_at, o.created_at),
    o.cantidad_productos_surtidos, o.cantidad_productos_pedidos, f.faltantes, r.reemplazos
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
  WHERE o.codigo_pedido = ANY(_codigos)
    AND NOT o.es_prueba AND NOT public.pedido_cancelado(o.cancelado, o.estado_origen)
    AND f.faltantes IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.pedido_articulos a WHERE a.pedido_id = o.id AND a.estado = 'Pendiente')
$$;
REVOKE ALL ON FUNCTION public.faltantes_por_avisar(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.faltantes_por_avisar(text[]) TO authenticated, service_role;
