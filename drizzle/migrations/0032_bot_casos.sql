-- Base de conocimiento del bot de Slack de Soporte. El bot (edge function con service role) lee bot_casos y escribe
-- bot_consultas; el staff edita los casos y revisa las consultas desde «Casos del bot». Los casos no se borran: se
-- desactivan. bot_pruebas guarda frases con el caso que el bot debería responder (set de prueba).

-- ============ Casos ============
CREATE TABLE public.bot_casos (
  id text PRIMARY KEY CHECK (id = trim(id) AND length(id) BETWEEN 1 AND 40),
  orden int,
  titulo text, seccion text, aplica_a text,
  ejemplos text[] NOT NULL DEFAULT '{}',
  pedido text, registro text, porque text, guion text, alerta text,
  nivel int CHECK (nivel BETWEEN 1 AND 3),
  escalera_fijo text[] NOT NULL DEFAULT '{}',
  escalera_regular text[] NOT NULL DEFAULT '{}',
  si_reporto text, anexo_b text, tipo_flota text,
  activo boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.bot_casos IS 'Base de conocimiento del bot de Slack de Soporte. Textos en mrkdwn de Slack.';
COMMENT ON COLUMN public.bot_casos.nivel IS '1 calidad, 2 disponibilidad, 3 grave.';
COMMENT ON COLUMN public.bot_casos.tipo_flota IS 'Nombre exacto del tipo de incidencia del panel (tipos_incidencia.nombre).';
CREATE INDEX bot_casos_orden ON public.bot_casos (orden, id);
GRANT SELECT, INSERT, UPDATE ON public.bot_casos TO authenticated;
GRANT ALL ON public.bot_casos TO service_role;
ALTER TABLE public.bot_casos ENABLE ROW LEVEL SECURITY;
CREATE POLICY bot_casos_read ON public.bot_casos FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY bot_casos_create ON public.bot_casos FOR INSERT TO authenticated WITH CHECK ((SELECT public.es_staff()));
CREATE POLICY bot_casos_edit ON public.bot_casos FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));
CREATE TRIGGER bot_casos_updated BEFORE UPDATE ON public.bot_casos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER bot_casos_audit AFTER INSERT OR UPDATE ON public.bot_casos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('bot_casos');

-- ============ Consultas (registro de lo que pregunta el equipo; solo las escribe el bot) ============
CREATE TABLE public.bot_consultas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  tipo text CHECK (tipo IN ('consulta', 'ver_caso', 'feedback_ok', 'feedback_no', 'incidencia')),
  consulta_id text, usuario text, canal text, mensaje text, caso_id text,
  score numeric, confianza text
);
CREATE INDEX bot_consultas_created ON public.bot_consultas (created_at DESC);
GRANT SELECT ON public.bot_consultas TO authenticated;
GRANT ALL ON public.bot_consultas TO service_role;
ALTER TABLE public.bot_consultas ENABLE ROW LEVEL SECURITY;
CREATE POLICY bot_consultas_read ON public.bot_consultas FOR SELECT TO authenticated USING ((SELECT public.es_staff()));

-- ============ Pruebas (frase → caso esperado; se importan por frase) ============
CREATE TABLE public.bot_pruebas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  frase text NOT NULL UNIQUE CHECK (length(trim(frase)) > 0),
  caso_esperado text
);
GRANT SELECT, INSERT, UPDATE ON public.bot_pruebas TO authenticated;
GRANT ALL ON public.bot_pruebas TO service_role;
ALTER TABLE public.bot_pruebas ENABLE ROW LEVEL SECURITY;
CREATE POLICY bot_pruebas_read ON public.bot_pruebas FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY bot_pruebas_create ON public.bot_pruebas FOR INSERT TO authenticated WITH CHECK ((SELECT public.es_staff()));
CREATE POLICY bot_pruebas_edit ON public.bot_pruebas FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));
