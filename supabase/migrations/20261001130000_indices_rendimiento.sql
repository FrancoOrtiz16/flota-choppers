-- Índices para las consultas más usadas de la app. Solo aceleran lecturas: no cambian datos ni permisos.

-- Pedidos: Resumen y Feedback los listan por fecha; la ficha del chopper y el stock por chopper los filtran por chopper.
CREATE INDEX IF NOT EXISTS idx_orders_creado ON public.orders (creado_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_chopper ON public.orders (chopper_id, creado_at DESC);

-- Bolsos y Deudas: el saldo de cada deuda suma sus pagos; la ficha del chopper lista sus deudas.
CREATE INDEX IF NOT EXISTS idx_payments_debt ON public.payments (debt_id) WHERE NOT anulado;
CREATE INDEX IF NOT EXISTS idx_debts_chopper ON public.debts (chopper_id);

-- Feedback por chopper (historial en la ficha y en Feedback).
CREATE INDEX IF NOT EXISTS idx_feedbacks_chopper ON public.feedbacks (chopper_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_manual_feedbacks_chopper ON public.manual_feedbacks (chopper_id, fecha DESC);

-- Reclutamiento: la vista principal pide las recientes (o en proceso) y el Archivo las antiguas, siempre por fecha.
CREATE INDEX IF NOT EXISTS idx_candidatos_registro ON public.candidatos (fecha_registro DESC);

-- Actualiza las estadísticas para que la base empiece a usar los índices de inmediato.
ANALYZE public.orders, public.payments, public.debts, public.feedbacks, public.manual_feedbacks, public.candidatos;
