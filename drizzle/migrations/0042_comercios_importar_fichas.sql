-- Comercios → «Importar fichas»: carga una lista de comercios (JSON) del sistema de pedidos.
-- · Cruce: primero por id_sistema (que se guarda en la ficha); si no, por nombre sin mayúsculas, acentos ni espacios extra.
-- · Ficha existente: dirección, horario, zona, contacto y notas operativas solo se llenan si están vacíos, salvo que se
--   pida sobrescribir (un valor vacío del archivo nunca borra lo escrito). Comercio nuevo: se crea con esos datos.
-- · Datos del sistema (marca, latitud, longitud, pedidos totales y último pedido): se actualizan con lo que traiga el archivo.
-- · Zona: «Caracas» o «Guarenas-Guatire»; vacía o desconocida queda sin definir (NULL), como en la ficha.
-- simular_importacion_fichas corre la importación y la deshace, para el resumen previo con las mismas reglas.
ALTER TABLE public.comercios
ADD COLUMN IF NOT EXISTS id_sistema text,
ADD COLUMN IF NOT EXISTS marca text NOT NULL DEFAULT '',
ADD COLUMN IF NOT EXISTS latitud numeric(9,6),
ADD COLUMN IF NOT EXISTS longitud numeric(9,6),
ADD COLUMN IF NOT EXISTS pedidos_totales integer,
ADD COLUMN IF NOT EXISTS ultimo_pedido timestamptz;
ALTER TABLE public.comercios
ADD CONSTRAINT comercios_id_sistema_check CHECK (id_sistema IS NULL OR length(btrim(id_sistema)) BETWEEN 1 AND 100),
ADD CONSTRAINT comercios_marca_check CHECK (length(marca) <= 120),
ADD CONSTRAINT comercios_latitud_check CHECK (latitud IS NULL OR latitud BETWEEN -90 AND 90),
ADD CONSTRAINT comercios_longitud_check CHECK (longitud IS NULL OR longitud BETWEEN -180 AND 180),
ADD CONSTRAINT comercios_pedidos_totales_check CHECK (pedidos_totales IS NULL OR pedidos_totales >= 0);
CREATE UNIQUE INDEX IF NOT EXISTS comercios_id_sistema_key ON public.comercios (id_sistema) WHERE id_sistema IS NOT NULL;
COMMENT ON COLUMN public.comercios.id_sistema IS 'ID del comercio en el sistema de pedidos: las importaciones de fichas cruzan primero por él.';
COMMENT ON COLUMN public.comercios.marca IS 'Marca o cadena del comercio (dato del sistema de pedidos).';
COMMENT ON COLUMN public.comercios.pedidos_totales IS 'Pedidos totales del comercio según el sistema de pedidos, al momento de la última importación.';
COMMENT ON COLUMN public.comercios.ultimo_pedido IS 'Último pedido del comercio según el sistema de pedidos.';

-- Nombre para comparar: sin mayúsculas, acentos ni espacios repetidos (igual que clave() en src/lib/comercios.ts).
CREATE OR REPLACE FUNCTION public.clave_comercio(_t text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT lower(translate(btrim(regexp_replace(coalesce(_t, ''), '\s+', ' ', 'g')),
    'ÁÉÍÓÚÀÈÌÒÙÄËÏÖÜÂÊÎÔÛÑÇáéíóúàèìòùäëïöüâêîôûñç', 'AEIOUAEIOUAEIOUAEIOUNCaeiouaeiouaeiouaeiounc'))
$$;

CREATE OR REPLACE FUNCTION public.numero_o_nulo(_t text) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
BEGIN
  RETURN nullif(replace(btrim(coalesce(_t, '')), ',', '.'), '')::numeric;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

-- Fecha y hora; sin zona horaria se entiende hora de Caracas. Una fecha sola es el inicio de ese día en Caracas.
CREATE OR REPLACE FUNCTION public.fecha_hora_o_nula(_t text) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE t text := btrim(coalesce(_t, ''));
BEGIN
  IF t = '' THEN RETURN NULL; END IF;
  IF t ~ '(Z|z|[+-]\d{2}(:?\d{2})?)$' THEN RETURN t::timestamptz; END IF;
  RETURN t::timestamp AT TIME ZONE 'America/Caracas';
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.importar_fichas_comercios(_fichas jsonb, _sobrescribir boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  e jsonb; c public.comercios; _n integer; _via text;
  _nombre text; _id text; _zona text; _zona_txt text; _dir text; _hor text; _con text; _not text; _marca text;
  _lat numeric; _lon numeric; _ped numeric; _ult timestamptz;
  n_dir text; n_hor text; n_zona text; n_con text; n_not text; n_marca text; n_lat numeric; n_lon numeric; n_ped integer; n_ult timestamptz; n_id text;
  _total integer := 0; _creados integer := 0; _actualizados integer := 0; _sin_cambios integer := 0; _por_id integer := 0;
  _nuevos text[] := '{}'; _ambiguos text[] := '{}'; _conflictos text[] := '{}'; _invalidos text[] := '{}'; _zonas text[] := '{}';
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para importar comercios'; END IF;
  IF jsonb_typeof(_fichas) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'El archivo debe ser una lista de comercios'; END IF;

  FOR e IN SELECT x FROM jsonb_array_elements(_fichas) AS t(x) LOOP
    _total := _total + 1;
    IF jsonb_typeof(e) IS DISTINCT FROM 'object' THEN _invalidos := _invalidos || format('Fila %s: no es un comercio', _total); CONTINUE; END IF;
    _nombre := btrim(coalesce(e->>'nombre', ''));
    _id := nullif(btrim(coalesce(e->>'id_sistema', '')), '');
    IF _nombre = 'Sin comercio' THEN _nombre := ''; END IF;
    IF _nombre = '' AND _id IS NULL THEN _invalidos := _invalidos || format('Fila %s: sin nombre ni id_sistema', _total); CONTINUE; END IF;

    -- Cruce: por id_sistema y, si no, por nombre normalizado.
    c := NULL; _via := 'id';
    IF _id IS NOT NULL THEN SELECT * INTO c FROM public.comercios WHERE id_sistema = _id; END IF;
    IF c.id IS NULL THEN
      _via := 'nombre';
      IF _nombre <> '' THEN
        SELECT count(*) INTO _n FROM public.comercios WHERE public.clave_comercio(nombre) = public.clave_comercio(_nombre);
        IF _n > 1 THEN _ambiguos := _ambiguos || _nombre; CONTINUE; END IF;
        SELECT * INTO c FROM public.comercios WHERE public.clave_comercio(nombre) = public.clave_comercio(_nombre);
      END IF;
      IF c.id IS NOT NULL AND c.id_sistema IS NOT NULL AND _id IS NOT NULL AND c.id_sistema <> _id THEN
        _conflictos := _conflictos || format('%s (la ficha tiene id %s y el archivo %s)', _nombre, c.id_sistema, _id); CONTINUE;
      END IF;
    END IF;

    _zona_txt := btrim(coalesce(e->>'zona', ''));
    _zona := CASE public.clave_comercio(replace(_zona_txt, '-', ' '))
      WHEN 'caracas' THEN 'Caracas' WHEN 'guarenas guatire' THEN 'Guarenas-Guatire' END;
    IF _zona IS NULL AND _zona_txt <> '' AND NOT _zona_txt = ANY(_zonas) THEN _zonas := _zonas || _zona_txt; END IF;
    _dir := left(btrim(coalesce(e->>'direccion', '')), 300);
    _hor := left(btrim(coalesce(e->>'horario', '')), 200);
    _con := left(btrim(coalesce(e->>'contacto', '')), 300);
    _not := left(btrim(coalesce(e->>'notas_operativas', '')), 4000);
    _marca := left(btrim(coalesce(e->>'marca', '')), 120);
    _lat := round(public.numero_o_nulo(e->>'latitud'), 6); IF _lat NOT BETWEEN -90 AND 90 THEN _lat := NULL; END IF;
    _lon := round(public.numero_o_nulo(e->>'longitud'), 6); IF _lon NOT BETWEEN -180 AND 180 THEN _lon := NULL; END IF;
    _ped := round(public.numero_o_nulo(e->>'pedidos_totales')); IF _ped < 0 THEN _ped := NULL; END IF;
    _ult := public.fecha_hora_o_nula(e->>'ultimo_pedido');

    IF c.id IS NULL THEN
      IF _nombre = '' THEN _invalidos := _invalidos || format('id_sistema %s: no existe y no trae nombre para crearlo', _id); CONTINUE; END IF;
      INSERT INTO public.comercios (nombre, id_sistema, direccion, horario, zona, contacto, notas, marca, latitud, longitud, pedidos_totales, ultimo_pedido)
      VALUES (_nombre, _id, _dir, _hor, _zona, _con, _not, _marca, _lat, _lon, _ped::integer, _ult);
      _creados := _creados + 1; _nuevos := _nuevos || _nombre;
      CONTINUE;
    END IF;

    IF _via = 'id' THEN _por_id := _por_id + 1; END IF;
    -- Campos escritos a mano: solo si están vacíos (o si se pidió sobrescribir); nunca se borran con un valor vacío.
    n_dir := CASE WHEN _dir <> '' AND (_sobrescribir OR btrim(c.direccion) = '') THEN _dir ELSE c.direccion END;
    n_hor := CASE WHEN _hor <> '' AND (_sobrescribir OR btrim(c.horario) = '') THEN _hor ELSE c.horario END;
    n_con := CASE WHEN _con <> '' AND (_sobrescribir OR btrim(c.contacto) = '') THEN _con ELSE c.contacto END;
    n_not := CASE WHEN _not <> '' AND (_sobrescribir OR btrim(c.notas) = '') THEN _not ELSE c.notas END;
    n_zona := CASE WHEN _zona IS NOT NULL AND (_sobrescribir OR c.zona IS NULL) THEN _zona ELSE c.zona END;
    -- Datos del sistema de pedidos: se actualizan con lo que traiga el archivo.
    n_marca := CASE WHEN _marca <> '' THEN _marca ELSE c.marca END;
    n_lat := coalesce(_lat, c.latitud); n_lon := coalesce(_lon, c.longitud);
    n_ped := coalesce(_ped::integer, c.pedidos_totales); n_ult := coalesce(_ult, c.ultimo_pedido);
    n_id := coalesce(c.id_sistema, _id);
    IF (n_dir, n_hor, n_con, n_not, n_zona, n_marca, n_lat, n_lon, n_ped, n_ult, n_id)
       IS NOT DISTINCT FROM (c.direccion, c.horario, c.contacto, c.notas, c.zona, c.marca, c.latitud, c.longitud, c.pedidos_totales, c.ultimo_pedido, c.id_sistema) THEN
      _sin_cambios := _sin_cambios + 1;
    ELSE
      UPDATE public.comercios SET direccion = n_dir, horario = n_hor, contacto = n_con, notas = n_not, zona = n_zona, marca = n_marca,
        latitud = n_lat, longitud = n_lon, pedidos_totales = n_ped, ultimo_pedido = n_ult, id_sistema = n_id
      WHERE id = c.id;
      _actualizados := _actualizados + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('total', _total, 'creados', _creados, 'actualizados', _actualizados, 'sin_cambios', _sin_cambios,
    'por_id', _por_id, 'nuevos', to_jsonb(_nuevos), 'ambiguos', to_jsonb(_ambiguos), 'conflictos', to_jsonb(_conflictos),
    'invalidos', to_jsonb(_invalidos), 'zonas_desconocidas', to_jsonb(_zonas));
END $$;
REVOKE ALL ON FUNCTION public.importar_fichas_comercios(jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_fichas_comercios(jsonb, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.simular_importacion_fichas(_fichas jsonb, _sobrescribir boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  BEGIN
    r := public.importar_fichas_comercios(_fichas, _sobrescribir);
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = r::text;
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    RETURN SQLERRM::jsonb;
  END;
END $$;
REVOKE ALL ON FUNCTION public.simular_importacion_fichas(jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simular_importacion_fichas(jsonb, boolean) TO authenticated, service_role;
