-- Consumo automático de productos (bolsas) al cargar los tiempos.
-- Antes solo consumían los pedidos nuevos con creado_at posterior a la creación del producto: como los tiempos se cargan
-- después del día del pedido, un producto creado hoy no descontaba los pedidos de ayer que se importaban hoy.
-- Ahora cada producto define desde qué día (hora de Caracas) descuenta, y consume todo pedido desde esa fecha:
-- al importarlo, al cambiarle la fecha y al crear o editar el producto (se completan los pedidos ya cargados).
-- Solo se agregan consumos que faltan: una cantidad corregida a mano en el pedido no se pisa.

ALTER TABLE public.productos ADD COLUMN descontar_desde date;
UPDATE public.productos SET descontar_desde = (created_at AT TIME ZONE 'America/Caracas')::date;
ALTER TABLE public.productos
  ALTER COLUMN descontar_desde SET DEFAULT (now() AT TIME ZONE 'America/Caracas')::date,
  ALTER COLUMN descontar_desde SET NOT NULL;
COMMENT ON COLUMN public.productos.descontar_desde IS 'Los pedidos de este día en adelante (hora de Caracas) descuentan consumo_por_pedido.';

-- Día del pedido en Caracas: si no trae hora de creación se usa la de registro.
CREATE OR REPLACE FUNCTION public.dia_pedido(_creado_at timestamptz, _created_at timestamptz) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT (coalesce(_creado_at, _created_at) AT TIME ZONE 'America/Caracas')::date
$$;

-- Al crear un pedido o cambiar su hora de creación se registra el consumo por defecto de cada producto activo que le aplique.
CREATE OR REPLACE FUNCTION public.pedido_consumo_por_defecto() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.pedido_productos (order_id, producto_id, cantidad)
  SELECT NEW.id, p.id, p.consumo_por_pedido
  FROM public.productos p
  WHERE p.activo AND p.consumo_por_pedido > 0 AND public.dia_pedido(NEW.creado_at, NEW.created_at) >= p.descontar_desde
  ON CONFLICT (order_id, producto_id) DO NOTHING;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.pedido_consumo_por_defecto() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_consumo_defecto ON public.orders;
CREATE TRIGGER orders_consumo_defecto AFTER INSERT OR UPDATE OF creado_at ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.pedido_consumo_por_defecto();

-- Al crear el producto, activarlo, ponerle consumo o adelantar la fecha, se descuentan los pedidos ya cargados desde esa fecha.
CREATE OR REPLACE FUNCTION public.producto_consumo_pedidos_cargados() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.activo AND NEW.consumo_por_pedido > 0 THEN
    INSERT INTO public.pedido_productos (order_id, producto_id, cantidad)
    SELECT o.id, NEW.id, NEW.consumo_por_pedido
    FROM public.orders o
    WHERE public.dia_pedido(o.creado_at, o.created_at) >= NEW.descontar_desde
    ON CONFLICT (order_id, producto_id) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.producto_consumo_pedidos_cargados() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER productos_consumo_cargados AFTER INSERT OR UPDATE OF activo, consumo_por_pedido, descontar_desde ON public.productos
  FOR EACH ROW EXECUTE FUNCTION public.producto_consumo_pedidos_cargados();

-- Pedidos ya cargados desde la creación de cada producto que quedaron sin consumo (p. ej. creados antes que el producto).
INSERT INTO public.pedido_productos (order_id, producto_id, cantidad)
SELECT o.id, p.id, p.consumo_por_pedido
FROM public.productos p JOIN public.orders o ON public.dia_pedido(o.creado_at, o.created_at) >= p.descontar_desde
WHERE p.activo AND p.consumo_por_pedido > 0
ON CONFLICT (order_id, producto_id) DO NOTHING;
