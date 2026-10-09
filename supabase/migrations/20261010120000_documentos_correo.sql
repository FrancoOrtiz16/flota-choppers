-- Envío de documentos por correo desde la pantalla Documentos, con el Gmail de Choppi (soporte@choppiapp.com, conector
-- de Lovable). Solo administración: redacta el correo, adjunta PDF generados, anexos de solo descarga o archivos propios
-- y lo envía. Los mensajes guardados traen asunto y mensaje con llaves ({nombre}…), copias fijas y anexos fijos.

CREATE TABLE public.correo_plantillas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL CHECK (length(trim(nombre)) >= 2),
  asunto text NOT NULL DEFAULT '',
  mensaje text NOT NULL DEFAULT '',
  cc text[] NOT NULL DEFAULT '{}',
  anexos uuid[] NOT NULL DEFAULT '{}', -- documento_modelos de solo descarga que se adjuntan solos
  activo boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.correo_plantillas TO authenticated;
GRANT ALL ON public.correo_plantillas TO service_role;
ALTER TABLE public.correo_plantillas ENABLE ROW LEVEL SECURITY;
CREATE POLICY correo_plantillas_read ON public.correo_plantillas FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY correo_plantillas_create ON public.correo_plantillas FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY correo_plantillas_edit ON public.correo_plantillas FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER correo_plantillas_updated BEFORE UPDATE ON public.correo_plantillas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER correo_plantillas_audit AFTER INSERT OR UPDATE ON public.correo_plantillas FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('correo_plantillas');

-- Registro inmutable de cada intento de envío (también los fallidos, con el error).
CREATE TABLE public.correo_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  para text[] NOT NULL CHECK (cardinality(para) > 0),
  cc text[] NOT NULL DEFAULT '{}',
  cco text[] NOT NULL DEFAULT '{}',
  asunto text NOT NULL,
  mensaje text NOT NULL DEFAULT '',
  adjuntos jsonb NOT NULL DEFAULT '[]', -- [{ "nombre": "Contrato Franco.pdf", "path": "generados/….pdf" }]
  destinatario text NOT NULL DEFAULT '',
  plantilla_id uuid REFERENCES public.correo_plantillas(id) ON DELETE SET NULL,
  chopper_id uuid REFERENCES public.choppers(id) ON DELETE SET NULL,
  candidato_id uuid REFERENCES public.candidatos(id) ON DELETE SET NULL,
  estado text NOT NULL CHECK (estado IN ('enviado','error')),
  gmail_id text,
  error text,
  enviado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_correo_envios_fecha ON public.correo_envios (created_at DESC);
GRANT SELECT, INSERT ON public.correo_envios TO authenticated;
GRANT ALL ON public.correo_envios TO service_role;
ALTER TABLE public.correo_envios ENABLE ROW LEVEL SECURITY;
CREATE POLICY correo_envios_read ON public.correo_envios FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY correo_envios_create ON public.correo_envios FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') AND enviado_por = auth.uid());
CREATE TRIGGER correo_envios_audit AFTER INSERT ON public.correo_envios FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('correo_envios');

-- Archivos que se adjuntan desde la computadora: correo/<id>/<archivo> (solo administración).
DROP POLICY IF EXISTS documentos_write ON storage.objects;
CREATE POLICY documentos_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'documentos' AND (
    ((name LIKE 'modelos/%' OR name LIKE 'correo/%') AND public.has_role(auth.uid(),'admin'))
    OR ((name LIKE 'choppers/%' OR name LIKE 'generados/%') AND public.es_staff())
  ));
