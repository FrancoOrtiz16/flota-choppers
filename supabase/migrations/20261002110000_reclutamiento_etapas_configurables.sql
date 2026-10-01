-- Etapas de reclutamiento configurables: Administración puede crear etapas nuevas y editar las existentes
-- (nombre, color, descripción, orden, si cuentan como «en proceso» y qué palabras de la columna «Estatus» de la hoja las activan).
-- Antes las 5 etapas estaban fijas en el código y en restricciones de la base.

-- ============ Tabla de etapas ============
CREATE TABLE public.reclutamiento_etapas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL UNIQUE CHECK (length(trim(nombre)) BETWEEN 2 AND 40 AND nombre = trim(nombre)),
  descripcion text NOT NULL DEFAULT '' CHECK (length(descripcion) <= 200),
  color text NOT NULL DEFAULT 'gris' CHECK (color IN ('naranja','mandarina','ambar','verde','turquesa','azul','morado','rojo','gris')),
  orden integer NOT NULL DEFAULT 0,
  -- En proceso: no pasa al Archivo aunque la postulación sea antigua.
  en_proceso boolean NOT NULL DEFAULT false,
  -- Inicial: la etapa con la que entra una postulación nueva desde la hoja (exactamente una).
  inicial boolean NOT NULL DEFAULT false,
  -- Palabras de la columna «Estatus» de la hoja que llevan a esta etapa (además de su propio nombre).
  palabras_clave text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX reclutamiento_etapas_una_inicial ON public.reclutamiento_etapas (inicial) WHERE inicial;
INSERT INTO public.reclutamiento_etapas (nombre, descripcion, color, orden, en_proceso, inicial, palabras_clave) VALUES
  ('Propuesta', 'Llegó por la hoja; falta contactarlo.', 'naranja', 1, false, true, ARRAY['propuest','postul','solicitud','nuevo','registro']),
  ('Entrevista', 'Pendiente o en proceso de entrevista.', 'ambar', 2, true, false, ARRAY['entrevist']),
  ('Capacitación', 'Aprobó la entrevista y está en formación.', 'mandarina', 3, true, false, ARRAY['capacit','induccion','formacion']),
  ('Aprobado', 'Listo para registrarse como chopper.', 'verde', 4, false, false, ARRAY['aprob','contratad','ingres']),
  ('Descartado', 'No continúa en el proceso.', 'gris', 5, false, false, ARRAY['descart','rechaz','no apto']);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reclutamiento_etapas TO authenticated;
GRANT ALL ON public.reclutamiento_etapas TO service_role;
ALTER TABLE public.reclutamiento_etapas ENABLE ROW LEVEL SECURITY;
CREATE POLICY reclut_etapas_read ON public.reclutamiento_etapas FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY reclut_etapas_create ON public.reclutamiento_etapas FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY reclut_etapas_edit ON public.reclutamiento_etapas FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY reclut_etapas_remove ON public.reclutamiento_etapas FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER reclut_etapas_updated BEFORE UPDATE ON public.reclutamiento_etapas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER reclut_etapas_audit AFTER INSERT OR UPDATE OR DELETE ON public.reclutamiento_etapas FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('reclutamiento_etapas');

-- Siempre debe quedar una etapa inicial (solo marcar_etapa_inicial puede pasarla a otra) y los nombres se renombran en cascada.
CREATE OR REPLACE FUNCTION public.guard_reclutamiento_etapas() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.inicial THEN RAISE EXCEPTION 'No se puede eliminar la etapa inicial: marca otra como inicial primero'; END IF;
    RETURN OLD;
  END IF;
  NEW.palabras_clave := ARRAY(SELECT DISTINCT lower(trim(p)) FROM unnest(NEW.palabras_clave) p WHERE length(trim(p)) >= 2);
  IF TG_OP = 'UPDATE' AND OLD.inicial AND NOT NEW.inicial AND current_setting('choppi.cambiando_inicial', true) IS DISTINCT FROM 'si' THEN
    RAISE EXCEPTION 'Marca otra etapa como inicial en lugar de quitar esta';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.nombre IS DISTINCT FROM OLD.nombre THEN
    PERFORM set_config('choppi.renombrando_etapa', 'si', true);
  END IF;
  RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.guard_reclutamiento_etapas() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reclut_etapas_guard BEFORE INSERT OR UPDATE OR DELETE ON public.reclutamiento_etapas FOR EACH ROW EXECUTE FUNCTION public.guard_reclutamiento_etapas();

-- Marcar una etapa como inicial desmarca la anterior (en una sola operación).
CREATE OR REPLACE FUNCTION public.marcar_etapa_inicial(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo Administración puede cambiar las etapas'; END IF;
  -- Primero se desmarca la actual (permitido solo aquí) y luego se marca la nueva.
  PERFORM set_config('choppi.cambiando_inicial', 'si', true);
  UPDATE public.reclutamiento_etapas SET inicial = false WHERE inicial AND id <> _id;
  UPDATE public.reclutamiento_etapas SET inicial = true WHERE id = _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.marcar_etapa_inicial(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_etapa_inicial(uuid) TO authenticated;

-- Al renombrar, el historial también pasa al nombre nuevo.
CREATE OR REPLACE FUNCTION public.renombrar_etapa_historial() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.nombre IS DISTINCT FROM OLD.nombre THEN
    UPDATE public.candidato_etapas SET etapa_nueva = NEW.nombre WHERE etapa_nueva = OLD.nombre;
    UPDATE public.candidato_etapas SET etapa_anterior = NEW.nombre WHERE etapa_anterior = OLD.nombre;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.renombrar_etapa_historial() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reclut_etapas_renombrar AFTER UPDATE OF nombre ON public.reclutamiento_etapas FOR EACH ROW EXECUTE FUNCTION public.renombrar_etapa_historial();

-- ============ Postulaciones: la etapa apunta a la tabla ============
ALTER TABLE public.candidatos DROP CONSTRAINT IF EXISTS candidatos_etapa_check;
ALTER TABLE public.candidatos DROP CONSTRAINT IF EXISTS candidatos_etapa_excel_check;
ALTER TABLE public.candidatos ALTER COLUMN etapa DROP DEFAULT;
ALTER TABLE public.candidatos ADD CONSTRAINT candidatos_etapa_fk FOREIGN KEY (etapa) REFERENCES public.reclutamiento_etapas(nombre) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE public.candidatos ADD CONSTRAINT candidatos_etapa_excel_fk FOREIGN KEY (etapa_excel) REFERENCES public.reclutamiento_etapas(nombre) ON UPDATE CASCADE ON DELETE SET NULL;

-- Un renombre (cascada) no es un cambio de estatus: no se anota en el historial.
CREATE OR REPLACE FUNCTION public.registrar_etapa_candidato() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF current_setting('choppi.renombrando_etapa', true) = 'si' THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' OR NEW.etapa IS DISTINCT FROM OLD.etapa THEN
    INSERT INTO public.candidato_etapas (candidato_id, etapa_anterior, etapa_nueva, origen, cambiado_por)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.etapa END, NEW.etapa,
      CASE WHEN TG_OP = 'UPDATE' AND current_setting('choppi.origen_etapa', true) = 'Web' THEN 'Web' ELSE 'Hoja' END,
      CASE WHEN current_setting('choppi.origen_etapa', true) = 'Web' THEN auth.uid() END);
  END IF;
  RETURN NULL;
END $$;

-- Eliminar una etapa moviendo antes sus postulaciones a otra (queda en el historial como cambio desde la web).
CREATE OR REPLACE FUNCTION public.eliminar_etapa_reclutamiento(_id uuid, _mover_a text) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE _nombre text; _movidas int := 0;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo Administración puede cambiar las etapas'; END IF;
  SELECT nombre INTO _nombre FROM public.reclutamiento_etapas WHERE id = _id;
  IF _nombre IS NULL THEN RAISE EXCEPTION 'La etapa no existe'; END IF;
  IF EXISTS (SELECT 1 FROM public.candidatos WHERE etapa = _nombre) THEN
    IF _mover_a IS NULL OR _mover_a = _nombre OR NOT EXISTS (SELECT 1 FROM public.reclutamiento_etapas WHERE nombre = _mover_a) THEN
      RAISE EXCEPTION 'Elige a qué etapa pasan las postulaciones de «%»', _nombre;
    END IF;
    UPDATE public.candidatos SET etapa = _mover_a WHERE etapa = _nombre;
    GET DIAGNOSTICS _movidas = ROW_COUNT;
  END IF;
  DELETE FROM public.reclutamiento_etapas WHERE id = _id;
  RETURN _movidas;
END $$;
REVOKE EXECUTE ON FUNCTION public.eliminar_etapa_reclutamiento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eliminar_etapa_reclutamiento(uuid, text) TO authenticated;

-- Traduce el texto de la columna «Estatus» de la hoja a una etapa: primero por nombre exacto, luego por la
-- palabra clave más larga contenida en el texto (así «no apto» gana a «apto»). Sin coincidencia: null.
CREATE OR REPLACE FUNCTION public.normalizar_texto_etapa(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT regexp_replace(translate(lower(trim(coalesce(_t,''))), 'áéíóúüñ', 'aeiouun'), '\s+', ' ', 'g')
$$;
CREATE OR REPLACE FUNCTION public.etapa_desde_texto(_t text) RETURNS text LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT nombre FROM (
    SELECT e.nombre, 1000 AS peso FROM public.reclutamiento_etapas e
      WHERE public.normalizar_texto_etapa(e.nombre) = public.normalizar_texto_etapa(_t)
    UNION ALL
    SELECT e.nombre, length(k) FROM public.reclutamiento_etapas e, unnest(e.palabras_clave) k
      WHERE public.normalizar_texto_etapa(_t) <> '' AND position(public.normalizar_texto_etapa(k) IN public.normalizar_texto_etapa(_t)) > 0
  ) m ORDER BY peso DESC LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION public.etapa_desde_texto(text) TO authenticated, service_role;

-- La sincronización traduce el «Estatus» con las etapas configuradas y usa la etapa inicial para las nuevas.
CREATE OR REPLACE FUNCTION public.sincronizar_candidatos(_filas jsonb, _claves text[] DEFAULT NULL, _ultima_fecha timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _nuevos int; _actualizados int; _retirados int; _vuelven int; _total int; _inicial text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'No tienes permiso para sincronizar candidatos';
  END IF;
  IF jsonb_typeof(_filas) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato de filas no válido'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sincronizar_candidatos'));
  DROP TABLE IF EXISTS pg_temp._entrada;
  DROP TABLE IF EXISTS pg_temp._presentes;
  CREATE TEMP TABLE _entrada ON COMMIT DROP AS
  SELECT DISTINCT ON (f.clave) f.*
  FROM jsonb_to_recordset(_filas) AS f(
    clave text, fila_excel int, nombre text, cedula text, telefono text, correo text, zona text, direccion text, vehiculo text, experiencia boolean, experiencia_detalle text,
    documentos jsonb, datos_extra jsonb, fecha_registro timestamptz, etapa_excel text, hash text)
  WHERE coalesce(trim(f.clave),'') <> '' AND length(trim(coalesce(f.nombre,''))) >= 2
  ORDER BY f.clave, f.fila_excel DESC;
  -- La columna «Estatus» de la hoja llega como texto libre: se traduce a una etapa configurada (o null si no coincide).
  UPDATE _entrada SET etapa_excel = public.etapa_desde_texto(etapa_excel);
  _inicial := (SELECT nombre FROM public.reclutamiento_etapas WHERE inicial LIMIT 1);

  -- Claves presentes en la hoja: las enviadas explícitamente, o las de _filas si vino la hoja completa.
  CREATE TEMP TABLE _presentes ON COMMIT DROP AS
  SELECT DISTINCT k AS clave FROM unnest(coalesce(_claves, ARRAY(SELECT clave FROM _entrada))) AS k WHERE coalesce(trim(k),'') <> '';
  SELECT count(*) INTO _total FROM _presentes;

  UPDATE public.candidatos c SET
    en_excel = true, fila_excel = e.fila_excel, nombre = trim(e.nombre), cedula = coalesce(e.cedula,''), telefono = coalesce(e.telefono,''),
    correo = coalesce(e.correo,''), zona = coalesce(e.zona,''), direccion = coalesce(e.direccion,''), vehiculo = coalesce(e.vehiculo,''),
    experiencia = e.experiencia, experiencia_detalle = coalesce(e.experiencia_detalle,''), documentos = coalesce(e.documentos,'[]'),
    datos_extra = coalesce(e.datos_extra,'{}'), fecha_registro = coalesce(e.fecha_registro, c.fecha_registro),
    etapa = CASE WHEN e.etapa_excel IS NOT NULL AND e.etapa_excel IS DISTINCT FROM c.etapa_excel THEN e.etapa_excel ELSE c.etapa END,
    etapa_excel = e.etapa_excel, hash_excel = e.hash
  FROM _entrada e
  WHERE e.clave = c.clave
    AND (c.en_excel, c.fila_excel, c.nombre, c.cedula, c.telefono, c.correo, c.zona, c.direccion, c.vehiculo, c.experiencia, c.experiencia_detalle, c.documentos, c.datos_extra, c.fecha_registro, c.etapa_excel, c.hash_excel)
    IS DISTINCT FROM (true, e.fila_excel, trim(e.nombre), coalesce(e.cedula,''), coalesce(e.telefono,''), coalesce(e.correo,''), coalesce(e.zona,''), coalesce(e.direccion,''),
      coalesce(e.vehiculo,''), e.experiencia, coalesce(e.experiencia_detalle,''), coalesce(e.documentos,'[]'), coalesce(e.datos_extra,'{}'), coalesce(e.fecha_registro, c.fecha_registro), e.etapa_excel, e.hash);
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.candidatos (clave, origen, en_excel, fila_excel, nombre, cedula, telefono, correo, zona, direccion, vehiculo, experiencia, experiencia_detalle, documentos, datos_extra, fecha_registro, etapa, etapa_excel, hash_excel)
  SELECT e.clave, 'excel', true, e.fila_excel, trim(e.nombre), coalesce(e.cedula,''), coalesce(e.telefono,''), coalesce(e.correo,''),
    coalesce(e.zona,''), coalesce(e.direccion,''), coalesce(e.vehiculo,''), e.experiencia, coalesce(e.experiencia_detalle,''), coalesce(e.documentos,'[]'), coalesce(e.datos_extra,'{}'), coalesce(e.fecha_registro, now()),
    coalesce(e.etapa_excel, _inicial), e.etapa_excel, e.hash
  FROM _entrada e
  WHERE NOT EXISTS (SELECT 1 FROM public.candidatos c WHERE c.clave = e.clave);
  GET DIAGNOSTICS _nuevos = ROW_COUNT;

  -- Una hoja vacía o ilegible no debe vaciar la lista.
  IF _total > 0 THEN
    -- Quien vuelve a aparecer en la hoja sin cambios en su fila (no vino en _filas) se marca de nuevo como presente.
    UPDATE public.candidatos c SET en_excel = true
    WHERE c.origen = 'excel' AND NOT c.en_excel AND EXISTS (SELECT 1 FROM _presentes p WHERE p.clave = c.clave);
    GET DIAGNOSTICS _vuelven = ROW_COUNT;
    UPDATE public.candidatos c SET en_excel = false
    WHERE c.origen = 'excel' AND c.en_excel AND NOT EXISTS (SELECT 1 FROM _presentes p WHERE p.clave = c.clave);
    GET DIAGNOSTICS _retirados = ROW_COUNT;
  ELSE
    _vuelven := 0; _retirados := 0;
  END IF;
  _actualizados := _actualizados + _vuelven;

  UPDATE public.reclutamiento_fuente SET ultima_sincronizacion = now(), ultimo_ok = true, filas_leidas = _total,
    ultima_fecha_hoja = coalesce(_ultima_fecha, ultima_fecha_hoja),
    ultimo_mensaje = format('%s candidatos en la hoja · %s nuevos · %s actualizados · %s fuera del Excel', _total, _nuevos, _actualizados, _retirados)
  WHERE id = 1;

  RETURN jsonb_build_object('filas', _total, 'nuevos', _nuevos, 'actualizados', _actualizados, 'retirados', _retirados);
END $$;
REVOKE EXECUTE ON FUNCTION public.sincronizar_candidatos(jsonb, text[], timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sincronizar_candidatos(jsonb, text[], timestamptz) TO authenticated, service_role;

-- ============ Vistas ============
-- Lista de postulaciones con los datos de su etapa (en_proceso decide qué va al Archivo).
CREATE VIEW public.candidatos_lista WITH (security_invoker = true) AS
SELECT c.*, e.en_proceso, e.orden AS etapa_orden
FROM public.candidatos c JOIN public.reclutamiento_etapas e ON e.nombre = c.etapa;
GRANT SELECT ON public.candidatos_lista TO authenticated;

-- Por zona y etapa, en formato largo: así sirve para cualquier cantidad de etapas.
DROP VIEW IF EXISTS public.candidatos_por_zona;
CREATE VIEW public.candidatos_por_zona WITH (security_invoker = true) AS
SELECT coalesce(nullif(trim(zona_asignada),''), nullif(trim(zona),''), 'Sin zona') AS zona, etapa, count(*)::int AS total
FROM public.candidatos
GROUP BY 1, 2;
GRANT SELECT ON public.candidatos_por_zona TO authenticated;
