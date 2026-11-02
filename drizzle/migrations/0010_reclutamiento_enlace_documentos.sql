-- Enlace individual para que un candidato aprobado entregue los documentos que le faltan.
--   · candidatos.token_entrega: la clave del enlace (/entrega/<token>). Cada candidato tiene uno; Administración puede cambiarlo
--     (el anterior deja de servir). El enlace solo funciona mientras el candidato está en la etapa «Aprobado».
--   · candidato_documentos: los PDF entregados por el enlace, uno por archivo: cada foto se convierte en su propio PDF
--     en el navegador (no se unen). Un tipo puede tener varios (p. ej. cédula por delante y por detrás), hasta 6.
--     Solo el servidor (service_role) los registra; el candidato puede quitar los suyos desde el enlace.
--   · Bucket privado «documentos-choppers»: solo PDF de hasta 10 MB; el personal los abre con un enlace firmado.
--   · candidatos_lista suma documentos_web para que la lista y la ficha cuenten estos documentos como entregados.

ALTER TABLE public.candidatos ADD COLUMN token_entrega uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.candidatos ADD CONSTRAINT candidatos_token_entrega_key UNIQUE (token_entrega);
COMMENT ON COLUMN public.candidatos.token_entrega IS 'Clave del enlace público para entregar documentos (solo sirve en la etapa Aprobado).';

-- ============ Documentos entregados por el enlace ============
CREATE TABLE public.candidato_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidato_id uuid NOT NULL REFERENCES public.candidatos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo ~ '^[a-z0-9_]{2,30}$'),
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 2 AND 80),
  ruta text NOT NULL UNIQUE,
  -- Nombre del archivo tal como lo subió el candidato.
  archivo text NOT NULL DEFAULT '' CHECK (length(archivo) <= 200),
  bytes integer NOT NULL CHECK (bytes > 0 AND bytes <= 10485760),
  -- «pdf»: subió un PDF; «imagen»: subió una foto y la web la convirtió a PDF.
  origen text NOT NULL DEFAULT 'pdf' CHECK (origen IN ('pdf','imagen')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_candidato_documentos_candidato ON public.candidato_documentos (candidato_id, tipo, created_at);
GRANT SELECT, DELETE ON public.candidato_documentos TO authenticated;
GRANT ALL ON public.candidato_documentos TO service_role;
ALTER TABLE public.candidato_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY candidato_docs_read ON public.candidato_documentos FOR SELECT TO authenticated USING (public.is_active_staff());
-- Administración puede rechazar un documento (lo borra) para que el candidato lo vuelva a subir.
CREATE POLICY candidato_docs_remove ON public.candidato_documentos FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER candidato_docs_audit AFTER INSERT OR UPDATE OR DELETE ON public.candidato_documentos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('candidato_documentos');

-- ============ Archivos ============
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('documentos-choppers', 'documentos-choppers', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;
CREATE POLICY documentos_choppers_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'documentos-choppers' AND public.is_active_staff());
CREATE POLICY documentos_choppers_remove ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'documentos-choppers' AND public.has_role(auth.uid(),'admin'));

-- ============ Lista con los documentos entregados por el enlace ============
DROP VIEW IF EXISTS public.candidatos_lista;
CREATE VIEW public.candidatos_lista WITH (security_invoker = true) AS
SELECT c.*, e.en_proceso, e.orden AS etapa_orden,
  coalesce((SELECT jsonb_agg(jsonb_build_object('tipo', d.tipo, 'nombre', d.nombre, 'archivo', d.archivo, 'ruta', d.ruta, 'fecha', d.created_at) ORDER BY d.created_at)
            FROM public.candidato_documentos d WHERE d.candidato_id = c.id), '[]'::jsonb) AS documentos_web
FROM public.candidatos c JOIN public.reclutamiento_etapas e ON e.nombre = c.etapa;
GRANT SELECT ON public.candidatos_lista TO authenticated;

-- ============ Plantilla de WhatsApp para enviar el enlace ============
ALTER TABLE public.whatsapp_plantillas DROP CONSTRAINT IF EXISTS whatsapp_plantillas_clave_check;
ALTER TABLE public.whatsapp_plantillas ADD CONSTRAINT whatsapp_plantillas_clave_check
  CHECK (clave IN ('contacto_chopper','cobro_deuda','feedback','contacto_candidato','entrevista_candidato','reagendar_entrevista_candidato','capacitacion_candidato','contacto_proveedor','reponer_stock','entrega_documentos'));
INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
  ('entrega_documentos', E'Hola {nombre}, te escribimos de {empresa}. ¡Fuiste aprobado como chopper!\n\nPara completar tu registro nos faltan estos documentos: {faltan}.\n\nSúbelos aquí en PDF o con fotos desde tu teléfono:\n{enlace}\n\n{firma}')
ON CONFLICT (clave) DO NOTHING;
