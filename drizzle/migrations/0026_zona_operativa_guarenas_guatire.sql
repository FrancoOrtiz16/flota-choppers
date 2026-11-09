-- Guarenas-Guatire: el área que se puede marcar llega solo hasta Guarenas y Guatire (no más al este de Guatire).
-- NOT VALID: aplica a las zonas nuevas sin rechazar la migración por respuestas anteriores fuera del área.
ALTER TABLE public.zonas_marcadas DROP CONSTRAINT zonas_marcadas_en_ciudad;
ALTER TABLE public.zonas_marcadas ADD CONSTRAINT zonas_marcadas_en_ciudad CHECK (
  (ciudad = 'Caracas' AND lat BETWEEN 10.30 AND 10.62 AND lng BETWEEN -67.15 AND -66.68)
  OR (ciudad = 'Guarenas-Guatire' AND lat BETWEEN 10.43 AND 10.52 AND lng BETWEEN -66.66 AND -66.49)) NOT VALID;
