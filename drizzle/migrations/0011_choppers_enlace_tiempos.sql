-- Enlace personal para que cada chopper vea sus tiempos y pedidos (/mis-tiempos/<token>), igual que la pestaña
-- «Pedidos y tiempos» de su perfil pero solo de lectura. Lo lee el servidor (service_role) y solo devuelve los datos de ese chopper;
-- deja de funcionar si el chopper está «Retirado». Quien puede editar choppers puede cambiarlo (el anterior deja de servir).
ALTER TABLE public.choppers ADD COLUMN token_tiempos uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.choppers ADD CONSTRAINT choppers_token_tiempos_key UNIQUE (token_tiempos);
COMMENT ON COLUMN public.choppers.token_tiempos IS 'Clave del enlace público de tiempos y pedidos del chopper (no sirve si está Retirado).';

-- Plantilla de WhatsApp para enviarle el enlace (Flota → perfil del chopper → Pedidos y tiempos).
ALTER TABLE public.whatsapp_plantillas DROP CONSTRAINT IF EXISTS whatsapp_plantillas_clave_check;
ALTER TABLE public.whatsapp_plantillas ADD CONSTRAINT whatsapp_plantillas_clave_check
  CHECK (clave IN ('contacto_chopper','cobro_deuda','feedback','contacto_candidato','entrevista_candidato','reagendar_entrevista_candidato','capacitacion_candidato','contacto_proveedor','reponer_stock','entrega_documentos','tiempos_chopper'));
INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
  ('tiempos_chopper', E'Hola {nombre}, te escribimos de {empresa}. En este enlace puedes ver tus tiempos promedio del mes y el detalle de cada pedido:\n{enlace}\n\nEs personal, no lo compartas.\n\n{firma}')
ON CONFLICT (clave) DO NOTHING;
