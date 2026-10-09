CREATE OR REPLACE VIEW public.debts_resumen WITH (security_invoker=true) AS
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
  c.vehiculo AS chopper_vehiculo
FROM public.debts d
JOIN public.choppers c ON c.id = d.chopper_id
CROSS JOIN LATERAL (SELECT (d.concepto = 'Bolso' AND d.estado_bolso = 'Bolso devuelto') AS devuelto) x
LEFT JOIN LATERAL (SELECT count(*) AS pagos_registrados, COALESCE(sum(payments.monto), 0) AS monto_pagado, max(payments.fecha) AS ultimo_pago
  FROM public.payments WHERE payments.debt_id = d.id AND NOT payments.anulado) p ON true;