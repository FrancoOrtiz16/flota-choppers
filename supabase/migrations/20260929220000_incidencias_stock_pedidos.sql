-- Incidencias por chopper, stock de productos en mano y consumo automático por pedido.

CREATE OR REPLACE FUNCTION public.es_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte')
$$;
REVOKE EXECUTE ON FUNCTION public.es_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_staff() TO authenticated;

-- ============ Incidencias ============
CREATE TABLE public.incidencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id),
  ocurrido_at timestamptz NOT NULL DEFAULT now(),
  tipo text NOT NULL CHECK (tipo IN ('Accidente','Falla del vehículo','Robo o pérdida','Problema con cliente','Problema en comercio','Salud','Ausencia o retraso','Otro')),
  gravedad text NOT NULL DEFAULT 'Media' CHECK (gravedad IN ('Baja','Media','Alta')),
  descripcion text NOT NULL CHECK (length(trim(descripcion)) >= 5),
  codigo_pedido text,
  estado text NOT NULL DEFAULT 'Abierta' CHECK (estado IN ('Abierta','En seguimiento','Resuelta')),
  resolucion text NOT NULL DEFAULT '',
  resuelta_at timestamptz,
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT incidencia_resolucion CHECK (estado <> 'Resuelta' OR length(trim(resolucion)) > 0)
);
CREATE INDEX idx_incidencias_chopper ON public.incidencias (chopper_id, ocurrido_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.incidencias TO authenticated;
GRANT ALL ON public.incidencias TO service_role;
ALTER TABLE public.incidencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY incidencias_read ON public.incidencias FOR SELECT TO authenticated USING (public.es_staff());
CREATE POLICY incidencias_create ON public.incidencias FOR INSERT TO authenticated WITH CHECK (public.es_staff() AND registrado_por = auth.uid());
CREATE POLICY incidencias_edit ON public.incidencias FOR UPDATE TO authenticated USING (public.es_staff()) WITH CHECK (public.es_staff());
CREATE POLICY incidencias_remove ON public.incidencias FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.guard_incidencias() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  NEW.codigo_pedido := nullif(trim(coalesce(NEW.codigo_pedido,'')),'');
  IF TG_OP = 'UPDATE' AND (NEW.chopper_id IS DISTINCT FROM OLD.chopper_id OR NEW.registrado_por IS DISTINCT FROM OLD.registrado_por) THEN
    RAISE EXCEPTION 'No se puede cambiar el chopper ni el autor de una incidencia';
  END IF;
  IF NEW.estado = 'Resuelta' THEN
    NEW.resuelta_at := coalesce(CASE WHEN TG_OP = 'UPDATE' AND OLD.estado = 'Resuelta' THEN OLD.resuelta_at END, now());
  ELSE
    NEW.resuelta_at := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_incidencias() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER incidencias_guard BEFORE INSERT OR UPDATE ON public.incidencias FOR EACH ROW EXECUTE FUNCTION public.guard_incidencias();
CREATE TRIGGER incidencias_updated BEFORE UPDATE ON public.incidencias FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER incidencias_audit AFTER INSERT OR UPDATE OR DELETE ON public.incidencias FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('incidencias');

-- ============ Catálogo de productos ============
CREATE TABLE public.productos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9-]{1,20}$'),
  nombre text NOT NULL CHECK (length(trim(nombre)) >= 2),
  unidad text NOT NULL DEFAULT 'unidad',
  consumo_por_pedido integer NOT NULL DEFAULT 0 CHECK (consumo_por_pedido >= 0),
  stock_minimo integer NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.productos TO authenticated;
GRANT ALL ON public.productos TO service_role;
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
CREATE POLICY productos_read ON public.productos FOR SELECT TO authenticated USING (public.es_staff());
CREATE POLICY productos_create ON public.productos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY productos_edit ON public.productos FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER productos_updated BEFORE UPDATE ON public.productos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER productos_audit AFTER INSERT OR UPDATE ON public.productos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('productos');

-- ============ Movimientos de stock (cargas, devoluciones y ajustes) ============
-- Libro inmutable: solo se registra o se anula (administración). El saldo se calcula en stock_choppers.
CREATE TABLE public.stock_movimientos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id),
  producto_id uuid NOT NULL REFERENCES public.productos(id),
  tipo text NOT NULL CHECK (tipo IN ('Carga','Devolución','Ajuste')),
  cantidad integer NOT NULL CHECK (cantidad <> 0),
  fecha timestamptz NOT NULL DEFAULT now(),
  nota text NOT NULL DEFAULT '',
  anulado boolean NOT NULL DEFAULT false,
  motivo_anulacion text,
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_mov_signo CHECK ((tipo = 'Carga' AND cantidad > 0) OR (tipo = 'Devolución' AND cantidad < 0) OR tipo = 'Ajuste'),
  CONSTRAINT stock_mov_anulacion CHECK (NOT anulado OR length(trim(coalesce(motivo_anulacion,''))) > 0),
  CONSTRAINT stock_mov_ajuste_nota CHECK (tipo <> 'Ajuste' OR length(trim(nota)) > 0)
);
CREATE INDEX idx_stock_mov_chopper ON public.stock_movimientos (chopper_id, producto_id);
GRANT SELECT, INSERT, UPDATE ON public.stock_movimientos TO authenticated;
GRANT ALL ON public.stock_movimientos TO service_role;
ALTER TABLE public.stock_movimientos ENABLE ROW LEVEL SECURITY;
CREATE POLICY stock_mov_read ON public.stock_movimientos FOR SELECT TO authenticated USING (public.es_staff());
CREATE POLICY stock_mov_create ON public.stock_movimientos FOR INSERT TO authenticated WITH CHECK (public.es_staff() AND registrado_por = auth.uid() AND NOT anulado);
CREATE POLICY stock_mov_void ON public.stock_movimientos FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.guard_stock_movimientos() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- La interfaz envía cantidades positivas en cargas y devoluciones; el signo lo fija la base.
    IF NEW.tipo = 'Carga' THEN NEW.cantidad := abs(NEW.cantidad);
    ELSIF NEW.tipo = 'Devolución' THEN NEW.cantidad := -abs(NEW.cantidad);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.productos WHERE id = NEW.producto_id AND activo) THEN
      RAISE EXCEPTION 'El producto no está activo';
    END IF;
  ELSIF OLD.anulado OR NOT NEW.anulado
     OR NEW.chopper_id IS DISTINCT FROM OLD.chopper_id OR NEW.producto_id IS DISTINCT FROM OLD.producto_id
     OR NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.cantidad IS DISTINCT FROM OLD.cantidad
     OR NEW.fecha IS DISTINCT FROM OLD.fecha OR NEW.nota IS DISTINCT FROM OLD.nota
     OR NEW.registrado_por IS DISTINCT FROM OLD.registrado_por THEN
    RAISE EXCEPTION 'Solo se puede anular un movimiento una vez';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_stock_movimientos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER stock_mov_guard BEFORE INSERT OR UPDATE ON public.stock_movimientos FOR EACH ROW EXECUTE FUNCTION public.guard_stock_movimientos();
CREATE TRIGGER stock_mov_updated BEFORE UPDATE ON public.stock_movimientos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER stock_mov_audit AFTER INSERT OR UPDATE ON public.stock_movimientos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('stock_movimientos');

-- ============ Productos usados por pedido ============
CREATE TABLE public.pedido_productos (
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  producto_id uuid NOT NULL REFERENCES public.productos(id),
  cantidad integer NOT NULL CHECK (cantidad >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, producto_id)
);
CREATE INDEX idx_pedido_productos_producto ON public.pedido_productos (producto_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedido_productos TO authenticated;
GRANT ALL ON public.pedido_productos TO service_role;
ALTER TABLE public.pedido_productos ENABLE ROW LEVEL SECURITY;
CREATE POLICY pedido_productos_read ON public.pedido_productos FOR SELECT TO authenticated USING (public.es_staff());
CREATE POLICY pedido_productos_create ON public.pedido_productos FOR INSERT TO authenticated WITH CHECK (public.es_staff());
CREATE POLICY pedido_productos_edit ON public.pedido_productos FOR UPDATE TO authenticated USING (public.es_staff()) WITH CHECK (public.es_staff());
CREATE POLICY pedido_productos_remove ON public.pedido_productos FOR DELETE TO authenticated USING (public.es_staff());
CREATE TRIGGER pedido_productos_updated BEFORE UPDATE ON public.pedido_productos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Al crear un pedido (manual o importado) se registra el consumo por defecto de cada producto activo.
-- Los pedidos anteriores a la creación del producto no consumen, para no descontar pedidos históricos.
CREATE OR REPLACE FUNCTION public.pedido_consumo_por_defecto() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.pedido_productos (order_id, producto_id, cantidad)
  SELECT NEW.id, p.id, p.consumo_por_pedido
  FROM public.productos p
  WHERE p.activo AND p.consumo_por_pedido > 0 AND coalesce(NEW.creado_at, NEW.created_at) >= p.created_at
  ON CONFLICT (order_id, producto_id) DO NOTHING;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.pedido_consumo_por_defecto() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_consumo_defecto AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.pedido_consumo_por_defecto();
CREATE TRIGGER orders_audit AFTER INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('orders');

-- ============ Vistas de stock ============
-- Disponible = cargas + ajustes − devoluciones − productos usados en pedidos no cancelados del chopper.
-- Si un pedido se cancela o se reasigna a otro chopper, el saldo se corrige solo.
CREATE VIEW public.stock_choppers WITH (security_invoker = true) AS
SELECT c.id AS chopper_id, c.codigo AS chopper_codigo, c.nombre AS chopper_nombre, c.flota, c.estado AS chopper_estado,
  p.id AS producto_id, p.codigo AS producto_codigo, p.nombre AS producto_nombre, p.unidad, p.stock_minimo, p.activo AS producto_activo,
  coalesce(m.cargado,0)::integer AS cargado,
  coalesce(m.devuelto,0)::integer AS devuelto,
  coalesce(m.ajustes,0)::integer AS ajustes,
  coalesce(u.consumido,0)::integer AS consumido,
  (coalesce(m.neto,0) - coalesce(u.consumido,0))::integer AS disponible,
  CASE WHEN coalesce(m.neto,0) - coalesce(u.consumido,0) < 0 THEN 'Negativo'
       WHEN coalesce(m.neto,0) - coalesce(u.consumido,0) <= p.stock_minimo THEN 'Bajo'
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
WHERE m.movimientos > 0 OR u.consumido > 0;
GRANT SELECT ON public.stock_choppers TO authenticated;

-- Historial unificado: movimientos manuales y consumos automáticos por pedido.
CREATE VIEW public.stock_historial WITH (security_invoker = true) AS
SELECT m.id::text AS id, m.id AS movimiento_id, NULL::uuid AS order_id, m.chopper_id, m.producto_id, p.nombre AS producto_nombre,
  m.tipo, m.cantidad, m.fecha, m.nota, NULL::text AS codigo_pedido, m.anulado, m.motivo_anulacion, m.registrado_por
FROM public.stock_movimientos m JOIN public.productos p ON p.id = m.producto_id
UNION ALL
SELECT 'pedido-' || pp.order_id || '-' || pp.producto_id, NULL::uuid, o.id, o.chopper_id, pp.producto_id, p.nombre,
  'Pedido', -pp.cantidad, coalesce(o.creado_at, o.created_at), o.comercio, o.codigo_pedido, o.cancelado,
  CASE WHEN o.cancelado THEN 'Pedido cancelado' END, NULL::uuid
FROM public.pedido_productos pp JOIN public.orders o ON o.id = pp.order_id JOIN public.productos p ON p.id = pp.producto_id
WHERE o.chopper_id IS NOT NULL AND pp.cantidad > 0;
GRANT SELECT ON public.stock_historial TO authenticated;

-- Un chopper con incidencias, stock o pedidos no se borra: se marca como Retirado.
CREATE OR REPLACE FUNCTION public.prevent_chopper_delete() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.debts_resumen WHERE chopper_id = OLD.id AND saldo > 0)
     OR EXISTS (SELECT 1 FROM public.orders WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.incidencias WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.stock_movimientos WHERE chopper_id = OLD.id) THEN
    RAISE EXCEPTION 'No se puede borrar: tiene deudas pendientes, pedidos, incidencias o stock registrado. Márcalo como Retirado.';
  END IF;
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.prevent_chopper_delete() FROM PUBLIC, anon, authenticated;
