-- Investigación de clientes: por qué los usuarios registrados no han comprado.
-- El staff carga la lista de clientes (JSON o CSV de la app), les escribe por WhatsApp con un enlace personal
-- (/encuesta-cliente/<token>) y ve en un dashboard el % de cada motivo y de lo que les falta para usar la app.
-- Sin acceso anónimo a las tablas: el público solo lee el primer nombre del cliente de ese enlace y guarda su
-- respuesta con funciones validadas. Las opciones de la encuesta viven en src/lib/investigacion-clientes.ts y en los
-- CHECK de esta migración (deben coincidir). Los cálculos del dashboard viven en las vistas de abajo.

-- ============ Clientes ============
CREATE TABLE public.clientes_investigacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_externo text UNIQUE CHECK (id_externo IS NULL OR (id_externo = trim(id_externo) AND length(id_externo) BETWEEN 1 AND 100)),
  nombre text NOT NULL DEFAULT '' CHECK (length(nombre) <= 200),
  -- Solo dígitos, en formato internacional (58414…), igual que numeroWhatsApp() del panel.
  telefono text UNIQUE CHECK (telefono IS NULL OR telefono ~ '^[0-9]{10,15}$'),
  email text CHECK (email IS NULL OR length(email) <= 200),
  zona text CHECK (zona IS NULL OR length(zona) <= 120),
  registrado_at date,
  ultima_compra_at date,
  -- Pedidos hechos según el archivo; vacío = no vino en el archivo (cuenta como sin compras).
  pedidos integer CHECK (pedidos IS NULL OR pedidos >= 0),
  -- Columnas del archivo que no tienen campo propio.
  datos jsonb NOT NULL DEFAULT '{}'::jsonb,
  origen text NOT NULL DEFAULT 'manual' CHECK (origen IN ('json', 'csv', 'manual')),
  token_encuesta uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  contactos integer NOT NULL DEFAULT 0 CHECK (contactos >= 0),
  contactado_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT clientes_investigacion_identificado CHECK (id_externo IS NOT NULL OR telefono IS NOT NULL)
);
COMMENT ON TABLE public.clientes_investigacion IS 'Clientes de la app cargados por JSON/CSV para la investigación de por qué no compran.';
COMMENT ON COLUMN public.clientes_investigacion.token_encuesta IS 'Clave del enlace público /encuesta-cliente/<token> (cambiarla invalida el anterior).';
GRANT SELECT, INSERT, DELETE ON public.clientes_investigacion TO authenticated;
GRANT UPDATE (id_externo, nombre, telefono, email, zona, registrado_at, ultima_compra_at, pedidos, datos, origen, token_encuesta) ON public.clientes_investigacion TO authenticated;
GRANT ALL ON public.clientes_investigacion TO service_role;
ALTER TABLE public.clientes_investigacion ENABLE ROW LEVEL SECURITY;
CREATE POLICY clientes_investigacion_read ON public.clientes_investigacion FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY clientes_investigacion_create ON public.clientes_investigacion FOR INSERT TO authenticated WITH CHECK ((SELECT public.es_staff()));
CREATE POLICY clientes_investigacion_edit ON public.clientes_investigacion FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));
CREATE POLICY clientes_investigacion_delete ON public.clientes_investigacion FOR DELETE TO authenticated USING ((SELECT public.es_staff()));
CREATE TRIGGER clientes_investigacion_updated BEFORE UPDATE ON public.clientes_investigacion FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ Respuestas (una por cliente; si responde de nuevo, se reemplaza) ============
CREATE TABLE public.clientes_respuestas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL UNIQUE REFERENCES public.clientes_investigacion(id) ON DELETE CASCADE,
  motivo text NOT NULL CHECK (motivo IN (
    'No sé bien cómo funciona', 'Precios altos', 'Costo del delivery', 'No encontré lo que busco',
    'No hay cobertura en mi zona', 'Problemas para registrarme o pagar', 'Métodos de pago que no me sirven',
    'No confío / prefiero comprar en persona', 'Tiempos de entrega', 'Uso otra app', 'No lo he necesitado', 'Otro')),
  faltantes text[] NOT NULL CHECK (cardinality(faltantes) BETWEEN 1 AND 3 AND faltantes <@ ARRAY[
    'Cupón o descuento en la primera compra', 'Envío gratis', 'Más comercios o productos', 'Cobertura en mi zona',
    'Más métodos de pago', 'Saber cómo funciona la app', 'Entregas más rápidas', 'Atención por WhatsApp',
    'Nada, pronto compraré', 'Otro']::text[]),
  -- ¿Qué tan probable es que compre en el próximo mes? 1 (nada) a 5 (muy probable).
  intencion smallint NOT NULL CHECK (intencion BETWEEN 1 AND 5),
  comentario text NOT NULL DEFAULT '' CHECK (length(comentario) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.clientes_respuestas TO authenticated;
GRANT ALL ON public.clientes_respuestas TO service_role;
ALTER TABLE public.clientes_respuestas ENABLE ROW LEVEL SECURITY;
CREATE POLICY clientes_respuestas_read ON public.clientes_respuestas FOR SELECT TO authenticated USING ((SELECT public.es_staff()));

-- ============ Teléfono normalizado (misma regla que numeroWhatsApp en src/lib/whatsapp.ts) ============
CREATE OR REPLACE FUNCTION public.telefono_whatsapp(_t text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE d text := regexp_replace(coalesce(_t, ''), '[^0-9]', '', 'g');
BEGIN
  IF d LIKE '00%' THEN d := substr(d, 3); END IF;
  IF length(d) = 11 AND d LIKE '0%' THEN d := '58' || substr(d, 2);
  ELSIF length(d) = 10 AND d LIKE '4%' THEN d := '58' || d; END IF;
  RETURN CASE WHEN length(d) BETWEEN 10 AND 15 THEN d END;
END $$;

-- Fecha tolerante: AAAA-MM-DD (o con hora) o DD/MM/AAAA; cualquier otra cosa queda vacía.
CREATE OR REPLACE FUNCTION public.fecha_o_nula(_t text) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE t text := trim(coalesce(_t, ''));
BEGIN
  IF t ~ '^\d{4}-\d{2}-\d{2}' THEN RETURN substr(t, 1, 10)::date; END IF;
  IF t ~ '^\d{1,2}/\d{1,2}/\d{4}$' THEN RETURN to_date(t, 'DD/MM/YYYY'); END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

-- ============ Importación (JSON o CSV ya convertido a filas por el panel) ============
-- _filas: [{ id_externo, nombre, telefono, email, zona, registrado_at, ultima_compra_at, pedidos, datos }].
-- Se busca el cliente por id_externo y, si no, por teléfono. Los campos ausentes o vacíos no sobrescriben lo guardado;
-- «datos» se combina. Filas sin id ni teléfono válido se omiten; las repetidas del archivo las quita antes el panel. Corre con los permisos de quien importa (RLS).
CREATE OR REPLACE FUNCTION public.importar_clientes(_filas jsonb, _origen text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE f jsonb; ext text; tel text; existente uuid; nuevos int := 0; actualizados int := 0; omitidos int := 0; ped integer;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _origen NOT IN ('json', 'csv', 'manual') THEN RAISE EXCEPTION 'Origen no válido'; END IF;
  IF jsonb_typeof(_filas) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'El archivo debe traer una lista de clientes'; END IF;
  IF jsonb_array_length(_filas) > 20000 THEN RAISE EXCEPTION 'Máximo 20.000 clientes por archivo'; END IF;
  FOR f IN SELECT * FROM jsonb_array_elements(_filas) LOOP
    IF jsonb_typeof(f) IS DISTINCT FROM 'object' THEN omitidos := omitidos + 1; CONTINUE; END IF;
    ext := nullif(trim(left(trim(f->>'id_externo'), 100)), '');
    tel := public.telefono_whatsapp(f->>'telefono');
    IF ext IS NULL AND tel IS NULL THEN omitidos := omitidos + 1; CONTINUE; END IF;
    ped := CASE WHEN (f->>'pedidos') ~ '^\s*[0-9]{1,9}\s*$' THEN trim(f->>'pedidos')::integer END;
    existente := NULL;
    IF ext IS NOT NULL THEN SELECT id INTO existente FROM public.clientes_investigacion WHERE id_externo = ext; END IF;
    IF existente IS NULL AND tel IS NOT NULL THEN SELECT id INTO existente FROM public.clientes_investigacion WHERE telefono = tel; END IF;
    IF existente IS NULL THEN
      INSERT INTO public.clientes_investigacion (id_externo, nombre, telefono, email, zona, registrado_at, ultima_compra_at, pedidos, datos, origen)
      VALUES (ext, left(trim(coalesce(f->>'nombre', '')), 200), tel, nullif(left(trim(f->>'email'), 200), ''), nullif(left(trim(f->>'zona'), 120), ''),
        public.fecha_o_nula(f->>'registrado_at'), public.fecha_o_nula(f->>'ultima_compra_at'), ped,
        CASE WHEN jsonb_typeof(f->'datos') = 'object' THEN f->'datos' ELSE '{}'::jsonb END, _origen);
      nuevos := nuevos + 1;
    ELSE
      -- Si el teléfono nuevo ya es de otro cliente, se conserva el guardado (no se mezclan clientes).
      UPDATE public.clientes_investigacion c SET
        id_externo = coalesce(c.id_externo, ext),
        nombre = coalesce(nullif(left(trim(f->>'nombre'), 200), ''), c.nombre),
        telefono = CASE WHEN tel IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clientes_investigacion o WHERE o.telefono = tel AND o.id <> c.id) THEN tel ELSE c.telefono END,
        email = coalesce(nullif(left(trim(f->>'email'), 200), ''), c.email),
        zona = coalesce(nullif(left(trim(f->>'zona'), 120), ''), c.zona),
        registrado_at = coalesce(public.fecha_o_nula(f->>'registrado_at'), c.registrado_at),
        ultima_compra_at = coalesce(public.fecha_o_nula(f->>'ultima_compra_at'), c.ultima_compra_at),
        pedidos = coalesce(ped, c.pedidos),
        datos = c.datos || CASE WHEN jsonb_typeof(f->'datos') = 'object' THEN f->'datos' ELSE '{}'::jsonb END
      WHERE c.id = existente;
      actualizados := actualizados + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('nuevos', nuevos, 'actualizados', actualizados, 'omitidos', omitidos);
END $$;
REVOKE EXECUTE ON FUNCTION public.importar_clientes(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_clientes(jsonb, text) TO authenticated;

-- Vista previa exacta: corre la importación y la deshace (misma regla que la importación real).
CREATE OR REPLACE FUNCTION public.simular_importacion_clientes(_filas jsonb, _origen text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  BEGIN
    r := public.importar_clientes(_filas, _origen);
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = r::text;
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    RETURN SQLERRM::jsonb;
  END;
END $$;
REVOKE EXECUTE ON FUNCTION public.simular_importacion_clientes(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simular_importacion_clientes(jsonb, text) TO authenticated;

-- Registra que se le escribió por WhatsApp (cuántas veces y la última).
CREATE OR REPLACE FUNCTION public.marcar_cliente_contactado(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
  UPDATE public.clientes_investigacion SET contactos = contactos + 1, contactado_at = now() WHERE id = _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.marcar_cliente_contactado(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_cliente_contactado(uuid) TO authenticated;

-- ============ Encuesta pública ============
CREATE OR REPLACE FUNCTION public.cliente_por_token_encuesta(_token text) RETURNS public.clientes_investigacion
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.clientes_investigacion
  WHERE token_encuesta = CASE WHEN _token ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN _token::uuid END
$$;
REVOKE ALL ON FUNCTION public.cliente_por_token_encuesta(text) FROM PUBLIC, anon, authenticated;

-- Público: primer nombre del cliente y si ya respondió (nada más).
CREATE OR REPLACE FUNCTION public.leer_encuesta_cliente(_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('nombre', split_part(trim(c.nombre), ' ', 1),
    'respondida', EXISTS (SELECT 1 FROM public.clientes_respuestas r WHERE r.cliente_id = c.id))
  FROM public.cliente_por_token_encuesta(_token) c WHERE c.id IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.leer_encuesta_cliente(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leer_encuesta_cliente(text) TO anon, authenticated;

-- Público: guarda (o reemplaza) la respuesta del cliente de ese enlace. Las opciones las validan los CHECK.
CREATE OR REPLACE FUNCTION public.responder_encuesta_cliente(_token text, _motivo text, _faltantes text[], _intencion integer, _comentario text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.clientes_investigacion;
BEGIN
  c := public.cliente_por_token_encuesta(_token);
  IF c.id IS NULL THEN RAISE EXCEPTION 'encuesta_no_valida'; END IF;
  INSERT INTO public.clientes_respuestas (cliente_id, motivo, faltantes, intencion, comentario)
  VALUES (c.id, _motivo, (SELECT array_agg(DISTINCT x) FROM unnest(_faltantes) x), _intencion, left(trim(coalesce(_comentario, '')), 1000))
  ON CONFLICT (cliente_id) DO UPDATE SET motivo = EXCLUDED.motivo, faltantes = EXCLUDED.faltantes, intencion = EXCLUDED.intencion,
    comentario = EXCLUDED.comentario, updated_at = now();
  RETURN jsonb_build_object('nombre', split_part(trim(c.nombre), ' ', 1));
END $$;
REVOKE ALL ON FUNCTION public.responder_encuesta_cliente(text, text, text[], integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.responder_encuesta_cliente(text, text, text[], integer, text) TO anon, authenticated;

-- ============ Vistas del panel ============
-- Cada cliente con su estado en la investigación y su respuesta (si la hay).
CREATE VIEW public.clientes_investigacion_estado WITH (security_invoker = true) AS
SELECT c.id, c.id_externo, c.nombre, c.telefono, c.email, c.zona, c.registrado_at, c.ultima_compra_at, c.pedidos, c.datos, c.origen,
  c.token_encuesta, c.contactos, c.contactado_at, c.created_at,
  coalesce(c.pedidos, 0) = 0 AS sin_compras,
  CASE WHEN r.id IS NOT NULL THEN 'Respondió' WHEN c.contactos > 0 THEN 'Contactado' ELSE 'Sin contactar' END AS estado,
  r.motivo, r.faltantes, r.intencion, r.comentario, r.updated_at AS respondido_at
FROM public.clientes_investigacion c
LEFT JOIN public.clientes_respuestas r ON r.cliente_id = c.id;
GRANT SELECT ON public.clientes_investigacion_estado TO authenticated;

-- Embudo y totales del dashboard.
CREATE VIEW public.investigacion_clientes_resumen WITH (security_invoker = true) AS
SELECT count(*)::int AS clientes,
  count(*) FILTER (WHERE coalesce(c.pedidos, 0) = 0)::int AS sin_compras,
  count(*) FILTER (WHERE c.contactos > 0 OR r.id IS NOT NULL)::int AS contactados,
  count(r.id)::int AS respuestas,
  round(100.0 * count(r.id) / nullif(count(*) FILTER (WHERE c.contactos > 0 OR r.id IS NOT NULL), 0), 1) AS tasa_respuesta,
  round(avg(r.intencion), 2) AS intencion_promedio,
  round(100.0 * count(*) FILTER (WHERE r.intencion >= 4) / nullif(count(r.id), 0), 1) AS pct_intencion_alta
FROM public.clientes_investigacion c
LEFT JOIN public.clientes_respuestas r ON r.cliente_id = c.id;
GRANT SELECT ON public.investigacion_clientes_resumen TO authenticated;

-- % de cada motivo principal (sobre el total de respuestas).
CREATE VIEW public.investigacion_clientes_motivos WITH (security_invoker = true) AS
SELECT r.motivo, count(*)::int AS respuestas,
  round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct,
  round(avg(r.intencion), 2) AS intencion_promedio
FROM public.clientes_respuestas r
GROUP BY r.motivo;
GRANT SELECT ON public.investigacion_clientes_motivos TO authenticated;

-- % de clientes que marcó cada cosa que le falta (cada uno puede marcar hasta 3).
CREATE VIEW public.investigacion_clientes_faltantes WITH (security_invoker = true) AS
SELECT f.faltante, count(*)::int AS menciones,
  round(100.0 * count(*) / nullif((SELECT count(*) FROM public.clientes_respuestas), 0), 1) AS pct
FROM public.clientes_respuestas r
CROSS JOIN LATERAL unnest(r.faltantes) AS f(faltante)
GROUP BY f.faltante;
GRANT SELECT ON public.investigacion_clientes_faltantes TO authenticated;

-- ============ Plantilla de WhatsApp ============
-- La lista de claves permitidas la cambian varias migraciones: se reconstruye con las que ya existen más la nueva.
DO $$ DECLARE claves text; BEGIN
  SELECT string_agg(quote_literal(clave), ',') INTO claves
  FROM (SELECT DISTINCT clave FROM public.whatsapp_plantillas UNION SELECT 'encuesta_cliente') x;
  ALTER TABLE public.whatsapp_plantillas DROP CONSTRAINT IF EXISTS whatsapp_plantillas_clave_check;
  EXECUTE format('ALTER TABLE public.whatsapp_plantillas ADD CONSTRAINT whatsapp_plantillas_clave_check CHECK (clave IN (%s))', claves);
END $$;
INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
  ('encuesta_cliente', E'Hola {nombre}, te escribimos de {empresa}. Vimos que te registraste en la app pero todavía no has hecho tu primera compra.\n\n¿Nos ayudas con 3 preguntas rápidas (menos de 1 minuto)? Queremos saber qué te falta para usar Choppi:\n{enlace}\n\n¡Gracias por tu tiempo!\n{firma}')
ON CONFLICT (clave) DO NOTHING;
