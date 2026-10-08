-- Inventario completo, entrega 2 (docs/plan-inventario-stock.md): conteos, buffers de Soporte y conciliación.
-- Un conteo pone el saldo del sistema igual a lo contado en la mano: si falta, registra una Merma con su motivo
-- (perdió, regaló, se dañaron…), que administración puede cobrar como deuda; si sobra, un «Ajuste por conteo».
-- En un buffer de Soporte el conteo se llama arqueo: la diferencia queda a nombre del responsable y en revisión para
-- administración; nunca es deuda (las deudas son de choppers).

-- ============ Merma «Regalada» ============
ALTER TABLE public.inventario_movimientos DROP CONSTRAINT IF EXISTS inventario_movimientos_motivo_merma_check;
ALTER TABLE public.inventario_movimientos ADD CONSTRAINT inventario_movimientos_motivo_merma_check
  CHECK (motivo_merma IN ('Daño accidental','Mal uso','Pérdida','Regalada','Diferencia de conteo'));

-- ============ Conteos y arqueos ============
CREATE TABLE public.stock_conteos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha timestamptz NOT NULL DEFAULT now(),
  tipo text NOT NULL CHECK (tipo IN ('Conteo','Arqueo')),
  ubicacion_id uuid NOT NULL REFERENCES public.stock_ubicaciones(id),
  chopper_id uuid REFERENCES public.choppers(id),
  producto_id uuid NOT NULL REFERENCES public.productos(id),
  contado integer NOT NULL CHECK (contado >= 0),
  saldo_sistema integer NOT NULL,
  diferencia integer NOT NULL,
  motivo text,
  nota text NOT NULL DEFAULT '',
  foto_path text,
  estado text NOT NULL CHECK (estado IN ('Cuadra','Ajustado','Diferencia en revisión','Revisada')),
  movimiento_id uuid REFERENCES public.inventario_movimientos(id),
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  revisado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revisado_at timestamptz,
  nota_revision text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_stock_conteos_ubicacion ON public.stock_conteos (ubicacion_id, producto_id, fecha DESC);
CREATE INDEX idx_stock_conteos_chopper ON public.stock_conteos (chopper_id);
GRANT SELECT ON public.stock_conteos TO authenticated;
GRANT ALL ON public.stock_conteos TO service_role;
ALTER TABLE public.stock_conteos ENABLE ROW LEVEL SECURITY;
CREATE POLICY stock_conteos_read ON public.stock_conteos FOR SELECT TO authenticated USING (public.es_staff());
CREATE TRIGGER stock_conteos_audit AFTER INSERT OR UPDATE ON public.stock_conteos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('stock_conteos');

-- Fotos de los conteos (privado).
INSERT INTO storage.buckets (id, name, public) VALUES ('conteos-stock', 'conteos-stock', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY conteos_stock_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'conteos-stock' AND public.es_staff());
CREATE POLICY conteos_stock_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'conteos-stock' AND public.es_staff());

-- Registra un conteo (o arqueo, si es un buffer) y deja el saldo del sistema igual a lo contado.
CREATE OR REPLACE FUNCTION public.registrar_conteo_stock(
  _ubicacion_id uuid, _producto_id uuid, _contado integer, _motivo text DEFAULT NULL, _nota text DEFAULT '', _foto_path text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  u public.stock_ubicaciones; sistema integer; dif integer; mid uuid; cid uuid; texto text; est text;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para contar stock'; END IF;
  IF _contado IS NULL OR _contado < 0 THEN RAISE EXCEPTION 'La cantidad contada no puede ser negativa'; END IF;
  SELECT * INTO u FROM public.stock_ubicaciones WHERE id = _ubicacion_id;
  IF u.id IS NULL THEN RAISE EXCEPTION 'Ubicación no encontrada'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.productos WHERE id = _producto_id) THEN RAISE EXCEPTION 'Producto no encontrado'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext(_ubicacion_id::text || _producto_id::text));
  sistema := public.saldo_stock(_ubicacion_id, _producto_id);
  dif := _contado - sistema;
  IF dif < 0 THEN
    _motivo := coalesce(_motivo, CASE WHEN u.tipo = 'Buffer' THEN 'Diferencia de conteo' END);
    IF _motivo IS NULL THEN RAISE EXCEPTION 'Indica por qué faltan productos'; END IF;
    IF _motivo NOT IN ('Daño accidental','Mal uso','Pérdida','Regalada','Diferencia de conteo') THEN RAISE EXCEPTION 'Motivo no válido'; END IF;
  ELSE
    _motivo := NULL;
  END IF;

  texto := format('%s: el sistema tenía %s, se contaron %s', CASE WHEN u.tipo = 'Buffer' THEN 'Arqueo' ELSE 'Conteo' END, sistema, _contado)
           || CASE WHEN trim(coalesce(_nota,'')) <> '' THEN ' — ' || trim(_nota) ELSE '' END;
  IF dif < 0 THEN
    INSERT INTO public.inventario_movimientos (tipo, producto_id, cantidad, origen_id, chopper_id, nota, motivo_merma, saldo_origen, registrado_por)
    VALUES ('Merma', _producto_id, -dif, u.id, u.chopper_id, texto, _motivo, _contado, auth.uid()) RETURNING id INTO mid;
  ELSIF dif > 0 THEN
    INSERT INTO public.inventario_movimientos (tipo, producto_id, cantidad, destino_id, chopper_id, nota, saldo_destino, registrado_por)
    VALUES ('Ajuste por conteo', _producto_id, dif, u.id, u.chopper_id, texto, _contado, auth.uid()) RETURNING id INTO mid;
  END IF;

  est := CASE WHEN dif = 0 THEN 'Cuadra' WHEN u.tipo = 'Buffer' THEN 'Diferencia en revisión' ELSE 'Ajustado' END;
  INSERT INTO public.stock_conteos (tipo, ubicacion_id, chopper_id, producto_id, contado, saldo_sistema, diferencia, motivo, nota, foto_path, estado, movimiento_id, registrado_por)
  VALUES (CASE WHEN u.tipo = 'Buffer' THEN 'Arqueo' ELSE 'Conteo' END, u.id, u.chopper_id, _producto_id, _contado, sistema, dif, _motivo,
    trim(coalesce(_nota,'')), nullif(trim(coalesce(_foto_path,'')), ''), est, mid, auth.uid())
  RETURNING id INTO cid;
  RETURN cid;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_conteo_stock(uuid, uuid, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_conteo_stock(uuid, uuid, integer, text, text, text) TO authenticated;

-- Solo administración: da por revisada la diferencia de un arqueo.
CREATE OR REPLACE FUNCTION public.revisar_conteo_stock(_conteo_id uuid, _nota text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo administración revisa las diferencias'; END IF;
  IF length(trim(coalesce(_nota,''))) < 3 THEN RAISE EXCEPTION 'Escribe qué se concluyó de la diferencia'; END IF;
  UPDATE public.stock_conteos SET estado = 'Revisada', revisado_por = auth.uid(), revisado_at = now(), nota_revision = trim(_nota)
  WHERE id = _conteo_id AND estado = 'Diferencia en revisión';
  IF NOT FOUND THEN RAISE EXCEPTION 'Ese conteo no tiene una diferencia pendiente'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.revisar_conteo_stock(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revisar_conteo_stock(uuid, text) TO authenticated;

-- ============ Vistas ============
-- stock_choppers: mismas columnas más el último conteo y los días sin contar (desde el último conteo o, si nunca se
-- contó, desde su primer movimiento).
CREATE OR REPLACE VIEW public.stock_choppers WITH (security_invoker = true) AS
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
  greatest(m.ultimo_movimiento, k.ultimo_pedido) AS ultima_actividad,
  q.ultimo_conteo,
  (((now() AT TIME ZONE 'America/Caracas')::date - (coalesce(q.ultimo_conteo, m.primer_movimiento) AT TIME ZONE 'America/Caracas')::date))::integer AS dias_sin_conteo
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
    max(fecha) AS ultimo_movimiento,
    min(fecha) AS primer_movimiento
  FROM public.inventario_movimientos
  WHERE (origen_id = u.id OR destino_id = u.id) AND producto_id = p.id
) m ON true
LEFT JOIN LATERAL (
  SELECT sum(pp.cantidad) AS consumido, max(coalesce(o.creado_at, o.created_at)) AS ultimo_pedido
  FROM public.pedido_productos pp JOIN public.orders o ON o.id = pp.order_id
  WHERE o.chopper_id = c.id AND pp.producto_id = p.id AND NOT o.cancelado
) k ON true
LEFT JOIN LATERAL (SELECT max(fecha) AS ultimo_conteo FROM public.stock_conteos WHERE ubicacion_id = u.id AND producto_id = p.id) q ON true
CROSS JOIN LATERAL (SELECT (coalesce(m.neto,0) - coalesce(k.consumido,0))::integer AS disponible) s
CROSS JOIN LATERAL (
  SELECT x.tope, ceil(x.tope * p.minimo_pct / 100.0)::integer AS minimo
  FROM (SELECT CASE WHEN c.tipo = 'Regular' THEN p.tope_regular ELSE p.tope_fijo END AS tope) x
) t
WHERE m.movimientos > 0 OR k.consumido > 0;

-- Buffers de Soporte por producto: saldo, última salida desde la sede, lo entregado a choppers desde esa salida,
-- último arqueo, horas sin arqueo (desde el último arqueo o, si no hay, desde la última salida) y diferencias en revisión.
CREATE VIEW public.stock_buffers WITH (security_invoker = true) AS
SELECT u.id AS ubicacion_id, u.nombre, u.activo, u.responsable_id, pr.nombre AS responsable_nombre, pr.email AS responsable_email,
  p.id AS producto_id, p.codigo AS producto_codigo, p.nombre AS producto_nombre, p.unidad, p.buffer_soporte,
  public.saldo_stock(u.id, p.id) AS saldo,
  sal.fecha AS ultima_salida, sal.cantidad AS cantidad_salida,
  coalesce(ent.entregado, 0)::integer AS entregado_desde_salida,
  arq.fecha AS ultimo_arqueo,
  floor(extract(epoch FROM now() - coalesce(arq.fecha, sal.fecha)) / 3600)::integer AS horas_sin_arqueo,
  coalesce(rev.en_revision, 0)::integer AS en_revision
FROM public.stock_ubicaciones u
CROSS JOIN public.productos p
LEFT JOIN public.profiles pr ON pr.id = u.responsable_id
LEFT JOIN LATERAL (
  SELECT fecha, cantidad FROM public.inventario_movimientos
  WHERE destino_id = u.id AND producto_id = p.id AND tipo = 'Salida de buffer' ORDER BY fecha DESC LIMIT 1
) sal ON true
LEFT JOIN LATERAL (
  SELECT sum(cantidad) AS entregado FROM public.inventario_movimientos
  WHERE origen_id = u.id AND producto_id = p.id AND tipo = 'Entrega desde buffer' AND fecha >= coalesce(sal.fecha, '-infinity')
) ent ON true
LEFT JOIN LATERAL (SELECT max(fecha) AS fecha FROM public.stock_conteos WHERE ubicacion_id = u.id AND producto_id = p.id) arq ON true
LEFT JOIN LATERAL (SELECT count(*) AS en_revision FROM public.stock_conteos WHERE ubicacion_id = u.id AND producto_id = p.id AND estado = 'Diferencia en revisión') rev ON true
WHERE u.tipo = 'Buffer' AND p.activo;
GRANT SELECT ON public.stock_buffers TO authenticated;

-- Conciliación por producto: lo que entró menos lo que salió del inventario debe ser lo que hay en las ubicaciones.
-- Esperado = ingresos + saldo inicial + ajustes − mermas − consumo por pedido. En ubicaciones = sede + punto + buffers + choppers.
CREATE VIEW public.stock_conciliacion WITH (security_invoker = true) AS
SELECT p.id AS producto_id, p.codigo AS producto_codigo, p.nombre AS producto_nombre, p.unidad,
  coalesce(l.ingresado, 0)::integer AS ingresado,
  coalesce(l.saldo_inicial, 0)::integer AS saldo_inicial,
  coalesce(l.ajustes, 0)::integer AS ajustes,
  coalesce(l.mermas, 0)::integer AS mermas,
  coalesce(k.consumo, 0)::integer AS consumo,
  (coalesce(l.ingresado,0) + coalesce(l.saldo_inicial,0) + coalesce(l.ajustes,0) - coalesce(l.mermas,0) - coalesce(k.consumo,0))::integer AS esperado,
  coalesce(sd.sede, 0)::integer AS sede,
  coalesce(sd.punto, 0)::integer AS punto,
  coalesce(sd.buffers, 0)::integer AS buffers,
  coalesce(ch.choppers, 0)::integer AS choppers,
  (coalesce(sd.sede,0) + coalesce(sd.punto,0) + coalesce(sd.buffers,0) + coalesce(ch.choppers,0))::integer AS en_ubicaciones,
  (coalesce(sd.sede,0) + coalesce(sd.punto,0) + coalesce(sd.buffers,0) + coalesce(ch.choppers,0)
    - (coalesce(l.ingresado,0) + coalesce(l.saldo_inicial,0) + coalesce(l.ajustes,0) - coalesce(l.mermas,0) - coalesce(k.consumo,0)))::integer AS diferencia
FROM public.productos p
LEFT JOIN LATERAL (
  SELECT sum(cantidad) FILTER (WHERE tipo = 'Ingreso de proveedor') AS ingresado,
    sum(CASE WHEN destino_id IS NOT NULL THEN cantidad ELSE -cantidad END) FILTER (WHERE tipo = 'Saldo inicial') AS saldo_inicial,
    sum(CASE WHEN destino_id IS NOT NULL THEN cantidad ELSE -cantidad END) FILTER (WHERE tipo IN ('Ajuste','Ajuste por conteo')) AS ajustes,
    sum(cantidad) FILTER (WHERE tipo = 'Merma') AS mermas
  FROM public.inventario_movimientos WHERE producto_id = p.id
) l ON true
LEFT JOIN LATERAL (
  SELECT sum(pp.cantidad) AS consumo
  FROM public.pedido_productos pp JOIN public.orders o ON o.id = pp.order_id
  WHERE pp.producto_id = p.id AND NOT o.cancelado AND o.chopper_id IS NOT NULL
) k ON true
LEFT JOIN LATERAL (
  SELECT sum(saldo) FILTER (WHERE ubicacion_tipo = 'Sede') AS sede, sum(saldo) FILTER (WHERE ubicacion_tipo = 'Punto') AS punto,
    sum(saldo) FILTER (WHERE ubicacion_tipo = 'Buffer') AS buffers
  FROM public.stock_saldos WHERE producto_id = p.id
) sd ON true
LEFT JOIN LATERAL (SELECT sum(disponible) AS choppers FROM public.stock_choppers WHERE producto_id = p.id) ch ON true;
GRANT SELECT ON public.stock_conciliacion TO authenticated;

