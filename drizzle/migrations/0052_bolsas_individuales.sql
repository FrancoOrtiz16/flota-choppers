-- Las reglas personales no crean movimientos ni modifican el saldo físico.
CREATE TABLE IF NOT EXISTS public.stock_topes_individuales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id) ON DELETE CASCADE,
  producto_id uuid NOT NULL REFERENCES public.productos(id) ON DELETE CASCADE,
  tope integer NOT NULL CHECK (tope BETWEEN 0 AND 1000000),
  minimo_pct integer NOT NULL CHECK (minimo_pct BETWEEN 0 AND 100),
  UNIQUE (chopper_id, producto_id)
);
ALTER TABLE public.stock_topes_individuales ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_topes_individuales FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_topes_individuales TO authenticated;
GRANT ALL ON public.stock_topes_individuales TO service_role;
DROP POLICY IF EXISTS leer_topes ON public.stock_topes_individuales;
CREATE POLICY leer_topes ON public.stock_topes_individuales FOR SELECT TO authenticated
  USING (public.is_active_staff());
DROP POLICY IF EXISTS editar_topes ON public.stock_topes_individuales;
CREATE POLICY editar_topes ON public.stock_topes_individuales FOR ALL TO authenticated
  USING (public.is_active_staff() AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.is_active_staff() AND public.has_role(auth.uid(),'admin'));
DROP TRIGGER IF EXISTS auditar_topes ON public.stock_topes_individuales;
CREATE TRIGGER auditar_topes AFTER INSERT OR UPDATE OR DELETE ON public.stock_topes_individuales
  FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('stock_topes_individuales');
--> statement-breakpoint
-- Mantener los movimientos y el consumo de pedidos reales de la vista 0028.
CREATE OR REPLACE VIEW public.stock_choppers WITH (security_invoker = true) AS
 SELECT c.id AS chopper_id,
    c.codigo AS chopper_codigo,
    c.nombre AS chopper_nombre,
    c.flota,
        CASE
            WHEN c.flota ~~ '_G'::text THEN 'Guarenas-Guatire'::text
            ELSE 'Caracas'::text
        END AS ciudad,
    c.estado AS chopper_estado,
    c.tipo AS chopper_tipo,
    c.vehiculo,
    u.id AS ubicacion_id,
    p.id AS producto_id,
    p.codigo AS producto_codigo,
    p.nombre AS producto_nombre,
    p.unidad,
    p.activo AS producto_activo,
    p.precio_venta,
    COALESCE(m.saldo_inicial, 0::bigint)::integer AS saldo_inicial,
    COALESCE(m.cargado, 0::bigint)::integer AS cargado,
    COALESCE(m.devuelto, 0::bigint)::integer AS devuelto,
    COALESCE(m.merma, 0::bigint)::integer AS merma,
    COALESCE(m.ajustes, 0::bigint)::integer AS ajustes,
    COALESCE(k.consumido, 0::bigint)::integer AS consumido,
    s.disponible,
    t.tope,
    a.pct AS minimo_pct,
    t.minimo,
        CASE
            WHEN t.tope > 0 THEN round(s.disponible::numeric * 100.0 / t.tope::numeric)::integer
            ELSE NULL::integer
        END AS porcentaje,
    GREATEST(t.tope - s.disponible, 0) AS para_tope,
        CASE
            WHEN c.estado <> 'Activo'::text THEN 'Congelado'::text
            WHEN s.disponible < 0 THEN 'Negativo'::text
            WHEN t.tope > 0 AND s.disponible = 0 THEN 'Agotado'::text
            WHEN (i.id IS NULL OR t.tope > 0) AND s.disponible <= t.minimo THEN 'Bajo'::text
            ELSE 'OK'::text
        END AS estado_stock,
    GREATEST(m.ultimo_movimiento, k.ultimo_pedido) AS ultima_actividad,
    q.ultimo_conteo,
    (now() AT TIME ZONE 'America/Caracas'::text)::date - (COALESCE(q.ultimo_conteo, m.primer_movimiento) AT TIME ZONE 'America/Caracas'::text)::date AS dias_sin_conteo, i.id IS NOT NULL AS personalizado
   FROM choppers c
     JOIN stock_ubicaciones u ON u.chopper_id = c.id
     CROSS JOIN productos p
     LEFT JOIN LATERAL ( SELECT count(*) AS movimientos,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id = u.id THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) FILTER (WHERE inventario_movimientos.tipo = 'Saldo inicial'::text) AS saldo_inicial,
            sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.destino_id = u.id AND (inventario_movimientos.tipo = ANY (ARRAY['Entrega a chopper'::text, 'Entrega desde punto'::text, 'Entrega desde buffer'::text]))) AS cargado,
            sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.origen_id = u.id AND inventario_movimientos.tipo = 'Devolución'::text) AS devuelto,
            sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.origen_id = u.id AND inventario_movimientos.tipo = 'Merma'::text) AS merma,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id = u.id THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) FILTER (WHERE inventario_movimientos.tipo = ANY (ARRAY['Ajuste'::text, 'Ajuste por conteo'::text])) AS ajustes,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id = u.id THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) AS neto,
            max(inventario_movimientos.fecha) AS ultimo_movimiento,
            min(inventario_movimientos.fecha) AS primer_movimiento
           FROM inventario_movimientos
          WHERE (inventario_movimientos.origen_id = u.id OR inventario_movimientos.destino_id = u.id) AND inventario_movimientos.producto_id = p.id) m ON true
     LEFT JOIN LATERAL ( SELECT sum(pp.cantidad) AS consumido,
            max(COALESCE(o.creado_at, o.created_at)) AS ultimo_pedido
           FROM pedido_productos pp
             JOIN pedidos_reales o ON o.id = pp.order_id
          WHERE o.chopper_id = c.id AND pp.producto_id = p.id AND NOT o.cancelado) k ON true
     LEFT JOIN LATERAL ( SELECT max(stock_conteos.fecha) AS ultimo_conteo
           FROM stock_conteos
          WHERE stock_conteos.ubicacion_id = u.id AND stock_conteos.producto_id = p.id) q ON true
     CROSS JOIN LATERAL ( SELECT (COALESCE(m.neto, 0::bigint) - COALESCE(k.consumido, 0::bigint))::integer AS disponible) s
      LEFT JOIN public.stock_topes_individuales i ON i.chopper_id=c.id AND i.producto_id=p.id
      CROSS JOIN LATERAL (SELECT coalesce(i.minimo_pct,
        CASE WHEN c.flota LIKE '_G' THEN p.minimo_pct_gg ELSE p.minimo_pct END) AS pct) a
      CROSS JOIN LATERAL (SELECT coalesce(i.tope,
        CASE WHEN c.tipo='Regular' THEN p.tope_regular ELSE p.tope_fijo END) AS tope) x
      CROSS JOIN LATERAL (SELECT x.tope, ceil(x.tope::numeric*a.pct/100)::integer AS minimo) t
   WHERE m.movimientos > 0 OR k.consumido > 0 OR i.id IS NOT NULL;
