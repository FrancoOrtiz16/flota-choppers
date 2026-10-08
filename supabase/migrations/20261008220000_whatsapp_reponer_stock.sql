-- Plantilla de WhatsApp para avisar a un chopper que tiene poco stock (Stock → Stock por chopper y ficha del chopper).
-- Usa {producto}, {disponible}, {tope} y {faltan}; Administración puede ajustar el texto en Configuración.
ALTER TABLE public.whatsapp_plantillas DROP CONSTRAINT IF EXISTS whatsapp_plantillas_clave_check;
ALTER TABLE public.whatsapp_plantillas ADD CONSTRAINT whatsapp_plantillas_clave_check
  CHECK (clave IN ('contacto_chopper','cobro_deuda','feedback','contacto_candidato','entrevista_candidato','capacitacion_candidato','contacto_proveedor','reponer_stock'));
INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
  ('reponer_stock', E'Hola {nombre}, te escribimos de {empresa}. Según el sistema te quedan {disponible} {producto} y tu tope es {tope}.\n\nPasa por la sede o avísale a Soporte para reponerte {faltan}. Si el número no coincide con lo que tienes, respóndenos con la cantidad real.\n\n{firma}')
ON CONFLICT (clave) DO NOTHING;
