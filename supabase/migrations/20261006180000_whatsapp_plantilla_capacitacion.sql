-- Plantilla de WhatsApp para citar a un candidato a la capacitación (Reclutamiento → ficha del candidato).
-- Usa {fecha} y {hora} de la fecha de capacitación cargada en «Gestionar etapa»; Administración puede ajustar el texto en Configuración.
ALTER TABLE public.whatsapp_plantillas DROP CONSTRAINT IF EXISTS whatsapp_plantillas_clave_check;
ALTER TABLE public.whatsapp_plantillas ADD CONSTRAINT whatsapp_plantillas_clave_check
  CHECK (clave IN ('contacto_chopper','cobro_deuda','feedback','contacto_candidato','capacitacion_candidato','contacto_proveedor'));
INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
  ('capacitacion_candidato', E'Hola {nombre}, te escribimos de {empresa}. ¡Felicidades, pasaste a la etapa de capacitación para ser chopper!\n\nTe esperamos el {fecha} a las {hora}.\n\nPor favor confirma tu asistencia respondiendo este mensaje.\n\n{firma}')
ON CONFLICT (clave) DO NOTHING;
