-- Los documentos se generan desde la pantalla Documentos para cualquier persona: un chopper registrado, un candidato de
-- Reclutamiento (cuando aún no es chopper) o datos escritos a mano. Queda el historial con el nombre del destinatario.
ALTER TABLE public.chopper_documentos ALTER COLUMN chopper_id DROP NOT NULL;
ALTER TABLE public.chopper_documentos
  ADD COLUMN candidato_id uuid REFERENCES public.candidatos(id) ON DELETE SET NULL,
  ADD COLUMN destinatario text NOT NULL DEFAULT '';
UPDATE public.chopper_documentos d SET destinatario = c.nombre FROM public.choppers c WHERE c.id = d.chopper_id AND d.destinatario = '';
CREATE INDEX idx_chopper_documentos_fecha ON public.chopper_documentos (created_at DESC);

-- PDFs generados fuera de una ficha: generados/<id>.pdf
DROP POLICY IF EXISTS documentos_write ON storage.objects;
CREATE POLICY documentos_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'documentos' AND (
    (name LIKE 'modelos/%' AND public.has_role(auth.uid(),'admin'))
    OR ((name LIKE 'choppers/%' OR name LIKE 'generados/%') AND public.es_staff())
  ));
