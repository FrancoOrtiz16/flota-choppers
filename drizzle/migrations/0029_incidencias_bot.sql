-- Incidencias desde el bot de Slack (edge function bot-incidencias): se guardan en la misma tabla, con la misma regla de
-- consecuencia que el formulario del panel. Tres columnas de texto opcionales: el caso tal como lo escribió quien reportó,
-- el origen («slack»; las del panel quedan vacías) y quién lo registró en Slack (registrado_por ya es el usuario del panel).
ALTER TABLE public.incidencias
  ADD COLUMN caso_manual text CHECK (length(caso_manual) <= 2000),
  ADD COLUMN origen text CHECK (length(origen) <= 40),
  ADD COLUMN registrado_por_externo text CHECK (length(registrado_por_externo) <= 120);
COMMENT ON COLUMN public.incidencias.caso_manual IS 'Caso tal como se reportó (bot de Slack).';
COMMENT ON COLUMN public.incidencias.origen IS 'Origen del registro: slack; vacío = panel.';
COMMENT ON COLUMN public.incidencias.registrado_por_externo IS 'Quién la registró fuera del panel (nombre en Slack).';

-- La vista usa i.*: se recrea para que incluya las columnas nuevas.
DROP VIEW public.incidencias_detalle;
CREATE VIEW public.incidencias_detalle WITH (security_invoker = true) AS
SELECT i.*, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, t.disciplinaria, r.nombre AS responsable_nombre, a.nombre AS registrado_por_nombre
FROM public.incidencias i
JOIN public.choppers c ON c.id = i.chopper_id
LEFT JOIN public.tipos_incidencia t ON t.nombre = i.tipo
LEFT JOIN public.profiles r ON r.id = i.responsable
LEFT JOIN public.profiles a ON a.id = i.registrado_por;
GRANT SELECT ON public.incidencias_detalle TO authenticated;
