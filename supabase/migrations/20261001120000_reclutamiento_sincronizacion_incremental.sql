-- Sincronización incremental de la hoja de reclutamiento.
-- Antes se enviaba la hoja completa en cada revisión (y se leían como máximo 5000 filas, dejando fuera las más recientes).
-- Ahora cada fila lleva una huella (hash_excel): solo se envían las nuevas o cambiadas, junto con la lista de todas
-- las claves presentes en la hoja para saber quién ya no está.

ALTER TABLE public.candidatos ADD COLUMN hash_excel text;
ALTER TABLE public.reclutamiento_fuente ADD COLUMN ultima_fecha_hoja timestamptz;

-- La huella la mantiene la sincronización, igual que los demás datos que vienen de la hoja.
CREATE OR REPLACE FUNCTION public.guard_candidatos() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  -- Dentro de sincronizar_candidatos (SECURITY DEFINER) current_user es el dueño y el cambio se permite.
  IF current_user = 'authenticated' AND (
       NEW.clave IS DISTINCT FROM OLD.clave OR NEW.origen IS DISTINCT FROM OLD.origen OR NEW.en_excel IS DISTINCT FROM OLD.en_excel
    OR NEW.fila_excel IS DISTINCT FROM OLD.fila_excel OR NEW.nombre IS DISTINCT FROM OLD.nombre OR NEW.cedula IS DISTINCT FROM OLD.cedula
    OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.correo IS DISTINCT FROM OLD.correo OR NEW.zona IS DISTINCT FROM OLD.zona
    OR NEW.direccion IS DISTINCT FROM OLD.direccion OR NEW.hash_excel IS DISTINCT FROM OLD.hash_excel
    OR NEW.vehiculo IS DISTINCT FROM OLD.vehiculo OR NEW.documentos IS DISTINCT FROM OLD.documentos OR NEW.datos_extra IS DISTINCT FROM OLD.datos_extra
    OR NEW.fecha_registro IS DISTINCT FROM OLD.fecha_registro OR NEW.etapa_excel IS DISTINCT FROM OLD.etapa_excel) THEN
    RAISE EXCEPTION 'Los datos del candidato se editan en la hoja de Excel';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_candidatos() FROM PUBLIC, anon, authenticated;

-- _filas: solo las filas nuevas o cambiadas. _claves: todas las claves de la hoja (NULL = _filas es la hoja completa).
-- _ultima_fecha: marca temporal más reciente de la hoja, para mostrar en la web hasta dónde llegó la lectura.
DROP FUNCTION public.sincronizar_candidatos(jsonb);
CREATE FUNCTION public.sincronizar_candidatos(_filas jsonb, _claves text[] DEFAULT NULL, _ultima_fecha timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _nuevos int; _actualizados int; _retirados int; _vuelven int; _total int;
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
    clave text, fila_excel int, nombre text, cedula text, telefono text, correo text, zona text, direccion text, vehiculo text,
    documentos jsonb, datos_extra jsonb, fecha_registro timestamptz, etapa_excel text, hash text)
  WHERE (f.etapa_excel IS NULL OR f.etapa_excel IN ('Propuesta','Entrevista','Capacitación','Aprobado','Descartado'))
    AND coalesce(trim(f.clave),'') <> '' AND length(trim(coalesce(f.nombre,''))) >= 2
  ORDER BY f.clave, f.fila_excel DESC;

  -- Claves presentes en la hoja: las enviadas explícitamente, o las de _filas si vino la hoja completa.
  CREATE TEMP TABLE _presentes ON COMMIT DROP AS
  SELECT DISTINCT k AS clave FROM unnest(coalesce(_claves, ARRAY(SELECT clave FROM _entrada))) AS k WHERE coalesce(trim(k),'') <> '';
  SELECT count(*) INTO _total FROM _presentes;

  UPDATE public.candidatos c SET
    en_excel = true, fila_excel = e.fila_excel, nombre = trim(e.nombre), cedula = coalesce(e.cedula,''), telefono = coalesce(e.telefono,''),
    correo = coalesce(e.correo,''), zona = coalesce(e.zona,''), direccion = coalesce(e.direccion,''), vehiculo = coalesce(e.vehiculo,''), documentos = coalesce(e.documentos,'[]'),
    datos_extra = coalesce(e.datos_extra,'{}'), fecha_registro = coalesce(e.fecha_registro, c.fecha_registro),
    etapa = CASE WHEN e.etapa_excel IS NOT NULL AND e.etapa_excel IS DISTINCT FROM c.etapa_excel THEN e.etapa_excel ELSE c.etapa END,
    etapa_excel = e.etapa_excel, hash_excel = e.hash
  FROM _entrada e
  WHERE e.clave = c.clave
    AND (c.en_excel, c.fila_excel, c.nombre, c.cedula, c.telefono, c.correo, c.zona, c.direccion, c.vehiculo, c.documentos, c.datos_extra, c.fecha_registro, c.etapa_excel, c.hash_excel)
    IS DISTINCT FROM (true, e.fila_excel, trim(e.nombre), coalesce(e.cedula,''), coalesce(e.telefono,''), coalesce(e.correo,''), coalesce(e.zona,''), coalesce(e.direccion,''),
      coalesce(e.vehiculo,''), coalesce(e.documentos,'[]'), coalesce(e.datos_extra,'{}'), coalesce(e.fecha_registro, c.fecha_registro), e.etapa_excel, e.hash);
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.candidatos (clave, origen, en_excel, fila_excel, nombre, cedula, telefono, correo, zona, direccion, vehiculo, documentos, datos_extra, fecha_registro, etapa, etapa_excel, hash_excel)
  SELECT e.clave, 'excel', true, e.fila_excel, trim(e.nombre), coalesce(e.cedula,''), coalesce(e.telefono,''), coalesce(e.correo,''),
    coalesce(e.zona,''), coalesce(e.direccion,''), coalesce(e.vehiculo,''), coalesce(e.documentos,'[]'), coalesce(e.datos_extra,'{}'), coalesce(e.fecha_registro, now()),
    coalesce(e.etapa_excel,'Propuesta'), e.etapa_excel, e.hash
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
