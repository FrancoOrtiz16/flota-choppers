-- Guarenas-Guatire se sigue reponiendo en la sede de Caracas, pero su alerta de stock bajo es otra: como el chopper
-- tiene que ir hasta Caracas, cada producto tiene un % del tope propio para Guarenas-Guatire (minimo_pct_gg).
--   · Choppers de Caracas (CC, MC): alerta con minimo_pct, como hasta ahora.
--   · Choppers de Guarenas-Guatire (CG, MG): alerta con minimo_pct_gg.
-- Arranca igual al de Caracas para que ninguna alerta cambie hasta que Administración lo ajuste en Stock → Productos.
-- stock_choppers conserva sus columnas: minimo_pct y minimo pasan a ser los de la ciudad del chopper.

ALTER TABLE public.productos ADD COLUMN minimo_pct_gg integer NOT NULL DEFAULT 20 CHECK (minimo_pct_gg BETWEEN 0 AND 100);
COMMENT ON COLUMN public.productos.minimo_pct_gg IS 'Porcentaje del tope en el que el stock de un chopper de Guarenas-Guatire pasa a «Bajo».';
UPDATE public.productos SET minimo_pct_gg = minimo_pct;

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
            WHEN s.disponible <= t.minimo THEN 'Bajo'::text
            ELSE 'OK'::text
        END AS estado_stock,
    GREATEST(m.ultimo_movimiento, k.ultimo_pedido) AS ultima_actividad,
    q.ultimo_conteo,
    (now() AT TIME ZONE 'America/Caracas'::text)::date - (COALESCE(q.ultimo_conteo, m.primer_movimiento) AT TIME ZONE 'America/Caracas'::text)::date AS dias_sin_conteo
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
     CROSS JOIN LATERAL ( SELECT
                CASE
                    WHEN c.flota ~~ '_G'::text THEN p.minimo_pct_gg
                    ELSE p.minimo_pct
                END AS pct) a
     CROSS JOIN LATERAL ( SELECT x.tope,
            ceil((x.tope * a.pct)::numeric / 100.0)::integer AS minimo
           FROM ( SELECT
                        CASE
                            WHEN c.tipo = 'Regular'::text THEN p.tope_regular
                            ELSE p.tope_fijo
                        END AS tope) x) t
  WHERE m.movimientos > 0 OR k.consumido > 0;
