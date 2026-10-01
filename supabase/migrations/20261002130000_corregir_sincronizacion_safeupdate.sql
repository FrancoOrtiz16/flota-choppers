-- Corrige la sincronización de Reclutamiento: «UPDATE requires a WHERE clause».
-- Supabase tiene activa la protección safeupdate, que rechaza cualquier UPDATE sin WHERE aunque esté dentro de una función;
-- la traducción del «Estatus» de la hoja no tenía WHERE y hacía fallar toda la sincronización.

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
  -- Con WHERE: Supabase rechaza los UPDATE sin WHERE (extensión safeupdate), incluso dentro de funciones.
  UPDATE _entrada SET etapa_excel = public.etapa_desde_texto(etapa_excel) WHERE etapa_excel IS NOT NULL;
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
