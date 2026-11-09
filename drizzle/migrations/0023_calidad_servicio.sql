-- Calidad del servicio.
--   · Incidencias (Anexo G): la tabla de siempre pasa a faltas con tipo de un catálogo editable, gravedad
--     Leve / Grave / Muy grave, consecuencia aplicada, responsable y estado Abierta / Cerrada. Los tipos de antes
--     (accidente, salud…) quedan como no disciplinarios. La consecuencia se sugiere con la escalera configurada
--     según las faltas del chopper de la misma gravedad en los últimos 90 días.
--   · Casos de calificación baja: calificación ≤ 3 o comentario con palabras clave (ajustes_operacion).
--   · Motivos de reasignación y de cancelación (catálogo propio) en el pedido; reporte por chopper que soltó.
--   · Temas de los comentarios: automáticos por palabras clave (temas_comentario), corregibles en el pedido.
--   · Meta personal de Score, plan de mejora y reconocimiento mensual G10.
-- Nada cuenta pedidos de prueba.

CREATE OR REPLACE FUNCTION public.normalizar_texto(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT translate(lower(coalesce(_t, '')), 'áéíóúüñàèìòù', 'aeiouunaeiou')
$$;
-- Palabras de la lista que aparecen en el texto como palabra o frase completa (sin tildes ni mayúsculas).
CREATE OR REPLACE FUNCTION public.palabras_en(_texto text, _palabras text[]) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(array_agg(p ORDER BY p), '{}') FROM unnest(_palabras) p
  WHERE trim(p) <> '' AND public.normalizar_texto(_texto) ~ ('\m' || regexp_replace(public.normalizar_texto(trim(p)), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '\M')
$$;

-- ============ Incidencias (Anexo G) ============
CREATE TABLE public.tipos_incidencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL UNIQUE CHECK (length(trim(nombre)) BETWEEN 2 AND 80),
  descripcion text NOT NULL DEFAULT '' CHECK (length(descripcion) <= 300),
  disciplinaria boolean NOT NULL DEFAULT true,
  gravedad text NOT NULL DEFAULT 'Leve' CHECK (gravedad IN ('Leve', 'Grave', 'Muy grave')),
  activo boolean NOT NULL DEFAULT true,
  orden smallint NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.tipos_incidencia IS 'Tipos de incidencia. Las disciplinarias (faltas del Anexo G) llevan consecuencia escalonada; las demás (accidente, salud…) no.';
INSERT INTO public.tipos_incidencia (nombre, descripcion, disciplinaria, gravedad, orden) VALUES
  ('Tardanza no justificada', 'Etapa del pedido sobre el máximo marcada «No justificado».', true, 'Leve', 1),
  ('Retraso al inicio del turno', 'Llega tarde a su turno sin aviso.', true, 'Leve', 2),
  ('No responde a Soporte', 'No contesta llamadas o mensajes durante el turno.', true, 'Leve', 3),
  ('Uniforme o bolso incompleto', 'Trabaja sin camisa, chaqueta o bolso de Choppi.', true, 'Leve', 4),
  ('Faltante por descuido', 'Producto olvidado, dañado o mal entregado por descuido.', true, 'Grave', 5),
  ('Ausencia sin aviso', 'No se presenta a su turno sin avisar.', true, 'Grave', 6),
  ('Maltrato a cliente o comercio', 'Trato irrespetuoso o agresivo.', true, 'Muy grave', 7),
  ('Abandono del pedido', 'Deja un pedido en curso sin entregarlo ni avisar.', true, 'Muy grave', 8),
  ('Ausencia o retraso', 'Registro anterior a la escalera del Anexo G.', true, 'Leve', 20),
  ('Accidente', '', false, 'Grave', 30),
  ('Falla del vehículo', '', false, 'Leve', 31),
  ('Robo o pérdida', '', false, 'Grave', 32),
  ('Problema con cliente', '', false, 'Leve', 33),
  ('Problema en comercio', '', false, 'Leve', 34),
  ('Salud', '', false, 'Leve', 35),
  ('Otro', '', false, 'Leve', 99);

-- Escalera de consecuencias: la n.ª falta de una gravedad en 90 días. Más allá de la última definida, se repite la última.
CREATE TABLE public.consecuencias_incidencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gravedad text NOT NULL CHECK (gravedad IN ('Leve', 'Grave', 'Muy grave')),
  ocurrencia smallint NOT NULL CHECK (ocurrencia BETWEEN 1 AND 10),
  consecuencia text NOT NULL CHECK (length(trim(consecuencia)) BETWEEN 2 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gravedad, ocurrencia)
);
INSERT INTO public.consecuencias_incidencia (gravedad, ocurrencia, consecuencia) VALUES
  ('Leve', 1, 'Llamado de atención verbal'), ('Leve', 2, 'Amonestación escrita'), ('Leve', 3, 'Suspensión de 1 día'),
  ('Grave', 1, 'Amonestación escrita'), ('Grave', 2, 'Suspensión de 3 días'), ('Grave', 3, 'Revisión de continuidad'),
  ('Muy grave', 1, 'Suspensión y revisión de continuidad'), ('Muy grave', 2, 'Desvinculación');

ALTER TABLE public.incidencias DROP CONSTRAINT incidencias_tipo_check;
ALTER TABLE public.incidencias ADD CONSTRAINT incidencias_tipo_fkey FOREIGN KEY (tipo) REFERENCES public.tipos_incidencia(nombre) ON UPDATE CASCADE;
ALTER TABLE public.incidencias DROP CONSTRAINT incidencias_gravedad_check;
UPDATE public.incidencias SET gravedad = CASE gravedad WHEN 'Baja' THEN 'Leve' WHEN 'Media' THEN 'Grave' ELSE 'Muy grave' END;
ALTER TABLE public.incidencias ALTER COLUMN gravedad SET DEFAULT 'Leve';
ALTER TABLE public.incidencias ADD CONSTRAINT incidencias_gravedad_check CHECK (gravedad IN ('Leve', 'Grave', 'Muy grave'));
ALTER TABLE public.incidencias DROP CONSTRAINT incidencia_resolucion;
ALTER TABLE public.incidencias DROP CONSTRAINT incidencias_estado_check;
UPDATE public.incidencias SET estado = CASE WHEN estado = 'Resuelta' THEN 'Cerrada' ELSE 'Abierta' END;
ALTER TABLE public.incidencias ADD CONSTRAINT incidencias_estado_check CHECK (estado IN ('Abierta', 'Cerrada'));
ALTER TABLE public.incidencias ADD CONSTRAINT incidencia_resolucion CHECK (estado <> 'Cerrada' OR length(trim(resolucion)) > 0);
ALTER TABLE public.incidencias
  ADD COLUMN pedido_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN consecuencia text NOT NULL DEFAULT '' CHECK (length(consecuencia) <= 200),
  ADD COLUMN responsable uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN justificacion_id uuid UNIQUE REFERENCES public.justificaciones(id) ON DELETE SET NULL;
UPDATE public.incidencias i SET pedido_id = o.id FROM public.orders o WHERE o.codigo_pedido = i.codigo_pedido;
COMMENT ON COLUMN public.incidencias.resolucion IS 'Nota de cierre (obligatoria al cerrar).';
COMMENT ON COLUMN public.incidencias.resuelta_at IS 'Fecha de cierre.';

-- Chopper y autor fijos; el pedido se guarda por id y por código; cerrar fija la fecha de cierre.
CREATE OR REPLACE FUNCTION public.guard_incidencias() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.pedido_id IS NOT NULL THEN
    NEW.codigo_pedido := (SELECT codigo_pedido FROM public.orders WHERE id = NEW.pedido_id);
  ELSE
    NEW.codigo_pedido := nullif(trim(coalesce(NEW.codigo_pedido,'')),'');
    IF NEW.codigo_pedido IS NOT NULL THEN NEW.pedido_id := (SELECT id FROM public.orders WHERE codigo_pedido = NEW.codigo_pedido); END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.chopper_id IS DISTINCT FROM OLD.chopper_id OR NEW.registrado_por IS DISTINCT FROM OLD.registrado_por) THEN
    RAISE EXCEPTION 'No se puede cambiar el chopper ni el autor de una incidencia';
  END IF;
  IF NEW.estado = 'Cerrada' THEN
    NEW.resuelta_at := coalesce(CASE WHEN TG_OP = 'UPDATE' AND OLD.estado = 'Cerrada' THEN OLD.resuelta_at END, now());
  ELSE
    NEW.resuelta_at := NULL;
  END IF;
  RETURN NEW;
END $$;

-- Consecuencia sugerida: la de la n.ª falta disciplinaria de esa gravedad del chopper en los 90 días anteriores a la fecha.
CREATE OR REPLACE FUNCTION public.sugerir_consecuencia(_chopper uuid, _gravedad text, _fecha timestamptz DEFAULT now(), _excluir uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH previas AS (
    SELECT count(*)::int AS n FROM public.incidencias i JOIN public.tipos_incidencia t ON t.nombre = i.tipo
    WHERE i.chopper_id = _chopper AND t.disciplinaria AND i.gravedad = _gravedad AND i.id IS DISTINCT FROM _excluir
      AND i.ocurrido_at > _fecha - interval '90 days' AND i.ocurrido_at <= _fecha
  )
  SELECT jsonb_build_object('previas', p.n, 'ocurrencia', p.n + 1,
    'consecuencia', (SELECT c.consecuencia FROM public.consecuencias_incidencia c WHERE c.gravedad = _gravedad AND c.ocurrencia <= p.n + 1 ORDER BY c.ocurrencia DESC LIMIT 1))
  FROM previas p
$$;
GRANT EXECUTE ON FUNCTION public.sugerir_consecuencia(uuid, text, timestamptz, uuid) TO authenticated;

CREATE VIEW public.incidencias_detalle WITH (security_invoker = true) AS
SELECT i.*, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, t.disciplinaria, r.nombre AS responsable_nombre, a.nombre AS registrado_por_nombre
FROM public.incidencias i
JOIN public.choppers c ON c.id = i.chopper_id
LEFT JOIN public.tipos_incidencia t ON t.nombre = i.tipo
LEFT JOIN public.profiles r ON r.id = i.responsable
LEFT JOIN public.profiles a ON a.id = i.registrado_por;
GRANT SELECT ON public.incidencias_detalle TO authenticated;

-- ============ Catálogos editables ============
CREATE TABLE public.motivos_pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('reasignacion', 'cancelacion')),
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 2 AND 80),
  activo boolean NOT NULL DEFAULT true,
  orden smallint NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, nombre)
);
INSERT INTO public.motivos_pedido (tipo, nombre, orden) VALUES
  ('reasignacion', 'Chopper no responde', 1), ('reasignacion', 'Chopper lejos', 2), ('reasignacion', 'Chopper pidió cambio', 3),
  ('reasignacion', 'Ajuste de soporte', 4), ('reasignacion', 'Otro', 99),
  ('cancelacion', 'Cliente canceló', 1), ('cancelacion', 'Pago no validado', 2), ('cancelacion', 'Sin stock en el comercio', 3),
  ('cancelacion', 'Comercio cerrado', 4), ('cancelacion', 'Sin chopper disponible', 5), ('cancelacion', 'Otro', 99);

-- Temas de los comentarios: palabras clave por tema (sin tildes ni mayúsculas). Sin coincidencias, el tema es «Otro».
CREATE TABLE public.temas_comentario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tema text NOT NULL UNIQUE CHECK (length(trim(tema)) BETWEEN 2 AND 40),
  palabras text[] NOT NULL DEFAULT '{}',
  orden smallint NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.temas_comentario (tema, palabras, orden) VALUES
  ('Atención', ARRAY['amable','atento','atenta','grosero','grosera','trato','educado','educada','actitud','respetuoso','simpatico','simpatica','antipatico','servicial'], 1),
  ('Rapidez', ARRAY['rapido','rapida','rapidez','tarde','demora','demoro','tardo','lento','lenta','puntual','a tiempo','espera','esperar'], 2),
  ('Faltantes', ARRAY['falto','faltaron','faltante','faltantes','incompleto','incompleta','no llego','nunca llego','olvido','olvidaron','sin el','sin la'], 3),
  ('Calidad del producto', ARRAY['danado','danada','roto','rota','vencido','vencida','derramado','aplastado','mal estado','calidad','frio','caliente','podrido'], 4),
  ('Dirección', ARRAY['direccion','ubicacion','no encontro','perdido','perdio','equivocada','equivocado','mapa','gps'], 5);

-- Temas de un comentario por sus palabras clave; con texto y sin coincidencias, «Otro».
CREATE OR REPLACE FUNCTION public.clasificar_comentario(_texto text) RETURNS text[] LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN trim(coalesce(_texto, '')) = '' THEN '{}'::text[]
    ELSE coalesce((SELECT array_agg(t.tema ORDER BY t.orden) FROM public.temas_comentario t WHERE cardinality(public.palabras_en(_texto, t.palabras)) > 0), '{Otro}') END
$$;
GRANT EXECUTE ON FUNCTION public.clasificar_comentario(text) TO authenticated;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['tipos_incidencia','consecuencias_incidencia','motivos_pedido','temas_comentario'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT public.es_staff()))', t || '_read', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), ''admin''))', t || '_create', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), ''admin'')) WITH CHECK (public.has_role(auth.uid(), ''admin''))', t || '_edit', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_role(auth.uid(), ''admin''))', t || '_remove', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', t || '_updated', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_trigger(%L)', t || '_audit', t, t);
  END LOOP;
END $$;
-- Los tipos en uso no se borran (la incidencia los referencia): se desactivan.

-- ============ Pedido: motivos y temas ============
ALTER TABLE public.orders
  ADD COLUMN motivo_reasignacion text CHECK (length(motivo_reasignacion) <= 80),
  ADD COLUMN motivo_cancelacion_catalogo text CHECK (length(motivo_cancelacion_catalogo) <= 80),
  ADD COLUMN temas_comentario text[];
COMMENT ON COLUMN public.orders.motivo_cancelacion IS 'Motivo de cancelación tal como viene del sistema de pedidos.';
COMMENT ON COLUMN public.orders.motivo_cancelacion_catalogo IS 'Motivo de cancelación del catálogo propio (motivos_pedido).';
COMMENT ON COLUMN public.orders.temas_comentario IS 'Temas del comentario corregidos a mano. Vacío (NULL) = automáticos por palabras clave.';
-- pedidos_reales fija sus columnas al crearse: se vuelve a crear para que incluya las nuevas (quedan al final).
CREATE OR REPLACE VIEW public.pedidos_reales WITH (security_invoker = true) AS SELECT * FROM public.orders WHERE NOT es_prueba;

-- Pedidos con comentario y sus temas (manuales o automáticos).
CREATE VIEW public.comentarios_temas WITH (security_invoker = true) AS
SELECT o.id, o.codigo_pedido, o.chopper_id, public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana,
  o.calificacion_cliente, o.comentario_cliente, o.comentarios_predefinidos,
  coalesce(o.temas_comentario, public.clasificar_comentario(concat_ws(' · ', o.comentario_cliente, o.comentarios_predefinidos))) AS temas,
  o.temas_comentario IS NOT NULL AS manual
FROM public.pedidos_reales o
WHERE trim(concat(o.comentario_cliente, o.comentarios_predefinidos)) <> '';
GRANT SELECT ON public.comentarios_temas TO authenticated;

-- Reasignaciones por el chopper que soltó el pedido, con el motivo del pedido.
CREATE VIEW public.reasignaciones_soltadas WITH (security_invoker = true) AS
SELECT a.order_id, o.codigo_pedido, o.comercio, a.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, c.flota,
  o.chopper_id AS nuevo_chopper_id, n.nombre AS nuevo_chopper_nombre,
  public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana, public.dia_pedido(o.creado_at, o.created_at) AS dia,
  coalesce(a.hasta, o.asignado_at) AS soltado_at, coalesce(o.motivo_reasignacion, 'Sin motivo') AS motivo
FROM public.pedido_asignaciones a
JOIN public.pedidos_reales o ON o.id = a.order_id
JOIN public.choppers c ON c.id = a.chopper_id
LEFT JOIN public.choppers n ON n.id = o.chopper_id
WHERE NOT a.actual AND a.chopper_id IS DISTINCT FROM o.chopper_id;
GRANT SELECT ON public.reasignaciones_soltadas TO authenticated;

-- ============ Casos de calificación baja ============
ALTER TABLE public.ajustes_operacion
  ADD COLUMN palabras_alerta text[] NOT NULL DEFAULT ARRAY['nunca llegó','faltó','tarde','mal','incompleto','dañado'];
COMMENT ON COLUMN public.ajustes_operacion.palabras_alerta IS 'Palabras o frases del comentario que abren un caso de calificación baja (sin importar tildes ni mayúsculas).';

CREATE TABLE public.casos_calificacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  motivo text NOT NULL,
  estado text NOT NULL DEFAULT 'Abierto' CHECK (estado IN ('Abierto', 'Cerrado')),
  responsable uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  nota_cierre text NOT NULL DEFAULT '' CHECK (length(nota_cierre) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  cerrado_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT casos_calificacion_cierre CHECK (estado <> 'Cerrado' OR length(trim(nota_cierre)) > 0)
);
CREATE INDEX idx_casos_calificacion_estado ON public.casos_calificacion (estado, created_at DESC);
CREATE OR REPLACE FUNCTION public.guard_casos_calificacion() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN NEW.pedido_id := OLD.pedido_id; NEW.motivo := OLD.motivo; NEW.created_at := OLD.created_at; END IF;
  NEW.cerrado_at := CASE WHEN NEW.estado = 'Cerrado' THEN coalesce(CASE WHEN TG_OP = 'UPDATE' AND OLD.estado = 'Cerrado' THEN OLD.cerrado_at END, now()) END;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_casos_calificacion() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER casos_calificacion_guard BEFORE INSERT OR UPDATE ON public.casos_calificacion FOR EACH ROW EXECUTE FUNCTION public.guard_casos_calificacion();
CREATE TRIGGER casos_calificacion_audit AFTER UPDATE ON public.casos_calificacion FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('casos_calificacion');
GRANT SELECT, UPDATE ON public.casos_calificacion TO authenticated;
GRANT ALL ON public.casos_calificacion TO service_role;
ALTER TABLE public.casos_calificacion ENABLE ROW LEVEL SECURITY;
CREATE POLICY casos_calificacion_read ON public.casos_calificacion FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY casos_calificacion_edit ON public.casos_calificacion FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));

-- Abre los casos que faltan para los pedidos indicados (o los creados desde una fecha).
CREATE OR REPLACE FUNCTION public.abrir_casos_calificacion(_pedidos uuid[], _desde date DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; palabras text[];
BEGIN
  SELECT palabras_alerta INTO palabras FROM public.ajustes_operacion;
  INSERT INTO public.casos_calificacion (pedido_id, motivo)
  SELECT o.id, array_to_string(array_remove(ARRAY[
      CASE WHEN o.calificacion_cliente <= 3 THEN 'Calificación ' || o.calificacion_cliente END,
      CASE WHEN cardinality(k.p) > 0 THEN 'Comentario: ' || array_to_string(k.p, ', ') END], NULL), ' · ')
  FROM public.pedidos_reales o
  CROSS JOIN LATERAL (SELECT public.palabras_en(concat_ws(' · ', o.comentario_cliente, o.comentarios_predefinidos), coalesce(palabras, '{}')) AS p) k
  WHERE (o.id = ANY(_pedidos) OR (_desde IS NOT NULL AND public.dia_pedido(o.creado_at, o.created_at) >= _desde))
    AND (o.calificacion_cliente <= 3 OR cardinality(k.p) > 0)
  ON CONFLICT (pedido_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.abrir_casos_calificacion(uuid[], date) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.casos_por_pedidos() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.abrir_casos_calificacion(ARRAY(SELECT id FROM nuevos WHERE calificacion_cliente IS NOT NULL OR comentario_cliente IS NOT NULL OR comentarios_predefinidos IS NOT NULL));
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.casos_por_pedidos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_casos_insert AFTER INSERT ON public.orders REFERENCING NEW TABLE AS nuevos FOR EACH STATEMENT EXECUTE FUNCTION public.casos_por_pedidos();
CREATE TRIGGER orders_casos_update AFTER UPDATE ON public.orders REFERENCING NEW TABLE AS nuevos FOR EACH STATEMENT EXECUTE FUNCTION public.casos_por_pedidos();
-- Casos de los pedidos de los últimos 30 días (lo más viejo no se abre como pendiente).
SELECT public.abrir_casos_calificacion('{}', (now() AT TIME ZONE 'America/Caracas')::date - 30);

CREATE VIEW public.casos_calificacion_detalle WITH (security_invoker = true) AS
SELECT k.*, o.codigo_pedido, o.comercio, coalesce(o.creado_at, o.created_at) AS pedido_at, o.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo,
  o.calificacion_cliente, o.comentario_cliente, o.comentarios_predefinidos, r.nombre AS responsable_nombre,
  public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana
FROM public.casos_calificacion k
JOIN public.pedidos_reales o ON o.id = k.pedido_id
LEFT JOIN public.choppers c ON c.id = o.chopper_id
LEFT JOIN public.profiles r ON r.id = k.responsable;
GRANT SELECT ON public.casos_calificacion_detalle TO authenticated;

-- ============ Score: meta personal, plan de mejora y reconocimiento G10 ============
ALTER TABLE public.choppers ADD COLUMN meta_score numeric CHECK (meta_score BETWEEN 0 AND 100);
COMMENT ON COLUMN public.choppers.meta_score IS 'Meta personal de Chopper Score (perfil → Score).';

CREATE TABLE public.planes_mejora (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id) ON DELETE CASCADE,
  objetivo text NOT NULL CHECK (length(trim(objetivo)) BETWEEN 3 AND 300),
  accion text NOT NULL CHECK (length(trim(accion)) BETWEEN 3 AND 500),
  fecha_revision date NOT NULL,
  resultado text NOT NULL DEFAULT '' CHECK (length(resultado) <= 1000),
  creado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_planes_mejora_chopper ON public.planes_mejora (chopper_id, fecha_revision DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planes_mejora TO authenticated;
GRANT ALL ON public.planes_mejora TO service_role;
ALTER TABLE public.planes_mejora ENABLE ROW LEVEL SECURITY;
CREATE POLICY planes_mejora_read ON public.planes_mejora FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY planes_mejora_create ON public.planes_mejora FOR INSERT TO authenticated WITH CHECK ((SELECT public.es_staff()));
CREATE POLICY planes_mejora_edit ON public.planes_mejora FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));
CREATE POLICY planes_mejora_remove ON public.planes_mejora FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER planes_mejora_updated BEFORE UPDATE ON public.planes_mejora FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER planes_mejora_audit AFTER INSERT OR UPDATE OR DELETE ON public.planes_mejora FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('planes_mejora');

-- Ranking mensual: promedio del Score de las semanas del mes (por el lunes de cada semana).
CREATE VIEW public.ranking_mensual_score WITH (security_invoker = true) AS
WITH m AS (
  SELECT date_trunc('month', semana)::date AS mes, chopper_id, codigo, nombre, flota, count(*)::int AS semanas,
    round(avg(score), 1) AS score, round(avg(servicio), 1) AS servicio, round(avg(tiempos), 1) AS tiempos,
    round(avg(efectividad), 1) AS efectividad, round(avg(compromiso), 1) AS compromiso, sum(entregados)::int AS entregados
  FROM public.chopper_score_semanal GROUP BY 1, 2, 3, 4, 5
)
SELECT m.*, public.chopper_score_nivel(m.score) AS nivel,
  rank() OVER (PARTITION BY m.mes ORDER BY m.score DESC, m.entregados DESC)::int AS posicion
FROM m;
GRANT SELECT ON public.ranking_mensual_score TO authenticated;

CREATE TABLE public.reconocimientos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mes date NOT NULL CHECK (extract(day FROM mes) = 1),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id) ON DELETE CASCADE,
  posicion smallint NOT NULL CHECK (posicion BETWEEN 1 AND 50),
  score numeric NOT NULL,
  nivel text NOT NULL,
  reconocimiento text NOT NULL CHECK (length(trim(reconocimiento)) BETWEEN 2 AND 200),
  nota text NOT NULL DEFAULT '' CHECK (length(nota) <= 500),
  otorgado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mes, chopper_id)
);
GRANT SELECT, INSERT, DELETE ON public.reconocimientos TO authenticated;
GRANT ALL ON public.reconocimientos TO service_role;
ALTER TABLE public.reconocimientos ENABLE ROW LEVEL SECURITY;
CREATE POLICY reconocimientos_read ON public.reconocimientos FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY reconocimientos_create ON public.reconocimientos FOR INSERT TO authenticated WITH CHECK ((SELECT public.es_staff()) AND otorgado_por = auth.uid());
CREATE POLICY reconocimientos_remove ON public.reconocimientos FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER reconocimientos_audit AFTER INSERT OR DELETE ON public.reconocimientos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('reconocimientos');

-- ============ Comercios: tasa de calificación ============
DROP FUNCTION public.metricas_comercios(date, date);
-- calificados: entregados con calificación del cliente (tasa de calificación = calificados ÷ entregados).
CREATE OR REPLACE FUNCTION public.metricas_comercios(_desde date, _hasta date)
RETURNS TABLE (comercio_id uuid, comercio text, zona text, pedidos integer, entregados integer, cancelados integer,
  llegada numeric, seleccion numeric, min_por_producto numeric, caja numeric, fill_rate numeric, con_fill_rate integer,
  productos_pedidos integer, productos_surtidos integer, productos_eliminados integer,
  reemplazos_ofrecidos integer, reemplazos_aceptados integer, reemplazos_rechazados integer,
  tardanzas integer, justificadas_cola integer, justificadas_stock integer, calificados integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH p AS (
    SELECT t.*, o.reemplazos_rechazados AS rechazados, public.pedido_cancelado(t.cancelado, t.estado_origen) AS es_cancelado
    FROM public.orders_tiempos t JOIN public.orders o ON o.id = t.id
    WHERE NOT t.es_prueba AND trim(t.comercio) NOT IN ('', 'Sin comercio')
      AND public.dia_pedido(t.creado_at, t.created_at) BETWEEN _desde AND _hasta
  ), tz AS (
    SELECT p.id, count(*)::int AS tardanzas,
      count(*) FILTER (WHERE j.estado = 'justificado' AND m.nombre ILIKE '%cola%')::int AS cola,
      count(*) FILTER (WHERE j.estado = 'justificado' AND m.nombre ILIKE '%stock%')::int AS stock
    FROM p
    CROSS JOIN LATERAL public.etapas_sobre_maximo(public.dia_pedido(p.creado_at, p.created_at), p.llegada_comercio, p.seleccion_productos,
      p.productos_recogidos, p.caja_pago, p.entrega_cliente, p.entrega_maxima) s
    LEFT JOIN public.justificaciones j ON j.pedido_id = p.id AND j.etapa = s.etapa
    LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
    WHERE NOT p.es_cancelado
    GROUP BY p.id
  )
  SELECT c.id, trim(p.comercio), c.zona, count(*)::int,
    count(*) FILTER (WHERE NOT p.es_cancelado AND p.entregado_at IS NOT NULL)::int,
    count(*) FILTER (WHERE p.es_cancelado)::int,
    round(avg(p.llegada_comercio) FILTER (WHERE NOT p.cancelado), 1),
    round(avg(p.seleccion_productos) FILTER (WHERE NOT p.cancelado), 1),
    round(avg(p.min_por_producto) FILTER (WHERE NOT p.cancelado), 2),
    round(avg(p.caja_pago) FILTER (WHERE NOT p.cancelado), 1),
    round(avg(p.fill_rate) FILTER (WHERE NOT p.cancelado), 1),
    count(p.fill_rate) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.cantidad_productos_pedidos) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.cantidad_productos_surtidos) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.productos_eliminados) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.reemplazos_ofrecidos) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.reemplazos_aceptados) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.rechazados) FILTER (WHERE NOT p.cancelado)::int,
    coalesce(sum(tz.tardanzas), 0)::int, coalesce(sum(tz.cola), 0)::int, coalesce(sum(tz.stock), 0)::int,
    count(*) FILTER (WHERE NOT p.es_cancelado AND p.entregado_at IS NOT NULL AND p.calificacion_cliente IS NOT NULL)::int
  FROM p
  LEFT JOIN tz ON tz.id = p.id
  LEFT JOIN public.comercios c ON c.nombre = trim(p.comercio)
  GROUP BY c.id, trim(p.comercio), c.zona
$$;
GRANT EXECUTE ON FUNCTION public.metricas_comercios(date, date) TO authenticated;

-- calidad: tasa de calificación de la semana y casos de calificación baja; temas: comentarios por tema.
CREATE OR REPLACE FUNCTION public.reunion_semanal(_semana date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF extract(isodow FROM _semana)<>1 THEN RAISE EXCEPTION 'La semana debe comenzar un lunes'; END IF;
 RETURN jsonb_build_object('semana',_semana,'fin',_semana+6,
 'general',COALESCE((SELECT to_jsonb(r) FROM public.resumen_cancelaciones_semanal r WHERE semana=_semana AND tipo_programacion='total'),'{}'::jsonb),
 'entregas',COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM public.resumen_entregas_semanal r WHERE semana=_semana),'[]'::jsonb),
 'etapas',COALESCE((SELECT to_jsonb(r) FROM public.resumen_etapas_semanal r WHERE semana=_semana),'{}'::jsonb),
 'choppers',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'chopper_id' ORDER BY pedidos DESC,nombre) FROM public.reunion_choppers_semanal r WHERE semana=_semana),'[]'::jsonb),
 'score',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'chopper_id'-'semana' ORDER BY score DESC,nombre) FROM public.chopper_score_semanal r WHERE semana=_semana),'[]'::jsonb),
 'dias',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY dia) FROM (
 SELECT (COALESCE(creado_at,created_at) AT TIME ZONE 'America/Caracas')::date dia,count(*)::int pedidos,
 count(*) FILTER(WHERE NOT cancelado AND entregado_at IS NOT NULL AND NOT public.estado_no_completado(estado_origen))::int entregados,
 count(*) FILTER(WHERE public.pedido_cancelado(cancelado,estado_origen))::int cancelados
 FROM public.pedidos_reales WHERE public.semana_caracas(COALESCE(creado_at,created_at))=_semana GROUP BY 1) r),'[]'::jsonb),
 'comentarios',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.fecha DESC) FROM (
 SELECT COALESCE(o.creado_at,o.created_at) fecha,o.codigo_pedido,COALESCE(c.nombre,'Sin chopper asociado') nombre,COALESCE(c.codigo,'—') codigo,
 o.calificacion_cliente calificacion,NULLIF(btrim(o.comentario_cliente),'') comentario,NULLIF(btrim(o.comentarios_predefinidos),'') predefinidos
 FROM public.pedidos_reales o LEFT JOIN public.choppers c ON c.id=o.chopper_id
 WHERE public.semana_caracas(COALESCE(o.creado_at,o.created_at))=_semana
 AND (o.calificacion_cliente IS NOT NULL OR NULLIF(btrim(o.comentario_cliente),'') IS NOT NULL OR NULLIF(btrim(o.comentarios_predefinidos),'') IS NOT NULL)) r),'[]'::jsonb),
 'tardanzas',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.estado='pendiente' DESC, r.exceso DESC) FROM (
 SELECT codigo_pedido,COALESCE(chopper_nombre,'Sin chopper asociado') nombre,COALESCE(chopper_codigo,'—') codigo,
 etapa,minutos,maximo,exceso,estimado,estado,motivo
 FROM public.tardanzas_pedido WHERE semana=_semana) r),'[]'::jsonb),
 'puntualidad',(SELECT jsonb_build_object('con_hora',count(*)::int,
   'a_tiempo',count(*) FILTER(WHERE estado_puntualidad='A tiempo')::int,
   'tarde_leve',count(*) FILTER(WHERE estado_puntualidad='Tarde leve')::int,
   'tarde',count(*) FILTER(WHERE estado_puntualidad='Tarde')::int,
   'porcentaje_a_tiempo',round(100.0*count(*) FILTER(WHERE estado_puntualidad='A tiempo')/NULLIF(count(*),0),1))
 FROM public.orders_tiempos WHERE NOT es_prueba AND estado_puntualidad IS NOT NULL AND public.semana_caracas(COALESCE(creado_at,created_at))=_semana),
 'calidad',(SELECT jsonb_build_object('entregados',count(*)::int,'calificados',count(*) FILTER(WHERE calificacion_cliente IS NOT NULL)::int,
   'tasa_calificacion',round(100.0*count(*) FILTER(WHERE calificacion_cliente IS NOT NULL)/NULLIF(count(*),0),1),
   'casos',(SELECT count(*)::int FROM public.casos_calificacion_detalle WHERE semana=_semana),
   'casos_abiertos',(SELECT count(*)::int FROM public.casos_calificacion_detalle WHERE semana=_semana AND estado='Abierto'))
 FROM public.pedidos_reales WHERE NOT cancelado AND entregado_at IS NOT NULL AND NOT public.estado_no_completado(estado_origen)
   AND public.semana_caracas(COALESCE(creado_at,created_at))=_semana),
 'temas',COALESCE((SELECT jsonb_agg(jsonb_build_object('tema',tema,'pedidos',n,'malas',malas) ORDER BY n DESC) FROM (
 SELECT t.tema, count(*)::int n, count(*) FILTER(WHERE c.calificacion_cliente<=3)::int malas
 FROM public.comentarios_temas c CROSS JOIN LATERAL unnest(c.temas) t(tema) WHERE c.semana=_semana GROUP BY 1) r),'[]'::jsonb));
END $$;
