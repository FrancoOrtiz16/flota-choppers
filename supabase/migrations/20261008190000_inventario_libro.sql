-- Inventario completo, entrega 1 (docs/plan-inventario-stock.md).
-- Cada unidad está en una ubicación: Sede, Punto Guarenas-Guatire, Buffer de Soporte o un chopper.
-- Todo cambio es un movimiento de origen a destino en un libro inmutable (inventario_movimientos) que solo escribe
-- registrar_movimiento_stock(). No hay anulación: un error se corrige con un Ajuste con motivo.
-- El consumo por pedido sigue calculándose con pedido_productos × orders (no se guarda): es lo único que puede dejar
-- a un chopper en negativo.
-- Los movimientos anteriores (stock_movimientos) pasan como «Saldo inicial» de cada chopper; ningún saldo cambia.

-- ============ Ubicaciones ============
CREATE TABLE public.stock_ubicaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('Sede','Punto','Buffer','Chopper')),
  nombre text NOT NULL CHECK (length(trim(nombre)) >= 2),
  chopper_id uuid UNIQUE REFERENCES public.choppers(id) ON DELETE CASCADE,
  responsable_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_ubic_chopper CHECK ((tipo = 'Chopper') = (chopper_id IS NOT NULL))
);
CREATE UNIQUE INDEX stock_ubic_sede_unica ON public.stock_ubicaciones (tipo) WHERE tipo = 'Sede';
GRANT SELECT, INSERT, UPDATE ON public.stock_ubicaciones TO authenticated;
GRANT ALL ON public.stock_ubicaciones TO service_role;
ALTER TABLE public.stock_ubicaciones ENABLE ROW LEVEL SECURITY;
CREATE POLICY stock_ubic_read ON public.stock_ubicaciones FOR SELECT TO authenticated USING (public.es_staff());
-- Choppers se crean solos (trigger); Sede, Punto y Buffers los administra administración.
CREATE POLICY stock_ubic_create ON public.stock_ubicaciones FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') AND tipo <> 'Chopper');
CREATE POLICY stock_ubic_edit ON public.stock_ubicaciones FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') AND tipo <> 'Chopper') WITH CHECK (public.has_role(auth.uid(),'admin') AND tipo <> 'Chopper');
CREATE TRIGGER stock_ubic_updated BEFORE UPDATE ON public.stock_ubicaciones FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER stock_ubic_audit AFTER INSERT OR UPDATE ON public.stock_ubicaciones FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('stock_ubicaciones');

INSERT INTO public.stock_ubicaciones (tipo, nombre) VALUES ('Sede', 'Sede');
INSERT INTO public.stock_ubicaciones (tipo, nombre, activo) VALUES ('Punto', 'Punto Guarenas-Guatire', false);
INSERT INTO public.stock_ubicaciones (tipo, nombre, chopper_id) SELECT 'Chopper', codigo, id FROM public.choppers;

CREATE OR REPLACE FUNCTION public.chopper_crear_ubicacion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.stock_ubicaciones (tipo, nombre, chopper_id) VALUES ('Chopper', NEW.codigo, NEW.id) ON CONFLICT (chopper_id) DO NOTHING;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.chopper_crear_ubicacion() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER choppers_ubicacion_stock AFTER INSERT ON public.choppers FOR EACH ROW EXECUTE FUNCTION public.chopper_crear_ubicacion();

-- ============ Parámetros de inventario por producto ============
-- La alerta del chopper sigue usando minimo_pct (Bajo) y 0 (Agotado).
ALTER TABLE public.productos
  ADD COLUMN sede_minimo integer NOT NULL DEFAULT 90 CHECK (sede_minimo >= 0),
  ADD COLUMN sede_maximo integer NOT NULL DEFAULT 200 CHECK (sede_maximo >= 0),
  ADD COLUMN buffer_soporte integer NOT NULL DEFAULT 30 CHECK (buffer_soporte >= 0),
  ADD COLUMN precio_venta numeric(12,2) NOT NULL DEFAULT 0 CHECK (precio_venta >= 0),
  ADD CONSTRAINT productos_sede_rango CHECK (sede_maximo >= sede_minimo);
COMMENT ON COLUMN public.productos.sede_minimo IS 'Por debajo de esto la sede debe pedir al proveedor.';
COMMENT ON COLUMN public.productos.sede_maximo IS 'Cantidad hasta la que se repone la sede.';
COMMENT ON COLUMN public.productos.buffer_soporte IS 'Cantidad con la que sale cada Buffer de Soporte.';
COMMENT ON COLUMN public.productos.precio_venta IS 'Precio por unidad para cobrar una merma al chopper (USD).';

-- ============ Libro de movimientos ============
CREATE TABLE public.inventario_movimientos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha timestamptz NOT NULL DEFAULT now(),
  tipo text NOT NULL CHECK (tipo IN ('Ingreso de proveedor','Entrega a chopper','Entrega desde punto','Traslado','Salida de buffer',
    'Retorno de buffer','Entrega desde buffer','Devolución','Merma','Ajuste','Ajuste por conteo','Saldo inicial')),
  producto_id uuid NOT NULL REFERENCES public.productos(id),
  cantidad integer NOT NULL CHECK (cantidad > 0),
  origen_id uuid REFERENCES public.stock_ubicaciones(id),
  destino_id uuid REFERENCES public.stock_ubicaciones(id),
  chopper_id uuid REFERENCES public.choppers(id),
  nota text NOT NULL DEFAULT '',
  motivo_merma text CHECK (motivo_merma IN ('Daño accidental','Mal uso','Pérdida','Diferencia de conteo')),
  saldo_origen integer,
  saldo_destino integer,
  deuda_id uuid REFERENCES public.debts(id) ON DELETE SET NULL,
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inv_mov_lados CHECK (origen_id IS NOT NULL OR destino_id IS NOT NULL),
  CONSTRAINT inv_mov_distintos CHECK (origen_id IS DISTINCT FROM destino_id),
  CONSTRAINT inv_mov_merma CHECK ((tipo = 'Merma') = (motivo_merma IS NOT NULL))
);
CREATE INDEX idx_inv_mov_origen ON public.inventario_movimientos (origen_id, producto_id);
CREATE INDEX idx_inv_mov_destino ON public.inventario_movimientos (destino_id, producto_id);
CREATE INDEX idx_inv_mov_chopper ON public.inventario_movimientos (chopper_id);
CREATE INDEX idx_inv_mov_fecha ON public.inventario_movimientos (fecha DESC);
-- Solo lectura para la app: se escribe con registrar_movimiento_stock() (SECURITY DEFINER).
GRANT SELECT ON public.inventario_movimientos TO authenticated;
GRANT ALL ON public.inventario_movimientos TO service_role;
ALTER TABLE public.inventario_movimientos ENABLE ROW LEVEL SECURITY;
CREATE POLICY inv_mov_read ON public.inventario_movimientos FOR SELECT TO authenticated USING (public.es_staff());

-- Inmutable: lo único que puede cambiar es la deuda asociada a una merma.
CREATE OR REPLACE FUNCTION public.guard_inventario_movimientos() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Los movimientos de inventario no se borran; corrige con un Ajuste'; END IF;
  IF (to_jsonb(NEW) - 'deuda_id') IS DISTINCT FROM (to_jsonb(OLD) - 'deuda_id') THEN
    RAISE EXCEPTION 'Los movimientos de inventario no se modifican; corrige con un Ajuste';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_inventario_movimientos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER inv_mov_guard BEFORE UPDATE OR DELETE ON public.inventario_movimientos FOR EACH ROW EXECUTE FUNCTION public.guard_inventario_movimientos();

-- Consumo automático de un chopper (pedidos no cancelados), igual que la vista stock_choppers de siempre.
CREATE OR REPLACE FUNCTION public.consumo_chopper(_chopper uuid, _producto uuid) RETURNS integer
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT coalesce(sum(pp.cantidad),0)::integer
  FROM public.pedido_productos pp JOIN public.orders o ON o.id = pp.order_id
  WHERE o.chopper_id = _chopper AND pp.producto_id = _producto AND NOT o.cancelado
$$;

-- Saldo de una ubicación: entradas − salidas del libro, y para un chopper además el consumo por pedido.
CREATE OR REPLACE FUNCTION public.saldo_stock(_ubicacion uuid, _producto uuid) RETURNS integer
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT (coalesce((SELECT sum(cantidad) FROM public.inventario_movimientos WHERE destino_id = _ubicacion AND producto_id = _producto),0)
        - coalesce((SELECT sum(cantidad) FROM public.inventario_movimientos WHERE origen_id = _ubicacion AND producto_id = _producto),0)
        - coalesce((SELECT public.consumo_chopper(u.chopper_id, _producto) FROM public.stock_ubicaciones u WHERE u.id = _ubicacion AND u.chopper_id IS NOT NULL),0))::integer
$$;
REVOKE EXECUTE ON FUNCTION public.consumo_chopper(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.saldo_stock(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consumo_chopper(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.saldo_stock(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.nombre_ubicacion(_ubicacion uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(c.nombre, u.nombre) FROM public.stock_ubicaciones u LEFT JOIN public.choppers c ON c.id = u.chopper_id WHERE u.id = _ubicacion
$$;
REVOKE EXECUTE ON FUNCTION public.nombre_ubicacion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nombre_ubicacion(uuid) TO authenticated;

-- Única forma de mover stock. Valida el tipo contra el origen y el destino, bloquea ambas ubicaciones y rechaza
-- dejar el origen en negativo. Devuelve el id del movimiento.
CREATE OR REPLACE FUNCTION public.registrar_movimiento_stock(
  _tipo text, _producto_id uuid, _cantidad integer, _origen_id uuid DEFAULT NULL, _destino_id uuid DEFAULT NULL,
  _nota text DEFAULT '', _motivo_merma text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  o public.stock_ubicaciones; d public.stock_ubicaciones;
  so integer; sd integer; ok boolean; nid uuid;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para mover stock'; END IF;
  IF _tipo IN ('Saldo inicial','Ajuste por conteo') THEN RAISE EXCEPTION 'Ese tipo de movimiento lo genera el sistema'; END IF;
  IF _cantidad IS NULL OR _cantidad <= 0 THEN RAISE EXCEPTION 'La cantidad debe ser mayor que cero'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.productos WHERE id = _producto_id AND activo) THEN RAISE EXCEPTION 'El producto no está activo'; END IF;
  IF _origen_id IS NOT NULL THEN
    SELECT * INTO o FROM public.stock_ubicaciones WHERE id = _origen_id;
    IF o.id IS NULL THEN RAISE EXCEPTION 'Ubicación de origen no encontrada'; END IF;
    IF NOT o.activo THEN RAISE EXCEPTION 'La ubicación % está desactivada', o.nombre; END IF;
  END IF;
  IF _destino_id IS NOT NULL THEN
    SELECT * INTO d FROM public.stock_ubicaciones WHERE id = _destino_id;
    IF d.id IS NULL THEN RAISE EXCEPTION 'Ubicación de destino no encontrada'; END IF;
    IF NOT d.activo THEN RAISE EXCEPTION 'La ubicación % está desactivada', d.nombre; END IF;
  END IF;

  ok := CASE _tipo
    WHEN 'Ingreso de proveedor' THEN o.id IS NULL AND d.tipo IN ('Sede','Punto')
    WHEN 'Entrega a chopper' THEN o.tipo = 'Sede' AND d.tipo = 'Chopper'
    WHEN 'Entrega desde punto' THEN o.tipo = 'Punto' AND d.tipo = 'Chopper'
    WHEN 'Traslado' THEN o.tipo IN ('Sede','Punto') AND d.tipo IN ('Sede','Punto')
    WHEN 'Salida de buffer' THEN o.tipo = 'Sede' AND d.tipo = 'Buffer'
    WHEN 'Retorno de buffer' THEN o.tipo = 'Buffer' AND d.tipo = 'Sede'
    WHEN 'Entrega desde buffer' THEN o.tipo = 'Buffer' AND d.tipo = 'Chopper'
    WHEN 'Devolución' THEN o.tipo = 'Chopper' AND d.tipo IN ('Sede','Punto','Buffer')
    WHEN 'Merma' THEN o.id IS NOT NULL AND d.id IS NULL
    WHEN 'Ajuste' THEN (o.id IS NULL) <> (d.id IS NULL)
    ELSE false END;
  IF NOT coalesce(ok, false) THEN RAISE EXCEPTION 'El origen o el destino no corresponden a «%»', _tipo; END IF;
  IF _tipo = 'Merma' AND _motivo_merma IS NULL THEN RAISE EXCEPTION 'Indica el motivo de la merma'; END IF;
  IF _tipo <> 'Merma' THEN _motivo_merma := NULL; END IF;
  IF _tipo = 'Ajuste' AND length(trim(coalesce(_nota,''))) < 5 THEN RAISE EXCEPTION 'Explica el motivo del ajuste en la nota'; END IF;

  -- Bloqueo por ubicación y producto, siempre en el mismo orden para no cruzarse.
  PERFORM pg_advisory_xact_lock(hashtext(x || _producto_id::text))
  FROM unnest(ARRAY[_origen_id::text, _destino_id::text]) x WHERE x IS NOT NULL ORDER BY x;

  IF o.id IS NOT NULL THEN
    so := public.saldo_stock(o.id, _producto_id) - _cantidad;
    IF so < 0 THEN
      RAISE EXCEPTION 'No hay suficiente stock en %: hay %, se intentan mover %', public.nombre_ubicacion(o.id), so + _cantidad, _cantidad;
    END IF;
  END IF;
  IF d.id IS NOT NULL THEN sd := public.saldo_stock(d.id, _producto_id) + _cantidad; END IF;

  INSERT INTO public.inventario_movimientos (tipo, producto_id, cantidad, origen_id, destino_id, chopper_id, nota, motivo_merma, saldo_origen, saldo_destino, registrado_por)
  VALUES (_tipo, _producto_id, _cantidad, o.id, d.id, coalesce(o.chopper_id, d.chopper_id), trim(coalesce(_nota,'')), _motivo_merma, so, sd, auth.uid())
  RETURNING id INTO nid;
  RETURN nid;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_movimiento_stock(text, uuid, integer, uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_movimiento_stock(text, uuid, integer, uuid, uuid, text, text) TO authenticated;

-- ============ Deuda por merma ============
-- Una deuda de merma no lleva estado del bolso; solo el concepto «Bolso» de una moto lo toma por defecto.
CREATE OR REPLACE FUNCTION public.guard_debts() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE v text;
BEGIN
  SELECT vehiculo INTO v FROM public.choppers WHERE id = NEW.chopper_id;
  IF v IS NULL THEN RAISE EXCEPTION 'Chopper no encontrado'; END IF;
  IF v = 'Carro' THEN
    IF NEW.concepto = 'Bolso' THEN RAISE EXCEPTION 'El bolso es solo de motos'; END IF;
    NEW.estado_bolso := NULL;
  ELSIF NEW.estado_bolso IS NULL AND NEW.concepto = 'Bolso' THEN
    NEW.estado_bolso := 'Dar bolso nuevo';
  END IF;
  IF NEW.numero_cuotas IS NOT NULL AND NEW.cuotas_previas > NEW.numero_cuotas THEN RAISE EXCEPTION 'Las cuotas previas superan el plan'; END IF;
  IF TG_OP = 'UPDATE' AND NOT public.has_role(auth.uid(),'admin') AND (NEW.monto_total IS DISTINCT FROM OLD.monto_total OR NEW.numero_cuotas IS DISTINCT FROM OLD.numero_cuotas OR NEW.cuotas_previas IS DISTINCT FROM OLD.cuotas_previas OR NEW.chopper_id IS DISTINCT FROM OLD.chopper_id) THEN
    RAISE EXCEPTION 'Solo administración puede cambiar montos y cuotas';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_debts() FROM PUBLIC, anon, authenticated;

-- Solo administración: convierte una merma de un chopper en deuda «Merma de stock» por cantidad × precio de venta.
CREATE OR REPLACE FUNCTION public.confirmar_deuda_merma(_movimiento_id uuid, _numero_cuotas integer DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.inventario_movimientos; p public.productos; did uuid;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo administración puede cobrar una merma'; END IF;
  SELECT * INTO m FROM public.inventario_movimientos WHERE id = _movimiento_id FOR UPDATE;
  IF m.id IS NULL OR m.tipo <> 'Merma' OR m.chopper_id IS NULL THEN RAISE EXCEPTION 'Solo se cobra una merma de un chopper'; END IF;
  IF m.deuda_id IS NOT NULL THEN RAISE EXCEPTION 'Esta merma ya tiene deuda'; END IF;
  SELECT * INTO p FROM public.productos WHERE id = m.producto_id;
  IF p.precio_venta <= 0 THEN RAISE EXCEPTION 'Define el precio de venta de % en Stock → Productos', p.nombre; END IF;
  INSERT INTO public.debts (codigo, chopper_id, concepto, estado_bolso, fecha_inicio, monto_total, numero_cuotas, notas)
  VALUES ('PENDIENTE', m.chopper_id, 'Merma de stock', NULL, (m.fecha AT TIME ZONE 'America/Caracas')::date,
    round(m.cantidad * p.precio_venta, 2), _numero_cuotas,
    format('%s × %s a $%s (%s)%s', m.cantidad, p.nombre, p.precio_venta, lower(m.motivo_merma), CASE WHEN m.nota <> '' THEN ': ' || m.nota ELSE '' END))
  RETURNING id INTO did;
  UPDATE public.inventario_movimientos SET deuda_id = did WHERE id = m.id;
  RETURN did;
END $$;
REVOKE EXECUTE ON FUNCTION public.confirmar_deuda_merma(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_deuda_merma(uuid, integer) TO authenticated;

-- ============ Movimientos anteriores → «Saldo inicial» ============
INSERT INTO public.inventario_movimientos (fecha, tipo, producto_id, cantidad, origen_id, destino_id, chopper_id, nota, registrado_por)
SELECT now(), 'Saldo inicial', m.producto_id, abs(m.neto),
  CASE WHEN m.neto < 0 THEN u.id END, CASE WHEN m.neto > 0 THEN u.id END, m.chopper_id,
  format('Neto de %s cargas, devoluciones y ajustes anteriores', m.n), NULL
FROM (SELECT chopper_id, producto_id, sum(cantidad) AS neto, count(*) AS n FROM public.stock_movimientos WHERE NOT anulado GROUP BY 1, 2) m
JOIN public.stock_ubicaciones u ON u.chopper_id = m.chopper_id
WHERE m.neto <> 0;

CREATE TRIGGER inv_mov_audit AFTER INSERT OR UPDATE ON public.inventario_movimientos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('inventario_movimientos');

-- La tabla vieja queda solo para consulta.
DROP POLICY IF EXISTS stock_mov_create ON public.stock_movimientos;
DROP POLICY IF EXISTS stock_mov_void ON public.stock_movimientos;
REVOKE INSERT, UPDATE, DELETE ON public.stock_movimientos FROM authenticated;

-- ============ Vistas ============
-- Stock de cada chopper: mismas columnas de antes (cargado, devuelto, ajustes, consumido, disponible, tope…) más
-- saldo inicial, merma, ciudad y un estado que no alerta a choppers Inactivos o Retirados («Congelado»).
DROP VIEW public.stock_choppers;
CREATE VIEW public.stock_choppers WITH (security_invoker = true) AS
SELECT c.id AS chopper_id, c.codigo AS chopper_codigo, c.nombre AS chopper_nombre, c.flota,
  CASE WHEN c.flota LIKE '_G' THEN 'Guarenas-Guatire' ELSE 'Caracas' END AS ciudad,
  c.estado AS chopper_estado, c.tipo AS chopper_tipo, c.vehiculo, u.id AS ubicacion_id,
  p.id AS producto_id, p.codigo AS producto_codigo, p.nombre AS producto_nombre, p.unidad, p.activo AS producto_activo, p.precio_venta,
  coalesce(m.saldo_inicial,0)::integer AS saldo_inicial,
  coalesce(m.cargado,0)::integer AS cargado,
  coalesce(m.devuelto,0)::integer AS devuelto,
  coalesce(m.merma,0)::integer AS merma,
  coalesce(m.ajustes,0)::integer AS ajustes,
  coalesce(k.consumido,0)::integer AS consumido,
  s.disponible,
  t.tope,
  p.minimo_pct,
  t.minimo,
  CASE WHEN t.tope > 0 THEN round(s.disponible * 100.0 / t.tope)::integer END AS porcentaje,
  greatest(t.tope - s.disponible, 0)::integer AS para_tope,
  CASE WHEN c.estado <> 'Activo' THEN 'Congelado'
       WHEN s.disponible < 0 THEN 'Negativo'
       WHEN t.tope > 0 AND s.disponible = 0 THEN 'Agotado'
       WHEN s.disponible <= t.minimo THEN 'Bajo'
       ELSE 'OK' END AS estado_stock,
  greatest(m.ultimo_movimiento, k.ultimo_pedido) AS ultima_actividad
FROM public.choppers c
JOIN public.stock_ubicaciones u ON u.chopper_id = c.id
CROSS JOIN public.productos p
LEFT JOIN LATERAL (
  SELECT count(*) AS movimientos,
    sum(CASE WHEN destino_id = u.id THEN cantidad ELSE -cantidad END) FILTER (WHERE tipo = 'Saldo inicial') AS saldo_inicial,
    sum(cantidad) FILTER (WHERE destino_id = u.id AND tipo IN ('Entrega a chopper','Entrega desde punto','Entrega desde buffer')) AS cargado,
    sum(cantidad) FILTER (WHERE origen_id = u.id AND tipo = 'Devolución') AS devuelto,
    sum(cantidad) FILTER (WHERE origen_id = u.id AND tipo = 'Merma') AS merma,
    sum(CASE WHEN destino_id = u.id THEN cantidad ELSE -cantidad END) FILTER (WHERE tipo IN ('Ajuste','Ajuste por conteo')) AS ajustes,
    sum(CASE WHEN destino_id = u.id THEN cantidad ELSE -cantidad END) AS neto,
    max(fecha) AS ultimo_movimiento
  FROM public.inventario_movimientos
  WHERE (origen_id = u.id OR destino_id = u.id) AND producto_id = p.id
) m ON true
LEFT JOIN LATERAL (
  SELECT sum(pp.cantidad) AS consumido, max(coalesce(o.creado_at, o.created_at)) AS ultimo_pedido
  FROM public.pedido_productos pp JOIN public.orders o ON o.id = pp.order_id
  WHERE o.chopper_id = c.id AND pp.producto_id = p.id AND NOT o.cancelado
) k ON true
CROSS JOIN LATERAL (SELECT (coalesce(m.neto,0) - coalesce(k.consumido,0))::integer AS disponible) s
CROSS JOIN LATERAL (
  SELECT x.tope, ceil(x.tope * p.minimo_pct / 100.0)::integer AS minimo
  FROM (SELECT CASE WHEN c.tipo = 'Regular' THEN p.tope_regular ELSE p.tope_fijo END AS tope) x
) t
WHERE m.movimientos > 0 OR k.consumido > 0;
GRANT SELECT ON public.stock_choppers TO authenticated;

-- Saldo de Sede, Punto y Buffers por producto.
CREATE VIEW public.stock_saldos WITH (security_invoker = true) AS
SELECT u.id AS ubicacion_id, u.tipo AS ubicacion_tipo, u.nombre AS ubicacion_nombre, u.activo AS ubicacion_activa, u.responsable_id,
  p.id AS producto_id, p.codigo AS producto_codigo, p.nombre AS producto_nombre, p.unidad,
  (coalesce(e.entradas,0) - coalesce(sa.salidas,0))::integer AS saldo
FROM public.stock_ubicaciones u
CROSS JOIN public.productos p
LEFT JOIN LATERAL (SELECT sum(cantidad) AS entradas FROM public.inventario_movimientos WHERE destino_id = u.id AND producto_id = p.id) e ON true
LEFT JOIN LATERAL (SELECT sum(cantidad) AS salidas FROM public.inventario_movimientos WHERE origen_id = u.id AND producto_id = p.id) sa ON true
WHERE u.tipo <> 'Chopper';
GRANT SELECT ON public.stock_saldos TO authenticated;

-- Sede por producto: saldo, rango, estado y cobertura (saldo ÷ consumo semanal promedio de las últimas 4 semanas).
CREATE VIEW public.stock_sede WITH (security_invoker = true) AS
SELECT p.id AS producto_id, p.codigo AS producto_codigo, p.nombre AS producto_nombre, p.unidad, p.activo AS producto_activo,
  p.sede_minimo, p.sede_maximo, p.buffer_soporte, p.precio_venta,
  sede.saldo AS saldo_sede,
  coalesce(punto.saldo, 0) AS saldo_punto,
  coalesce(ch.en_choppers, 0)::integer AS en_choppers,
  coalesce(c4.consumo, 0)::integer AS consumo_4_semanas,
  round(coalesce(c4.consumo, 0) / 4.0, 1) AS consumo_semanal,
  CASE WHEN coalesce(c4.consumo, 0) > 0 THEN round(sede.saldo / (c4.consumo / 4.0), 1) END AS cobertura_semanas,
  CASE WHEN sede.saldo < p.sede_minimo THEN 'Bajo mínimo' WHEN sede.saldo > p.sede_maximo THEN 'Sobre máximo' ELSE 'OK' END AS estado_sede,
  CASE WHEN sede.saldo < p.sede_minimo THEN p.sede_maximo - sede.saldo ELSE 0 END AS pedir_proveedor
FROM public.productos p
JOIN public.stock_saldos sede ON sede.producto_id = p.id AND sede.ubicacion_tipo = 'Sede'
LEFT JOIN public.stock_saldos punto ON punto.producto_id = p.id AND punto.ubicacion_tipo = 'Punto' AND punto.ubicacion_activa
LEFT JOIN LATERAL (SELECT sum(greatest(disponible, 0)) AS en_choppers FROM public.stock_choppers sc WHERE sc.producto_id = p.id) ch ON true
LEFT JOIN LATERAL (
  SELECT sum(pp.cantidad) AS consumo
  FROM public.pedido_productos pp JOIN public.orders o ON o.id = pp.order_id
  WHERE pp.producto_id = p.id AND NOT o.cancelado AND public.dia_pedido(o.creado_at, o.created_at) > (now() AT TIME ZONE 'America/Caracas')::date - 28
) c4 ON true;
GRANT SELECT ON public.stock_sede TO authenticated;

-- Historial: movimientos del libro más el consumo por pedido como línea virtual.
-- efecto_chopper: cuánto suma (+) o resta (−) al chopper del movimiento.
DROP VIEW public.stock_historial;
CREATE VIEW public.stock_historial WITH (security_invoker = true) AS
SELECT m.id::text AS id, m.id AS movimiento_id, NULL::uuid AS order_id, m.fecha, m.tipo, m.producto_id, p.nombre AS producto_nombre, p.unidad,
  m.cantidad, m.origen_id, coalesce(co.nombre, uo.nombre) AS origen_nombre, uo.tipo AS origen_tipo,
  m.destino_id, coalesce(cd.nombre, ud.nombre) AS destino_nombre, ud.tipo AS destino_tipo,
  m.chopper_id, CASE WHEN m.chopper_id IS NULL THEN NULL WHEN ud.chopper_id = m.chopper_id THEN m.cantidad ELSE -m.cantidad END AS efecto_chopper,
  m.nota, m.motivo_merma, NULL::text AS codigo_pedido, false AS cancelado, m.saldo_origen, m.saldo_destino,
  m.deuda_id, d.codigo AS deuda_codigo, m.registrado_por, pr.email AS registrado_por_email
FROM public.inventario_movimientos m
JOIN public.productos p ON p.id = m.producto_id
LEFT JOIN public.stock_ubicaciones uo ON uo.id = m.origen_id LEFT JOIN public.choppers co ON co.id = uo.chopper_id
LEFT JOIN public.stock_ubicaciones ud ON ud.id = m.destino_id LEFT JOIN public.choppers cd ON cd.id = ud.chopper_id
LEFT JOIN public.debts d ON d.id = m.deuda_id
LEFT JOIN public.profiles pr ON pr.id = m.registrado_por
UNION ALL
SELECT 'pedido-' || pp.order_id || '-' || pp.producto_id, NULL::uuid, o.id, coalesce(o.creado_at, o.created_at), 'Consumo por pedido', pp.producto_id, p.nombre, p.unidad,
  pp.cantidad, u.id, c.nombre, 'Chopper', NULL::uuid, NULL::text, NULL::text,
  o.chopper_id, -pp.cantidad,
  o.comercio, NULL::text, o.codigo_pedido, o.cancelado, NULL::integer, NULL::integer,
  NULL::uuid, NULL::text, NULL::uuid, NULL::text
FROM public.pedido_productos pp
JOIN public.orders o ON o.id = pp.order_id
JOIN public.productos p ON p.id = pp.producto_id
JOIN public.choppers c ON c.id = o.chopper_id
LEFT JOIN public.stock_ubicaciones u ON u.chopper_id = o.chopper_id
WHERE pp.cantidad > 0;
GRANT SELECT ON public.stock_historial TO authenticated;

-- ============ Flota ============
-- No se retira a un chopper con productos en mano: primero Devolución o Merma (con deuda si corresponde).
CREATE OR REPLACE FUNCTION public.guard_chopper_retiro() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE detalle text;
BEGIN
  IF NEW.estado = 'Retirado' AND OLD.estado IS DISTINCT FROM 'Retirado' THEN
    SELECT string_agg(disponible || ' ' || producto_nombre, ', ') INTO detalle
    FROM public.stock_choppers WHERE chopper_id = NEW.id AND disponible > 0;
    IF detalle IS NOT NULL THEN
      RAISE EXCEPTION 'No se puede retirar: tiene en mano %. Registra la devolución o la merma en su ficha, pestaña Stock.', detalle;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_chopper_retiro() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER choppers_retiro_stock BEFORE UPDATE OF estado ON public.choppers FOR EACH ROW EXECUTE FUNCTION public.guard_chopper_retiro();

CREATE OR REPLACE FUNCTION public.prevent_chopper_delete() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.debts_resumen WHERE chopper_id = OLD.id AND saldo > 0)
     OR EXISTS (SELECT 1 FROM public.orders WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.incidencias WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.stock_movimientos WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.inventario_movimientos WHERE chopper_id = OLD.id) THEN
    RAISE EXCEPTION 'No se puede borrar: tiene deudas pendientes, pedidos, incidencias o stock registrado. Márcalo como Retirado.';
  END IF;
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.prevent_chopper_delete() FROM PUBLIC, anon, authenticated;
