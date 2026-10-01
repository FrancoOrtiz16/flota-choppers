-- Historial de estatus (etapas) de cada postulación: quién la cambió, cuándo y si fue desde la web o desde la hoja.
-- Se llena solo con un trigger: la web solo cambia candidatos.etapa (uno o varios a la vez).

CREATE TABLE public.candidato_etapas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidato_id uuid NOT NULL REFERENCES public.candidatos(id) ON DELETE CASCADE,
  etapa_anterior text,
  etapa_nueva text NOT NULL,
  origen text NOT NULL CHECK (origen IN ('Web','Hoja')),
  cambiado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  fecha timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_candidato_etapas ON public.candidato_etapas (candidato_id, fecha DESC);
GRANT SELECT ON public.candidato_etapas TO authenticated;
GRANT ALL ON public.candidato_etapas TO service_role;
ALTER TABLE public.candidato_etapas ENABLE ROW LEVEL SECURITY;
CREATE POLICY candidato_etapas_read ON public.candidato_etapas FOR SELECT TO authenticated USING (public.is_active_staff());

-- Dentro de sincronizar_candidatos (SECURITY DEFINER) current_user es el dueño: ese cambio viene de la hoja.
CREATE OR REPLACE FUNCTION public.registrar_etapa_candidato() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.etapa IS DISTINCT FROM OLD.etapa THEN
    INSERT INTO public.candidato_etapas (candidato_id, etapa_anterior, etapa_nueva, origen, cambiado_por)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.etapa END, NEW.etapa,
      CASE WHEN TG_OP = 'UPDATE' AND current_setting('choppi.origen_etapa', true) = 'Web' THEN 'Web' ELSE 'Hoja' END,
      CASE WHEN current_setting('choppi.origen_etapa', true) = 'Web' THEN auth.uid() END);
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_etapa_candidato() FROM PUBLIC, anon, authenticated;

-- Marca el origen antes de guardar: un usuario de la web (rol authenticated) es «Web»; la sincronización, «Hoja».
CREATE OR REPLACE FUNCTION public.origen_etapa_candidato() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  PERFORM set_config('choppi.origen_etapa', CASE WHEN current_user = 'authenticated' THEN 'Web' ELSE 'Hoja' END, true);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.origen_etapa_candidato() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER candidatos_etapa_origen BEFORE INSERT OR UPDATE OF etapa ON public.candidatos FOR EACH ROW EXECUTE FUNCTION public.origen_etapa_candidato();
CREATE TRIGGER candidatos_etapa_historial AFTER INSERT OR UPDATE OF etapa ON public.candidatos FOR EACH ROW EXECUTE FUNCTION public.registrar_etapa_candidato();

-- Nombre de quien hizo cada cambio, para mostrarlo en la ficha.
CREATE VIEW public.candidato_etapas_detalle WITH (security_invoker = true) AS
SELECT h.id, h.candidato_id, h.etapa_anterior, h.etapa_nueva, h.origen, h.fecha, p.nombre AS cambiado_por_nombre
FROM public.candidato_etapas h
LEFT JOIN public.profiles p ON p.id = h.cambiado_por;
GRANT SELECT ON public.candidato_etapas_detalle TO authenticated;

-- Punto de partida: la etapa actual de cada postulación ya cargada (sin autor; fecha = su última actualización).
INSERT INTO public.candidato_etapas (candidato_id, etapa_anterior, etapa_nueva, origen, fecha)
SELECT id, NULL, etapa, 'Hoja', coalesce(updated_at, created_at) FROM public.candidatos;
