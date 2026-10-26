-- Entrevista guiada de reclutamiento: una por candidato, borrador con guardado automático y resultado fijo al finalizar.
CREATE TABLE public.entrevistas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidato_id uuid NOT NULL UNIQUE REFERENCES public.candidatos(id) ON DELETE CASCADE,
  entrevistador uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  iniciada_en timestamptz NOT NULL DEFAULT now(),
  finalizada_en timestamptz,
  estado text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','finalizada')),
  respuestas jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(respuestas) = 'object'),
  puntajes jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(puntajes) = 'object'),
  total smallint NOT NULL DEFAULT 0 CHECK (total BETWEEN 0 AND 24),
  decision_sugerida text CHECK (decision_sugerida IN ('apto','en_duda','no_apto')),
  decision_final text CHECK (decision_final IN ('apto','en_duda','no_apto')),
  motivo text NOT NULL DEFAULT '' CHECK (length(motivo) <= 300),
  alertas text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entrevistas_finalizada_completa CHECK (estado = 'borrador' OR (finalizada_en IS NOT NULL AND decision_final IS NOT NULL AND length(trim(motivo)) > 0))
);

-- Entrevistador, inicio y candidato los fija la base; una entrevista finalizada ya no se edita.
CREATE OR REPLACE FUNCTION public.guard_entrevistas() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.entrevistador := auth.uid();
    NEW.iniciada_en := now();
    NEW.estado := 'borrador';
    NEW.finalizada_en := NULL;
  ELSE
    IF OLD.estado = 'finalizada' THEN RAISE EXCEPTION 'La entrevista ya está finalizada y no se puede editar.'; END IF;
    NEW.entrevistador := OLD.entrevistador;
    NEW.candidato_id := OLD.candidato_id;
    NEW.iniciada_en := OLD.iniciada_en;
    NEW.finalizada_en := CASE WHEN NEW.estado = 'finalizada' THEN now() END;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_entrevistas() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER entrevistas_guard BEFORE INSERT OR UPDATE ON public.entrevistas FOR EACH ROW EXECUTE FUNCTION public.guard_entrevistas();

-- Mismos permisos que Reclutamiento: solo administración, sin acceso anónimo ni borrado.
GRANT SELECT, INSERT, UPDATE ON public.entrevistas TO authenticated;
GRANT ALL ON public.entrevistas TO service_role;
ALTER TABLE public.entrevistas ENABLE ROW LEVEL SECURITY;
CREATE POLICY entrevistas_read ON public.entrevistas FOR SELECT TO authenticated
  USING (public.is_active_staff() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY entrevistas_create ON public.entrevistas FOR INSERT TO authenticated
  WITH CHECK (public.is_active_staff() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY entrevistas_edit ON public.entrevistas FOR UPDATE TO authenticated
  USING (public.is_active_staff() AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.is_active_staff() AND public.has_role(auth.uid(), 'admin'));

-- Nombre del entrevistador para el resultado en la ficha.
CREATE VIEW public.entrevistas_detalle WITH (security_invoker = true) AS
SELECT e.*, p.nombre AS entrevistador_nombre
FROM public.entrevistas e
LEFT JOIN public.profiles p ON p.id = e.entrevistador;
GRANT SELECT ON public.entrevistas_detalle TO authenticated;
