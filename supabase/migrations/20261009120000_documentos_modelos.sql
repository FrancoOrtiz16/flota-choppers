-- Modelos de documentos (contratos, anexos…) en Word y documentos generados para cada chopper.
-- Administración sube el .docx con los datos variables entre llaves ({nombre}, {cedula}…). Al generar, el servidor
-- rellena una copia del modelo, la convierte a PDF (ConvertAPI) y la guarda en la ficha del chopper.
-- El archivo original nunca se modifica: reemplazarlo es subir uno nuevo.

CREATE TABLE public.documento_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL CHECK (length(trim(nombre)) >= 2),
  descripcion text NOT NULL DEFAULT '',
  archivo_path text NOT NULL,
  archivo_nombre text NOT NULL,
  campos text[] NOT NULL DEFAULT '{}',
  activo boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.documento_modelos TO authenticated;
GRANT ALL ON public.documento_modelos TO service_role;
ALTER TABLE public.documento_modelos ENABLE ROW LEVEL SECURITY;
CREATE POLICY documento_modelos_read ON public.documento_modelos FOR SELECT TO authenticated USING (public.es_staff());
CREATE POLICY documento_modelos_create ON public.documento_modelos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY documento_modelos_edit ON public.documento_modelos FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER documento_modelos_updated BEFORE UPDATE ON public.documento_modelos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER documento_modelos_audit AFTER INSERT OR UPDATE ON public.documento_modelos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('documento_modelos');

CREATE TABLE public.chopper_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id),
  modelo_id uuid REFERENCES public.documento_modelos(id) ON DELETE SET NULL,
  nombre text NOT NULL,
  pdf_path text NOT NULL,
  valores jsonb NOT NULL DEFAULT '{}',
  generado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_chopper_documentos_chopper ON public.chopper_documentos (chopper_id, created_at DESC);
GRANT SELECT, INSERT, DELETE ON public.chopper_documentos TO authenticated;
GRANT ALL ON public.chopper_documentos TO service_role;
ALTER TABLE public.chopper_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY chopper_documentos_read ON public.chopper_documentos FOR SELECT TO authenticated USING (public.es_staff());
CREATE POLICY chopper_documentos_create ON public.chopper_documentos FOR INSERT TO authenticated WITH CHECK (public.es_staff() AND generado_por = auth.uid());
CREATE POLICY chopper_documentos_remove ON public.chopper_documentos FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER chopper_documentos_audit AFTER INSERT OR DELETE ON public.chopper_documentos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('chopper_documentos');

-- Un chopper con documentos generados no se borra: se marca como Retirado.
CREATE OR REPLACE FUNCTION public.prevent_chopper_delete() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.debts_resumen WHERE chopper_id = OLD.id AND saldo > 0)
     OR EXISTS (SELECT 1 FROM public.orders WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.incidencias WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.stock_movimientos WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.inventario_movimientos WHERE chopper_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.chopper_documentos WHERE chopper_id = OLD.id) THEN
    RAISE EXCEPTION 'No se puede borrar: tiene deudas pendientes, pedidos, incidencias, stock o documentos registrados. Márcalo como Retirado.';
  END IF;
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.prevent_chopper_delete() FROM PUBLIC, anon, authenticated;

-- Archivos: modelos/<id>.docx (solo admin sube) y choppers/<chopper>/<id>.pdf (staff, generados por el servidor).
INSERT INTO storage.buckets (id, name, public) VALUES ('documentos', 'documentos', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY documentos_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'documentos' AND public.es_staff());
CREATE POLICY documentos_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'documentos' AND (
    (name LIKE 'modelos/%' AND public.has_role(auth.uid(),'admin'))
    OR (name LIKE 'choppers/%' AND public.es_staff())
  ));
CREATE POLICY documentos_remove ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'documentos' AND public.has_role(auth.uid(),'admin'));
