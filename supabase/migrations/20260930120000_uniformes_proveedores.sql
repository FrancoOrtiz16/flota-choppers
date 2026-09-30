-- Uniformes (camisas y chaquetas) en sede por talla, y proveedores con su historial de contactos.
-- Todo es de uso exclusivo de administración.

-- ============ Proveedores ============
CREATE TABLE public.proveedores_uniformes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL CHECK (length(trim(nombre)) >= 2),
  contacto_nombre text NOT NULL DEFAULT '',
  telefono text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  direccion text NOT NULL DEFAULT '',
  precio_camisa numeric(10,2) CHECK (precio_camisa >= 0),
  precio_chaqueta numeric(10,2) CHECK (precio_chaqueta >= 0),
  pedido_minimo integer CHECK (pedido_minimo > 0),
  notas text NOT NULL DEFAULT '',
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.proveedores_uniformes TO authenticated;
GRANT ALL ON public.proveedores_uniformes TO service_role;
ALTER TABLE public.proveedores_uniformes ENABLE ROW LEVEL SECURITY;
CREATE POLICY proveedores_unif_read ON public.proveedores_uniformes FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY proveedores_unif_create ON public.proveedores_uniformes FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY proveedores_unif_edit ON public.proveedores_uniformes FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER proveedores_unif_updated BEFORE UPDATE ON public.proveedores_uniformes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER proveedores_unif_audit AFTER INSERT OR UPDATE ON public.proveedores_uniformes FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('proveedores_uniformes');

-- Registro de cada contacto hecho con el proveedor (llamadas, WhatsApp, visitas, cotizaciones…).
CREATE TABLE public.proveedor_contactos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proveedor_id uuid NOT NULL REFERENCES public.proveedores_uniformes(id),
  fecha timestamptz NOT NULL DEFAULT now(),
  medio text NOT NULL CHECK (medio IN ('WhatsApp','Llamada','Correo','Visita','Otro')),
  resumen text NOT NULL CHECK (length(trim(resumen)) >= 3),
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_proveedor_contactos ON public.proveedor_contactos (proveedor_id, fecha DESC);
GRANT SELECT, INSERT, DELETE ON public.proveedor_contactos TO authenticated;
GRANT ALL ON public.proveedor_contactos TO service_role;
ALTER TABLE public.proveedor_contactos ENABLE ROW LEVEL SECURITY;
CREATE POLICY proveedor_contactos_read ON public.proveedor_contactos FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY proveedor_contactos_create ON public.proveedor_contactos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') AND registrado_por = auth.uid());
CREATE POLICY proveedor_contactos_remove ON public.proveedor_contactos FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER proveedor_contactos_audit AFTER INSERT OR DELETE ON public.proveedor_contactos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('proveedor_contactos');

-- ============ Movimientos de uniformes en sede ============
-- Libro inmutable: solo se registra o se anula. El disponible se calcula en uniformes_stock.
CREATE TABLE public.uniforme_movimientos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prenda text NOT NULL CHECK (prenda IN ('Camisa','Chaqueta')),
  talla text NOT NULL CHECK (talla IN ('XS','S','M','L','XL','XXL','Única')),
  tipo text NOT NULL CHECK (tipo IN ('Ingreso','Entrega','Ajuste')),
  cantidad integer NOT NULL CHECK (cantidad <> 0),
  fecha timestamptz NOT NULL DEFAULT now(),
  proveedor_id uuid REFERENCES public.proveedores_uniformes(id),
  costo_unitario numeric(10,2) CHECK (costo_unitario >= 0),
  chopper_id uuid REFERENCES public.choppers(id),
  nota text NOT NULL DEFAULT '',
  anulado boolean NOT NULL DEFAULT false,
  motivo_anulacion text,
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unif_mov_signo CHECK ((tipo = 'Ingreso' AND cantidad > 0) OR (tipo = 'Entrega' AND cantidad < 0) OR tipo = 'Ajuste'),
  CONSTRAINT unif_mov_origen CHECK (tipo = 'Ingreso' OR (proveedor_id IS NULL AND costo_unitario IS NULL)),
  CONSTRAINT unif_mov_destino CHECK (tipo = 'Entrega' OR chopper_id IS NULL),
  CONSTRAINT unif_mov_anulacion CHECK (NOT anulado OR length(trim(coalesce(motivo_anulacion,''))) > 0),
  CONSTRAINT unif_mov_ajuste_nota CHECK (tipo <> 'Ajuste' OR length(trim(nota)) > 0)
);
CREATE INDEX idx_unif_mov_prenda ON public.uniforme_movimientos (prenda, talla);
CREATE INDEX idx_unif_mov_fecha ON public.uniforme_movimientos (fecha DESC);
GRANT SELECT, INSERT, UPDATE ON public.uniforme_movimientos TO authenticated;
GRANT ALL ON public.uniforme_movimientos TO service_role;
ALTER TABLE public.uniforme_movimientos ENABLE ROW LEVEL SECURITY;
CREATE POLICY unif_mov_read ON public.uniforme_movimientos FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY unif_mov_create ON public.uniforme_movimientos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') AND registrado_por = auth.uid() AND NOT anulado);
CREATE POLICY unif_mov_void ON public.uniforme_movimientos FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.guard_uniforme_movimientos() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- La interfaz envía cantidades positivas en ingresos y entregas; el signo lo fija la base.
    IF NEW.tipo = 'Ingreso' THEN NEW.cantidad := abs(NEW.cantidad);
    ELSIF NEW.tipo = 'Entrega' THEN NEW.cantidad := -abs(NEW.cantidad);
    END IF;
  ELSIF OLD.anulado OR NOT NEW.anulado
     OR NEW.prenda IS DISTINCT FROM OLD.prenda OR NEW.talla IS DISTINCT FROM OLD.talla
     OR NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.cantidad IS DISTINCT FROM OLD.cantidad
     OR NEW.fecha IS DISTINCT FROM OLD.fecha OR NEW.nota IS DISTINCT FROM OLD.nota
     OR NEW.proveedor_id IS DISTINCT FROM OLD.proveedor_id OR NEW.costo_unitario IS DISTINCT FROM OLD.costo_unitario
     OR NEW.chopper_id IS DISTINCT FROM OLD.chopper_id OR NEW.registrado_por IS DISTINCT FROM OLD.registrado_por THEN
    RAISE EXCEPTION 'Solo se puede anular un movimiento una vez';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_uniforme_movimientos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER unif_mov_guard BEFORE INSERT OR UPDATE ON public.uniforme_movimientos FOR EACH ROW EXECUTE FUNCTION public.guard_uniforme_movimientos();

-- La sede no puede quedar con existencias negativas: se valida tras cada entrega, ajuste o anulación.
-- El bloqueo por prenda y talla serializa registros simultáneos.
CREATE OR REPLACE FUNCTION public.check_uniforme_disponible() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE _disponible integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('uniforme:' || NEW.prenda || ':' || NEW.talla));
  SELECT coalesce(sum(cantidad),0) INTO _disponible FROM public.uniforme_movimientos
  WHERE prenda = NEW.prenda AND talla = NEW.talla AND NOT anulado;
  IF _disponible < 0 THEN
    RAISE EXCEPTION 'Stock insuficiente de % talla %: quedarían % unidades', NEW.prenda, NEW.talla, _disponible;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.check_uniforme_disponible() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER unif_mov_disponible AFTER INSERT OR UPDATE ON public.uniforme_movimientos FOR EACH ROW EXECUTE FUNCTION public.check_uniforme_disponible();
CREATE TRIGGER unif_mov_updated BEFORE UPDATE ON public.uniforme_movimientos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER unif_mov_audit AFTER INSERT OR UPDATE ON public.uniforme_movimientos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('uniforme_movimientos');

-- ============ Mínimos por prenda y talla ============
-- Por debajo o igual al mínimo, la talla se marca como "Bajo". Sin fila, el mínimo es 5.
CREATE TABLE public.uniforme_minimos (
  prenda text NOT NULL CHECK (prenda IN ('Camisa','Chaqueta')),
  talla text NOT NULL CHECK (talla IN ('XS','S','M','L','XL','XXL','Única')),
  minimo integer NOT NULL DEFAULT 5 CHECK (minimo >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (prenda, talla)
);
GRANT SELECT, INSERT, UPDATE ON public.uniforme_minimos TO authenticated;
GRANT ALL ON public.uniforme_minimos TO service_role;
ALTER TABLE public.uniforme_minimos ENABLE ROW LEVEL SECURITY;
CREATE POLICY unif_minimos_read ON public.uniforme_minimos FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY unif_minimos_create ON public.uniforme_minimos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY unif_minimos_edit ON public.uniforme_minimos FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER unif_minimos_updated BEFORE UPDATE ON public.uniforme_minimos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER unif_minimos_audit AFTER INSERT OR UPDATE ON public.uniforme_minimos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('uniforme_minimos');

-- ============ Vista de existencias ============
-- Una fila por prenda y talla, aunque no tenga movimientos. Disponible = ingresos + ajustes − entregas.
-- Estado: Agotado (0), Bajo (≤ mínimo) u OK.
CREATE VIEW public.uniformes_stock WITH (security_invoker = true) AS
SELECT pr.prenda, t.talla, t.orden,
  coalesce(m.ingresado,0)::integer AS ingresado,
  coalesce(m.entregado,0)::integer AS entregado,
  coalesce(m.ajustes,0)::integer AS ajustes,
  coalesce(m.neto,0)::integer AS disponible,
  coalesce(mi.minimo,5) AS minimo,
  CASE WHEN coalesce(m.neto,0) <= 0 THEN 'Agotado'
       WHEN coalesce(m.neto,0) <= coalesce(mi.minimo,5) THEN 'Bajo'
       ELSE 'OK' END AS estado_stock,
  m.ultimo_movimiento
FROM (VALUES ('Camisa'),('Chaqueta')) AS pr(prenda)
CROSS JOIN (VALUES ('XS',1),('S',2),('M',3),('L',4),('XL',5),('XXL',6),('Única',7)) AS t(talla, orden)
LEFT JOIN LATERAL (
  SELECT sum(cantidad) FILTER (WHERE tipo = 'Ingreso') AS ingresado,
    -sum(cantidad) FILTER (WHERE tipo = 'Entrega') AS entregado,
    sum(cantidad) FILTER (WHERE tipo = 'Ajuste') AS ajustes,
    sum(cantidad) AS neto,
    max(fecha) AS ultimo_movimiento
  FROM public.uniforme_movimientos
  WHERE prenda = pr.prenda AND talla = t.talla AND NOT anulado
) m ON true
LEFT JOIN public.uniforme_minimos mi ON mi.prenda = pr.prenda AND mi.talla = t.talla;
GRANT SELECT ON public.uniformes_stock TO authenticated;
