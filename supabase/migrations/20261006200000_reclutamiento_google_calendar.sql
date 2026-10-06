-- Citas de Reclutamiento en Google Calendar: se guarda el ID del evento de cada cita para actualizarlo
-- (o borrarlo) cuando cambia la fecha, en vez de crear otro. Los escribe la función de servidor con la sesión del usuario.
ALTER TABLE public.candidatos ADD COLUMN evento_entrevista text;
ALTER TABLE public.candidatos ADD COLUMN evento_capacitacion text;

-- Plantilla de WhatsApp para citar a un candidato a la entrevista (Reclutamiento → ficha del candidato).
ALTER TABLE public.whatsapp_plantillas DROP CONSTRAINT IF EXISTS whatsapp_plantillas_clave_check;
ALTER TABLE public.whatsapp_plantillas ADD CONSTRAINT whatsapp_plantillas_clave_check
  CHECK (clave IN ('contacto_chopper','cobro_deuda','feedback','contacto_candidato','entrevista_candidato','capacitacion_candidato','contacto_proveedor'));
INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
  ('entrevista_candidato', E'Hola {nombre}, te escribimos de {empresa}. Recibimos tu postulación para ser chopper y queremos conocerte.\n\nTe esperamos para la entrevista el {fecha} a las {hora}.\n\nPor favor confirma tu asistencia respondiendo este mensaje.\n\n{firma}')
ON CONFLICT (clave) DO NOTHING;
