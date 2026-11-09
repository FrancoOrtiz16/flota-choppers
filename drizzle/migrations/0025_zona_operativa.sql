-- Zona operativa: encuesta con mapa para que los choppers marquen las zonas de Caracas y Guarenas-Guatire que no se
-- deberían trabajar y por qué. Se comparte con un enlace (token aleatorio guardado con hash, revocable y con vencimiento).
-- El chopper se identifica con su cédula; cada chopper tiene una respuesta por encuesta (si responde de nuevo, la reemplaza).
-- Sin lectura anónima: el público solo puede leer el título y la pregunta de una encuesta activa y escribir su respuesta
-- con funciones validadas. Las respuestas las ve el personal en Mapas → Zona operativa.

CREATE TABLE public.zonas_encuestas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL CHECK (length(trim(titulo)) BETWEEN 3 AND 120),
  pregunta text NOT NULL CHECK (length(trim(pregunta)) BETWEEN 3 AND 500),
  token_hash text NOT NULL UNIQUE,
  activa boolean NOT NULL DEFAULT true,
  vence_at timestamptz NOT NULL,
  creado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.zonas_encuestas TO authenticated;
GRANT UPDATE (activa) ON public.zonas_encuestas TO authenticated;
GRANT ALL ON public.zonas_encuestas TO service_role;
ALTER TABLE public.zonas_encuestas ENABLE ROW LEVEL SECURITY;
CREATE POLICY zonas_encuestas_read ON public.zonas_encuestas FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY zonas_encuestas_edit ON public.zonas_encuestas FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));
CREATE TRIGGER zonas_encuestas_audit AFTER INSERT OR UPDATE ON public.zonas_encuestas FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('zonas_encuestas');

CREATE TABLE public.zonas_respuestas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  encuesta_id uuid NOT NULL REFERENCES public.zonas_encuestas(id) ON DELETE CASCADE,
  chopper_id uuid NOT NULL REFERENCES public.choppers(id) ON DELETE CASCADE,
  comentario text NOT NULL DEFAULT '' CHECK (length(comentario) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (encuesta_id, chopper_id)
);
CREATE TABLE public.zonas_marcadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  respuesta_id uuid NOT NULL REFERENCES public.zonas_respuestas(id) ON DELETE CASCADE,
  ciudad text NOT NULL CHECK (ciudad IN ('Caracas', 'Guarenas-Guatire')),
  lat numeric(9,6) NOT NULL,
  lng numeric(9,6) NOT NULL,
  radio_m integer NOT NULL CHECK (radio_m IN (300, 500, 1000, 2000)),
  motivo text NOT NULL CHECK (motivo IN ('Inseguridad', 'Calles en mal estado', 'Acceso difícil', 'Muy lejos', 'Sin señal o GPS', 'Inundaciones', 'Tráfico constante', 'Otro')),
  detalle text NOT NULL DEFAULT '' CHECK (length(detalle) <= 500),
  -- Dentro de la ciudad elegida (caja amplia de Caracas o de Guarenas-Guatire).
  CONSTRAINT zonas_marcadas_en_ciudad CHECK (
    (ciudad = 'Caracas' AND lat BETWEEN 10.30 AND 10.62 AND lng BETWEEN -67.15 AND -66.68)
    OR (ciudad = 'Guarenas-Guatire' AND lat BETWEEN 10.38 AND 10.58 AND lng BETWEEN -66.72 AND -66.40))
);
CREATE INDEX idx_zonas_marcadas_respuesta ON public.zonas_marcadas (respuesta_id);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['zonas_respuestas', 'zonas_marcadas'] LOOP
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT public.es_staff()))', t || '_read', t);
  END LOOP;
END $$;

-- Crea una encuesta y devuelve el token una sola vez (en la base queda solo su hash).
CREATE OR REPLACE FUNCTION public.crear_encuesta_zonas(_titulo text, _pregunta text, _dias integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE token text; e public.zonas_encuestas;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _dias IS NULL OR _dias NOT BETWEEN 1 AND 90 THEN RAISE EXCEPTION 'La vigencia va de 1 a 90 días'; END IF;
  token := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO public.zonas_encuestas (titulo, pregunta, token_hash, vence_at)
  VALUES (trim(_titulo), trim(_pregunta), encode(extensions.digest(token, 'sha256'), 'hex'), now() + make_interval(days => _dias))
  RETURNING * INTO e;
  RETURN jsonb_build_object('id', e.id, 'token', token, 'vence_at', e.vence_at);
END $$;
REVOKE ALL ON FUNCTION public.crear_encuesta_zonas(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_encuesta_zonas(text, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.encuesta_zonas_por_token(_token text) RETURNS public.zonas_encuestas
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT * FROM public.zonas_encuestas
  WHERE length(_token) = 64 AND _token ~ '^[0-9a-f]{64}$' AND token_hash = encode(extensions.digest(_token, 'sha256'), 'hex') AND activa AND vence_at > now()
$$;
REVOKE ALL ON FUNCTION public.encuesta_zonas_por_token(text) FROM PUBLIC, anon, authenticated;

-- Público: título y pregunta de una encuesta activa (nada más).
CREATE OR REPLACE FUNCTION public.leer_encuesta_zonas(_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('titulo', e.titulo, 'pregunta', e.pregunta, 'vence_at', e.vence_at)
  FROM public.encuesta_zonas_por_token(_token) e WHERE e.id IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.leer_encuesta_zonas(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leer_encuesta_zonas(text) TO anon, authenticated;

-- Público: guarda (o reemplaza) la respuesta del chopper con esa cédula. Solo choppers activos o inactivos.
-- _zonas: [{ ciudad, lat, lng, radio_m, motivo, detalle }], de 1 a 30.
CREATE OR REPLACE FUNCTION public.responder_encuesta_zonas(_token text, _cedula text, _comentario text, _zonas jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.zonas_encuestas; ch public.choppers; rid uuid; n integer;
BEGIN
  e := public.encuesta_zonas_por_token(_token);
  IF e.id IS NULL THEN RAISE EXCEPTION 'encuesta_no_valida'; END IF;
  SELECT * INTO ch FROM public.choppers WHERE cedula = regexp_replace(coalesce(_cedula, ''), '[^0-9]', '', 'g') AND estado IN ('Activo', 'Inactivo');
  IF ch.id IS NULL THEN RAISE EXCEPTION 'cedula_no_encontrada'; END IF;
  IF jsonb_typeof(_zonas) IS DISTINCT FROM 'array' OR jsonb_array_length(_zonas) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'zonas_no_validas'; END IF;
  INSERT INTO public.zonas_respuestas (encuesta_id, chopper_id, comentario) VALUES (e.id, ch.id, left(trim(coalesce(_comentario, '')), 1000))
  ON CONFLICT (encuesta_id, chopper_id) DO UPDATE SET comentario = EXCLUDED.comentario, updated_at = now()
  RETURNING id INTO rid;
  DELETE FROM public.zonas_marcadas WHERE respuesta_id = rid;
  INSERT INTO public.zonas_marcadas (respuesta_id, ciudad, lat, lng, radio_m, motivo, detalle)
  SELECT rid, z.ciudad, round(z.lat, 6), round(z.lng, 6), z.radio_m, z.motivo, left(trim(coalesce(z.detalle, '')), 500)
  FROM jsonb_to_recordset(_zonas) AS z(ciudad text, lat numeric, lng numeric, radio_m integer, motivo text, detalle text);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('nombre', split_part(trim(ch.nombre), ' ', 1), 'zonas', n);
END $$;
REVOKE ALL ON FUNCTION public.responder_encuesta_zonas(text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.responder_encuesta_zonas(text, text, text, jsonb) TO anon, authenticated;

-- Para el personal: cada zona marcada con quién la marcó.
CREATE VIEW public.zonas_reportadas WITH (security_invoker = true) AS
SELECT z.id, r.encuesta_id, e.titulo AS encuesta, z.ciudad, z.lat, z.lng, z.radio_m, z.motivo, z.detalle, r.comentario,
  r.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.flota, r.updated_at AS respondido_at
FROM public.zonas_marcadas z
JOIN public.zonas_respuestas r ON r.id = z.respuesta_id
JOIN public.zonas_encuestas e ON e.id = r.encuesta_id
JOIN public.choppers c ON c.id = r.chopper_id;
GRANT SELECT ON public.zonas_reportadas TO authenticated;
