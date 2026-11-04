-- Ya aplicada en la base por otra vía; se desactiva para no repetirla.
SELECT 1;
-- -- Plantilla de WhatsApp para reagendar la entrevista de un candidato (Reclutamiento → «Reagendar entrevista»).
-- -- Usa {fecha} y {hora} de la nueva cita; Administración puede ajustar el texto en Configuración.
-- ALTER TABLE public.whatsapp_plantillas DROP CONSTRAINT IF EXISTS whatsapp_plantillas_clave_check;
-- ALTER TABLE public.whatsapp_plantillas ADD CONSTRAINT whatsapp_plantillas_clave_check
--   CHECK (clave IN ('contacto_chopper','cobro_deuda','feedback','contacto_candidato','entrevista_candidato','reagendar_entrevista_candidato','capacitacion_candidato','contacto_proveedor','reponer_stock'));
-- INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
--   ('reagendar_entrevista_candidato', E'Hola {nombre}, te escribimos de {empresa}. Reagendamos tu entrevista para ser chopper.\n\nTu nueva cita es el {fecha} a las {hora}.\n\nPor favor confirma tu asistencia respondiendo este mensaje.\n\n{firma}')
-- ON CONFLICT (clave) DO NOTHING;
