-- Deudas también para choppers en carro: tienen bolsas de stock, camisas y chaquetas.
-- El concepto «Bolso» (la mochila de reparto) sigue siendo solo de motos; en carros no hay estado del bolso.
-- Conceptos nuevos: «Chaqueta» y «Merma de stock» (productos perdidos o dañados por el chopper).
ALTER TABLE public.debts DROP CONSTRAINT IF EXISTS debts_concepto_check;
ALTER TABLE public.debts ADD CONSTRAINT debts_concepto_check
  CHECK (concepto IN ('Bolso','Camisa','Chaqueta','Adelanto','Daño a mercancía','Merma de stock','Otro'));
ALTER TABLE public.debts ALTER COLUMN estado_bolso DROP NOT NULL;

ALTER POLICY debts_create ON public.debts
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte'));

CREATE OR REPLACE FUNCTION public.guard_debts() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE v text;
BEGIN
  SELECT vehiculo INTO v FROM public.choppers WHERE id = NEW.chopper_id;
  IF v IS NULL THEN RAISE EXCEPTION 'Chopper no encontrado'; END IF;
  IF v = 'Carro' THEN
    IF NEW.concepto = 'Bolso' THEN RAISE EXCEPTION 'El bolso es solo de motos'; END IF;
    NEW.estado_bolso := NULL;
  ELSIF NEW.estado_bolso IS NULL THEN
    NEW.estado_bolso := 'Dar bolso nuevo';
  END IF;
  IF NEW.numero_cuotas IS NOT NULL AND NEW.cuotas_previas > NEW.numero_cuotas THEN RAISE EXCEPTION 'Las cuotas previas superan el plan'; END IF;
  IF TG_OP = 'UPDATE' AND NOT public.has_role(auth.uid(),'admin') AND (NEW.monto_total IS DISTINCT FROM OLD.monto_total OR NEW.numero_cuotas IS DISTINCT FROM OLD.numero_cuotas OR NEW.cuotas_previas IS DISTINCT FROM OLD.cuotas_previas OR NEW.chopper_id IS DISTINCT FROM OLD.chopper_id) THEN
    RAISE EXCEPTION 'Solo administración puede cambiar montos y cuotas';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_debts() FROM PUBLIC, anon, authenticated;

-- Mismo cálculo de siempre, más el vehículo del chopper al final.
CREATE OR REPLACE VIEW public.debts_resumen WITH (security_invoker=true) AS
SELECT d.*, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.whatsapp, c.flota, c.estado AS chopper_estado,
  coalesce(p.pagos_registrados,0)::integer AS pagos_registrados, coalesce(p.monto_pagado,0)::numeric(12,2) AS monto_pagado, p.ultimo_pago,
  (d.cuotas_previas+coalesce(p.pagos_registrados,0))::integer AS cuotas_pagadas,
  CASE WHEN d.numero_cuotas IS NULL THEN NULL ELSE greatest(d.numero_cuotas-d.cuotas_previas-coalesce(p.pagos_registrados,0),0)::integer END AS cuotas_pendientes,
  greatest(d.monto_total-coalesce(p.monto_pagado,0)-CASE WHEN d.numero_cuotas IS NOT NULL THEN round(d.monto_total/d.numero_cuotas,2)*d.cuotas_previas ELSE 0 END,0)::numeric(12,2) AS saldo,
  CASE WHEN d.numero_cuotas IS NULL THEN 'Sin plan de pago' WHEN greatest(d.numero_cuotas-d.cuotas_previas-coalesce(p.pagos_registrados,0),0)=0 THEN 'Pagado' WHEN c.estado='Retirado' THEN 'Retirado con deuda' ELSE 'Pendiente' END AS estado_deuda,
  c.vehiculo AS chopper_vehiculo
FROM public.debts d JOIN public.choppers c ON c.id=d.chopper_id
LEFT JOIN LATERAL (SELECT count(*) AS pagos_registrados, coalesce(sum(monto),0) AS monto_pagado, max(fecha) AS ultimo_pago FROM public.payments WHERE debt_id=d.id AND NOT anulado) p ON true;
GRANT SELECT ON public.debts_resumen TO authenticated;
