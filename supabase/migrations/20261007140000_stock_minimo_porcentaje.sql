-- Stock mínimo en % del tope, no en unidades fijas.
-- Cada producto define cuánto debe llevar un chopper Fijo y uno Regular (tope) y el % del tope que dispara la alerta.
-- Ejemplo: tope Fijo 30, alerta 20% → un Fijo con 6 o menos queda «Bajo»; un Regular con tope 15, con 3 o menos.

ALTER TABLE public.productos
  ADD COLUMN tope_fijo integer NOT NULL DEFAULT 30 CHECK (tope_fijo >= 0),
  ADD COLUMN tope_regular integer NOT NULL DEFAULT 15 CHECK (tope_regular >= 0),
  ADD COLUMN minimo_pct integer NOT NULL DEFAULT 20 CHECK (minimo_pct BETWEEN 0 AND 100);
COMMENT ON COLUMN public.productos.tope_fijo IS 'Cantidad que debe llevar un chopper Fijo.';
COMMENT ON COLUMN public.productos.tope_regular IS 'Cantidad que debe llevar un chopper Regular.';
COMMENT ON COLUMN public.productos.minimo_pct IS 'Porcentaje del tope en el que el stock pasa a «Bajo».';

-- El mínimo en unidades que había se pasa a % del tope Fijo (p. ej. 12 de 30 = 40%), para no cambiar las alertas de los Fijos.
UPDATE public.productos SET minimo_pct = least(100, round(stock_minimo * 100.0 / tope_fijo))::int WHERE tope_fijo > 0;

-- stock_choppers expone stock_minimo: se recrea sin él y con el tope del chopper.
-- Columnas nuevas: tope, minimo_pct, minimo (unidades = tope × % redondeado hacia arriba), porcentaje (disponible / tope) y para_tope (lo que falta).
DROP VIEW public.stock_choppers;
ALTER TABLE public.productos DROP COLUMN stock_minimo;

CREATE VIEW public.stock_choppers WITH (security_invoker = true) AS
SELECT c.id AS chopper_id, c.codigo AS chopper_codigo, c.nombre AS chopper_nombre, c.flota, c.estado AS chopper_estado, c.tipo AS chopper_tipo,
  p.id AS producto_id, p.codigo AS producto_codigo, p.nombre AS producto_nombre, p.unidad, p.activo AS producto_activo,
  coalesce(m.cargado,0)::integer AS cargado,
  coalesce(m.devuelto,0)::integer AS devuelto,
  coalesce(m.ajustes,0)::integer AS ajustes,
  coalesce(u.consumido,0)::integer AS consumido,
  s.disponible,
  t.tope,
  p.minimo_pct,
  t.minimo,
  CASE WHEN t.tope > 0 THEN round(s.disponible * 100.0 / t.tope)::integer END AS porcentaje,
  greatest(t.tope - s.disponible, 0)::integer AS para_tope,
  CASE WHEN s.disponible < 0 THEN 'Negativo'
       WHEN s.disponible <= t.minimo THEN 'Bajo'
       ELSE 'OK' END AS estado_stock,
  greatest(m.ultimo_movimiento, u.ultimo_pedido) AS ultima_actividad
FROM public.choppers c
CROSS JOIN public.productos p
LEFT JOIN LATERAL (
  SELECT count(*) AS movimientos,
    sum(cantidad) FILTER (WHERE tipo = 'Carga') AS cargado,
    -sum(cantidad) FILTER (WHERE tipo = 'Devolución') AS devuelto,
    sum(cantidad) FILTER (WHERE tipo = 'Ajuste') AS ajustes,
    sum(cantidad) AS neto,
    max(fecha) AS ultimo_movimiento
  FROM public.stock_movimientos
  WHERE chopper_id = c.id AND producto_id = p.id AND NOT anulado
) m ON true
LEFT JOIN LATERAL (
  SELECT sum(pp.cantidad) AS consumido, max(coalesce(o.creado_at, o.created_at)) AS ultimo_pedido
  FROM public.pedido_productos pp JOIN public.orders o ON o.id = pp.order_id
  WHERE o.chopper_id = c.id AND pp.producto_id = p.id AND NOT o.cancelado
) u ON true
CROSS JOIN LATERAL (SELECT (coalesce(m.neto,0) - coalesce(u.consumido,0))::integer AS disponible) s
CROSS JOIN LATERAL (
  SELECT x.tope, ceil(x.tope * p.minimo_pct / 100.0)::integer AS minimo
  FROM (SELECT CASE WHEN c.tipo = 'Regular' THEN p.tope_regular ELSE p.tope_fijo END AS tope) x
) t
WHERE m.movimientos > 0 OR u.consumido > 0;
GRANT SELECT ON public.stock_choppers TO authenticated;
