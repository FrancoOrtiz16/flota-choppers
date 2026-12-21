-- El último vencimiento absorbe el redondeo del calendario, incluso sin fechas.
CREATE FUNCTION public.cuotas_cubiertas(total numeric, n integer, abonado numeric)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN n IS NULL THEN 0 WHEN abonado >= total THEN n
    ELSE least(n-1, floor(abonado / nullif(round(total/n,2),0)))::integer END
$$;
--> statement-breakpoint
CREATE OR REPLACE VIEW public.debts_resumen WITH (security_invoker=true) AS
SELECT d.id,d.codigo,d.chopper_id,d.concepto,d.estado_bolso,d.fecha_inicio,d.monto_total,
  d.numero_cuotas,d.cuotas_previas,d.notas,d.created_at,d.updated_at,
  c.nombre AS chopper_nombre,c.codigo AS chopper_codigo,c.whatsapp,c.flota,c.estado AS chopper_estado,
  p.pagos_registrados,p.monto_pagado,p.ultimo_pago,a.pagadas AS cuotas_pagadas,
  CASE WHEN d.numero_cuotas IS NULL THEN NULL WHEN x.devuelto THEN 0
       ELSE d.numero_cuotas-a.pagadas END AS cuotas_pendientes,
  a.saldo,
  CASE WHEN x.devuelto THEN 'Saldada por devolución' WHEN a.saldo=0 THEN 'Pagado'
       WHEN d.numero_cuotas IS NULL THEN 'Sin plan de pago'
       WHEN c.estado='Retirado' THEN 'Retirado con deuda' ELSE 'Pendiente' END AS estado_deuda,
  c.vehiculo AS chopper_vehiculo,d.frecuencia_cuotas,d.fecha_primera_cuota,
  q.cuotas_calendario,q.proxima_cuota,q.proxima_cuota_monto,q.cuotas_vencidas,q.monto_vencido,
  b.cubierto AS total_cubierto,
  CASE WHEN a.saldo>0 AND d.numero_cuotas IS NOT NULL THEN b.cubierto-a.pagadas*x.base END AS abono_actual,
  CASE WHEN a.saldo>0 AND d.numero_cuotas IS NOT NULL THEN
    CASE WHEN a.pagadas+1=d.numero_cuotas THEN a.saldo
         ELSE (a.pagadas+1)*x.base-b.cubierto END END AS falta_cuota
FROM public.debts d JOIN public.choppers c ON c.id=d.chopper_id
CROSS JOIN LATERAL (
  SELECT count(*)::integer pagos_registrados,coalesce(sum(monto),0)::numeric(12,2) monto_pagado,max(fecha) ultimo_pago
  FROM public.payments WHERE debt_id=d.id AND NOT anulado
) p
CROSS JOIN LATERAL (SELECT coalesce(d.concepto='Bolso' AND d.estado_bolso='Bolso devuelto',false) devuelto,
  round(d.monto_total/d.numero_cuotas,2) base,(now() AT TIME ZONE 'America/Caracas')::date hoy) x
CROSS JOIN LATERAL (SELECT p.monto_pagado + CASE WHEN d.numero_cuotas IS NULL THEN 0
  WHEN d.cuotas_previas=d.numero_cuotas THEN d.monto_total ELSE x.base*d.cuotas_previas END cubierto) b
CROSS JOIN LATERAL (SELECT public.cuotas_cubiertas(d.monto_total,d.numero_cuotas,b.cubierto) pagadas,
  CASE WHEN x.devuelto THEN 0::numeric(12,2) ELSE greatest(d.monto_total-b.cubierto,0)::numeric(12,2) END saldo) a
CROSS JOIN LATERAL (
  SELECT count(*)::integer cuotas_calendario,min(fecha) FILTER(WHERE resta>0) proxima_cuota,
    (array_agg(resta ORDER BY fecha,numero) FILTER(WHERE resta>0))[1] proxima_cuota_monto,
    count(*) FILTER(WHERE resta>0 AND fecha<x.hoy)::integer cuotas_vencidas,
    coalesce(sum(resta) FILTER(WHERE fecha<x.hoy),0)::numeric(12,2) monto_vencido
  FROM (SELECT fecha,numero,CASE WHEN a.saldo=0 OR numero<=a.pagadas THEN 0
    WHEN numero=a.pagadas+1 THEN monto-(b.cubierto-a.pagadas*x.base) ELSE monto END resta
    FROM public.debt_cuotas WHERE debt_id=d.id) k
) q;
--> statement-breakpoint
CREATE OR REPLACE VIEW public.debt_cuotas_estado WITH (security_invoker = true) AS
SELECT dc.id, dc.debt_id, dc.numero, dc.fecha, dc.monto, r.codigo, r.chopper_id, r.chopper_nombre, r.chopper_codigo, r.concepto,
  CASE WHEN r.estado_deuda = 'Saldada por devolución' THEN 'Sin efecto'
       WHEN dc.numero <= r.cuotas_pagadas THEN 'Pagada'
       WHEN dc.fecha < h.hoy THEN 'Vencida'
       WHEN dc.fecha = h.hoy THEN 'Vence hoy'
       ELSE 'Por cobrar' END AS estado,
  CASE WHEN r.estado_deuda <> 'Saldada por devolución' AND dc.numero > r.cuotas_pagadas AND dc.fecha < h.hoy THEN h.hoy - dc.fecha END AS dias_atraso,
  CASE WHEN r.saldo=0 OR dc.numero<=r.cuotas_pagadas THEN 0 WHEN dc.numero=r.cuotas_pagadas+1 THEN r.falta_cuota ELSE dc.monto END AS pendiente
FROM public.debt_cuotas dc
JOIN public.debts_resumen r ON r.id = dc.debt_id
CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Caracas')::date AS hoy) h;
--> statement-breakpoint
-- Reconstruir en orden cronológico solo con movimientos vigentes.
CREATE VIEW public.movimientos_abonos WITH (security_invoker=true) AS
WITH historial AS (
  SELECT p.*,d.numero_cuotas,d.monto_total,d.total_cubierto-d.monto_pagado+
    sum(CASE WHEN p.anulado THEN 0 ELSE p.monto END) OVER
    (PARTITION BY p.debt_id ORDER BY p.fecha,p.created_at,p.id) AS acumulado
  FROM public.payments p JOIN public.debts_resumen d ON d.id=p.debt_id
)
SELECT h.*, greatest(monto_total-acumulado,0) saldo_posterior,
  public.cuotas_cubiertas(monto_total,numero_cuotas,acumulado) completas,
  public.cuotas_cubiertas(monto_total,numero_cuotas,acumulado-CASE WHEN anulado THEN 0 ELSE monto END) anteriores
FROM historial h;
--> statement-breakpoint
REVOKE ALL ON public.movimientos_abonos FROM PUBLIC,anon;
GRANT SELECT ON public.movimientos_abonos TO authenticated,service_role;
--> statement-breakpoint
CREATE FUNCTION public.validar_abono() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  PERFORM 1 FROM public.debts WHERE id=NEW.debt_id FOR UPDATE;
  IF NOT EXISTS (SELECT FROM public.debts_resumen WHERE id=NEW.debt_id AND saldo>=NEW.monto)
    THEN RAISE EXCEPTION 'El abono supera el saldo pendiente'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER abono_validar BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.validar_abono();
--> statement-breakpoint
CREATE FUNCTION public.reiniciar_abonos(deuda uuid, motivo text, cantidad integer, cubierto numeric)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
  IF public.has_role(auth.uid(),'admin') IS NOT TRUE THEN RAISE EXCEPTION 'Solo administración puede reiniciar'; END IF;
  IF nullif(trim(motivo),'') IS NULL THEN RAISE EXCEPTION 'Indica el motivo'; END IF;
  PERFORM 1 FROM public.debts WHERE id=deuda FOR UPDATE;
  IF NOT EXISTS (SELECT FROM public.debts_resumen WHERE id=deuda AND pagos_registrados=cantidad
    AND total_cubierto=cubierto AND estado_deuda<>'Saldada por devolución')
    THEN RAISE EXCEPTION 'La deuda cambió. Actualiza y revisa los movimientos.'; END IF;
  UPDATE public.payments SET anulado=true,motivo_anulacion='Reinicio · '||trim(motivo)
    WHERE debt_id=deuda AND NOT anulado;
  UPDATE public.debts SET cuotas_previas=0 WHERE id=deuda;
  IF NOT FOUND OR EXISTS (SELECT FROM public.payments WHERE debt_id=deuda AND NOT anulado)
    THEN RAISE EXCEPTION 'No se pudo reiniciar la deuda'; END IF;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reiniciar_abonos(uuid,text,integer,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reiniciar_abonos(uuid,text,integer,numeric) TO authenticated;
