-- 1. Calendario de cuotas de las deudas.
-- Al crear o reprogramar una deuda se elige la fecha de la 1.ª cuota y la frecuencia (semanal, quincenal o mensual);
-- la base genera una fila por cuota en debt_cuotas (monto total ÷ cuotas; la última absorbe el redondeo). Después cada
-- fecha se puede mover a mano. Cambiar el monto, el número de cuotas, la 1.ª fecha o la frecuencia rehace el calendario.
-- Qué cuota está pagada sigue la regla de debts_resumen: cuotas_pagadas = cuotas previas + abonos válidos.
ALTER TABLE public.debts
ADD COLUMN IF NOT EXISTS frecuencia_cuotas text,
ADD COLUMN IF NOT EXISTS fecha_primera_cuota date;
ALTER TABLE public.debts
ADD CONSTRAINT debts_frecuencia_cuotas_check CHECK (frecuencia_cuotas IS NULL OR frecuencia_cuotas IN ('semanal', 'quincenal', 'mensual'));
COMMENT ON COLUMN public.debts.frecuencia_cuotas IS 'Cada cuánto se cobra una cuota: semanal, quincenal o mensual. Con fecha_primera_cuota genera debt_cuotas.';
COMMENT ON COLUMN public.debts.fecha_primera_cuota IS 'Fecha de cobro de la primera cuota del plan.';

CREATE TABLE IF NOT EXISTS public.debt_cuotas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id uuid NOT NULL REFERENCES public.debts(id) ON DELETE CASCADE,
  numero integer NOT NULL CHECK (numero BETWEEN 1 AND 200),
  fecha date NOT NULL,
  monto numeric(12,2) NOT NULL CHECK (monto >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (debt_id, numero)
);
COMMENT ON TABLE public.debt_cuotas IS 'Fecha de cobro y monto de cada cuota de una deuda. La genera generar_cuotas_deuda; la fecha se puede mover a mano.';
CREATE INDEX IF NOT EXISTS idx_debt_cuotas_fecha ON public.debt_cuotas (fecha);
ALTER TABLE public.debt_cuotas ENABLE ROW LEVEL SECURITY;
CREATE POLICY debt_cuotas_read ON public.debt_cuotas FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY debt_cuotas_create ON public.debt_cuotas FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'soporte'));
CREATE POLICY debt_cuotas_edit ON public.debt_cuotas FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'soporte')) WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'soporte'));
CREATE POLICY debt_cuotas_remove ON public.debt_cuotas FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'soporte'));
REVOKE ALL ON public.debt_cuotas FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.debt_cuotas TO authenticated;
GRANT ALL ON public.debt_cuotas TO service_role;

-- A mano solo se mueve la fecha: el número, la deuda y el monto los fija la base.
CREATE OR REPLACE FUNCTION public.guard_debt_cuotas() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_setting('choppi.generando_cuotas', true) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'Las cuotas se generan desde el plan de la deuda'; END IF;
  IF NEW.debt_id IS DISTINCT FROM OLD.debt_id OR NEW.numero IS DISTINCT FROM OLD.numero OR NEW.monto IS DISTINCT FROM OLD.monto THEN
    RAISE EXCEPTION 'Solo se puede cambiar la fecha de una cuota';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_debt_cuotas() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER debt_cuotas_guard BEFORE INSERT OR UPDATE ON public.debt_cuotas FOR EACH ROW EXECUTE FUNCTION public.guard_debt_cuotas();
CREATE TRIGGER debt_cuotas_updated BEFORE UPDATE ON public.debt_cuotas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER debt_cuotas_audit AFTER INSERT OR UPDATE OR DELETE ON public.debt_cuotas FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('debt_cuotas');

-- Rehace el calendario de una deuda con su plan. Sin cuotas, 1.ª fecha o frecuencia, la deuda queda sin calendario.
CREATE OR REPLACE FUNCTION public.generar_cuotas_deuda(_debt_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE d public.debts; _base numeric(12,2); _paso interval;
BEGIN
  SELECT * INTO d FROM public.debts WHERE id = _debt_id;
  IF d.id IS NULL THEN RAISE EXCEPTION 'Deuda no encontrada'; END IF;
  PERFORM set_config('choppi.generando_cuotas', 'on', true);
  DELETE FROM public.debt_cuotas WHERE debt_id = _debt_id;
  IF d.numero_cuotas IS NULL OR d.numero_cuotas < 1 OR d.fecha_primera_cuota IS NULL OR d.frecuencia_cuotas IS NULL THEN
    PERFORM set_config('choppi.generando_cuotas', 'off', true);
    RETURN 0;
  END IF;
  _base := round(d.monto_total / d.numero_cuotas, 2);
  _paso := CASE d.frecuencia_cuotas WHEN 'semanal' THEN interval '7 days' WHEN 'quincenal' THEN interval '14 days' ELSE interval '1 month' END;
  INSERT INTO public.debt_cuotas (debt_id, numero, fecha, monto)
  SELECT d.id, i, (d.fecha_primera_cuota + _paso * (i - 1))::date,
    CASE WHEN i = d.numero_cuotas THEN d.monto_total - _base * (d.numero_cuotas - 1) ELSE _base END
  FROM generate_series(1, least(d.numero_cuotas, 200)) AS i;
  PERFORM set_config('choppi.generando_cuotas', 'off', true);
  RETURN least(d.numero_cuotas, 200);
END $$;
REVOKE ALL ON FUNCTION public.generar_cuotas_deuda(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generar_cuotas_deuda(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.debts_calendario() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM public.generar_cuotas_deuda(NEW.id);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.debts_calendario() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER debts_calendario_insert AFTER INSERT ON public.debts FOR EACH ROW
WHEN (NEW.fecha_primera_cuota IS NOT NULL AND NEW.frecuencia_cuotas IS NOT NULL) EXECUTE FUNCTION public.debts_calendario();
CREATE TRIGGER debts_calendario_update AFTER UPDATE OF monto_total, numero_cuotas, fecha_primera_cuota, frecuencia_cuotas ON public.debts FOR EACH ROW
WHEN ((OLD.monto_total, OLD.numero_cuotas, OLD.fecha_primera_cuota, OLD.frecuencia_cuotas) IS DISTINCT FROM (NEW.monto_total, NEW.numero_cuotas, NEW.fecha_primera_cuota, NEW.frecuencia_cuotas))
EXECUTE FUNCTION public.debts_calendario();

-- Resumen de deudas: mismas columnas que antes y, al final, el plan y la próxima cuota / lo vencido.
CREATE OR REPLACE VIEW public.debts_resumen WITH (security_invoker = true) AS
SELECT d.id, d.codigo, d.chopper_id, d.concepto, d.estado_bolso, d.fecha_inicio, d.monto_total,
  d.numero_cuotas, d.cuotas_previas, d.notas, d.created_at, d.updated_at,
  c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.whatsapp, c.flota, c.estado AS chopper_estado,
  COALESCE(p.pagos_registrados, 0)::integer AS pagos_registrados,
  COALESCE(p.monto_pagado, 0)::numeric(12,2) AS monto_pagado,
  p.ultimo_pago,
  (d.cuotas_previas + COALESCE(p.pagos_registrados, 0))::integer AS cuotas_pagadas,
  CASE WHEN d.numero_cuotas IS NULL THEN NULL::integer
       WHEN x.devuelto THEN 0
       ELSE GREATEST(d.numero_cuotas - d.cuotas_previas - COALESCE(p.pagos_registrados, 0), 0)::integer END AS cuotas_pendientes,
  CASE WHEN x.devuelto THEN 0::numeric(12,2) ELSE
  GREATEST(d.monto_total - COALESCE(p.monto_pagado, 0) -
    CASE WHEN d.numero_cuotas IS NOT NULL THEN round(d.monto_total / d.numero_cuotas::numeric, 2) * d.cuotas_previas::numeric ELSE 0 END, 0)::numeric(12,2) END AS saldo,
  CASE WHEN x.devuelto THEN 'Saldada por devolución'
       WHEN d.numero_cuotas IS NULL THEN 'Sin plan de pago'
       WHEN GREATEST(d.numero_cuotas - d.cuotas_previas - COALESCE(p.pagos_registrados, 0), 0) = 0 THEN 'Pagado'
       WHEN c.estado = 'Retirado' THEN 'Retirado con deuda'
       ELSE 'Pendiente' END AS estado_deuda,
  c.vehiculo AS chopper_vehiculo,
  d.frecuencia_cuotas,
  d.fecha_primera_cuota,
  q.cuotas_calendario,
  q.proxima_cuota,
  q.proxima_cuota_monto,
  COALESCE(q.cuotas_vencidas, 0)::integer AS cuotas_vencidas,
  COALESCE(q.monto_vencido, 0)::numeric(12,2) AS monto_vencido
FROM public.debts d
JOIN public.choppers c ON c.id = d.chopper_id
CROSS JOIN LATERAL (SELECT (d.concepto = 'Bolso' AND d.estado_bolso = 'Bolso devuelto') AS devuelto,
  (now() AT TIME ZONE 'America/Caracas')::date AS hoy) x
LEFT JOIN LATERAL (SELECT count(*) AS pagos_registrados, COALESCE(sum(payments.monto), 0) AS monto_pagado, max(payments.fecha) AS ultimo_pago
  FROM public.payments WHERE payments.debt_id = d.id AND NOT payments.anulado) p ON true
LEFT JOIN LATERAL (SELECT count(*)::integer AS cuotas_calendario,
    min(k.fecha) FILTER (WHERE k.pendiente) AS proxima_cuota,
    (array_agg(k.monto ORDER BY k.fecha, k.numero) FILTER (WHERE k.pendiente))[1] AS proxima_cuota_monto,
    count(*) FILTER (WHERE k.pendiente AND k.fecha < x.hoy) AS cuotas_vencidas,
    sum(k.monto) FILTER (WHERE k.pendiente AND k.fecha < x.hoy) AS monto_vencido
  FROM (SELECT dc.fecha, dc.numero, dc.monto,
      NOT x.devuelto AND dc.numero > d.cuotas_previas + COALESCE(p.pagos_registrados, 0) AS pendiente
    FROM public.debt_cuotas dc WHERE dc.debt_id = d.id) k) q ON true;

-- Cada cuota con su estado: Pagada, Vencida, Vence hoy, Por cobrar o Sin efecto (bolso devuelto).
CREATE OR REPLACE VIEW public.debt_cuotas_estado WITH (security_invoker = true) AS
SELECT dc.id, dc.debt_id, dc.numero, dc.fecha, dc.monto, r.codigo, r.chopper_id, r.chopper_nombre, r.chopper_codigo, r.concepto,
  CASE WHEN r.estado_deuda = 'Saldada por devolución' THEN 'Sin efecto'
       WHEN dc.numero <= r.cuotas_pagadas THEN 'Pagada'
       WHEN dc.fecha < h.hoy THEN 'Vencida'
       WHEN dc.fecha = h.hoy THEN 'Vence hoy'
       ELSE 'Por cobrar' END AS estado,
  CASE WHEN r.estado_deuda <> 'Saldada por devolución' AND dc.numero > r.cuotas_pagadas AND dc.fecha < h.hoy THEN h.hoy - dc.fecha END AS dias_atraso
FROM public.debt_cuotas dc
JOIN public.debts_resumen r ON r.id = dc.debt_id
CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Caracas')::date AS hoy) h;
REVOKE ALL ON public.debt_cuotas_estado FROM anon;
GRANT SELECT ON public.debt_cuotas_estado TO authenticated;
GRANT ALL ON public.debt_cuotas_estado TO service_role;

-- 2. Entregas de uniformes y bolsos: a un chopper o a una persona del personal administrativo (nombre escrito).
-- Los bolsos pasan a tener stock en la sede como prenda de talla única.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname, conrelid::regclass AS tabla FROM pg_constraint
    WHERE contype = 'c' AND conrelid IN ('public.uniforme_movimientos'::regclass, 'public.uniforme_minimos'::regclass)
      AND pg_get_constraintdef(oid) ILIKE '%prenda%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tabla, r.conname);
  END LOOP;
END $$;
ALTER TABLE public.uniforme_movimientos
ADD CONSTRAINT uniforme_movimientos_prenda_check CHECK (prenda IN ('Camisa', 'Chaqueta', 'Bolso') AND (prenda <> 'Bolso' OR talla = 'Única'));
ALTER TABLE public.uniforme_minimos
ADD CONSTRAINT uniforme_minimos_prenda_check CHECK (prenda IN ('Camisa', 'Chaqueta', 'Bolso') AND (prenda <> 'Bolso' OR talla = 'Única'));

ALTER TABLE public.uniforme_movimientos ADD COLUMN IF NOT EXISTS entregado_a_personal text;
ALTER TABLE public.uniforme_movimientos
ADD CONSTRAINT uniforme_movimientos_personal_check CHECK (entregado_a_personal IS NULL
  OR (tipo = 'Entrega' AND chopper_id IS NULL AND length(btrim(entregado_a_personal)) BETWEEN 1 AND 120));
COMMENT ON COLUMN public.uniforme_movimientos.entregado_a_personal IS 'Entrega a una persona del personal administrativo (nombre). Excluye chopper_id.';

CREATE OR REPLACE FUNCTION public.guard_uniforme_movimientos() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- La interfaz envía cantidades positivas en ingresos y entregas; el signo lo fija la base.
    IF NEW.tipo = 'Ingreso' THEN NEW.cantidad := abs(NEW.cantidad);
    ELSIF NEW.tipo = 'Entrega' THEN NEW.cantidad := -abs(NEW.cantidad);
    END IF;
    NEW.entregado_a_personal := nullif(btrim(NEW.entregado_a_personal), '');
    -- Toda entrega nueva dice quién la recibe: un chopper o alguien del personal.
    IF NEW.tipo = 'Entrega' AND NEW.chopper_id IS NULL AND NEW.entregado_a_personal IS NULL THEN
      RAISE EXCEPTION 'Indica a quién se entrega: un chopper o una persona del personal';
    END IF;
  ELSIF OLD.anulado OR NOT NEW.anulado
     OR NEW.prenda IS DISTINCT FROM OLD.prenda OR NEW.talla IS DISTINCT FROM OLD.talla
     OR NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.cantidad IS DISTINCT FROM OLD.cantidad
     OR NEW.fecha IS DISTINCT FROM OLD.fecha OR NEW.nota IS DISTINCT FROM OLD.nota
     OR NEW.proveedor_id IS DISTINCT FROM OLD.proveedor_id OR NEW.costo_unitario IS DISTINCT FROM OLD.costo_unitario
     OR NEW.chopper_id IS DISTINCT FROM OLD.chopper_id OR NEW.entregado_a_personal IS DISTINCT FROM OLD.entregado_a_personal
     OR NEW.registrado_por IS DISTINCT FROM OLD.registrado_por THEN
    RAISE EXCEPTION 'Solo se puede anular un movimiento una vez';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_uniforme_movimientos() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE VIEW public.uniformes_stock WITH (security_invoker = true) AS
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
FROM (VALUES ('Camisa'),('Chaqueta'),('Bolso')) AS pr(prenda)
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
LEFT JOIN public.uniforme_minimos mi ON mi.prenda = pr.prenda AND mi.talla = t.talla
WHERE pr.prenda <> 'Bolso' OR t.talla = 'Única';
