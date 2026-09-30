-- Reclutamiento de nuevos choppers alimentado por una hoja de Excel / Google Sheets.
-- Cada fila de la hoja es un candidato: quién es, de qué zona es y los enlaces a sus documentos.
-- La zona sale de una columna «Zona» o se deduce de la dirección; si no se puede, se asigna a mano en la web.
-- La web sigue el proceso: Propuesta → Entrevista → Capacitación → Aprobado / Descartado.

-- ============ Fuente (una sola fila) ============
CREATE TABLE public.reclutamiento_fuente (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  url text NOT NULL DEFAULT '',
  activa boolean NOT NULL DEFAULT true,
  ultima_sincronizacion timestamptz,
  ultimo_ok boolean,
  ultimo_mensaje text NOT NULL DEFAULT '',
  filas_leidas integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.reclutamiento_fuente (id) VALUES (1);
GRANT SELECT, UPDATE ON public.reclutamiento_fuente TO authenticated;
GRANT ALL ON public.reclutamiento_fuente TO service_role;
ALTER TABLE public.reclutamiento_fuente ENABLE ROW LEVEL SECURITY;
CREATE POLICY reclut_fuente_read ON public.reclutamiento_fuente FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY reclut_fuente_edit ON public.reclutamiento_fuente FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER reclut_fuente_updated BEFORE UPDATE ON public.reclutamiento_fuente FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ Candidatos ============
-- Los datos personales, zona y documentos vienen de la hoja. Etapa, fechas y notas se gestionan en la web.
CREATE TABLE public.candidatos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clave text NOT NULL UNIQUE,
  origen text NOT NULL DEFAULT 'excel' CHECK (origen IN ('excel','manual')),
  en_excel boolean NOT NULL DEFAULT true,
  fila_excel integer,
  nombre text NOT NULL CHECK (length(trim(nombre)) >= 2),
  cedula text NOT NULL DEFAULT '',
  telefono text NOT NULL DEFAULT '',
  correo text NOT NULL DEFAULT '',
  zona text NOT NULL DEFAULT '',
  direccion text NOT NULL DEFAULT '',
  vehiculo text NOT NULL DEFAULT '',
  documentos jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(documentos) = 'array'),
  datos_extra jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(datos_extra) = 'object'),
  fecha_registro timestamptz NOT NULL DEFAULT now(),
  etapa text NOT NULL DEFAULT 'Propuesta' CHECK (etapa IN ('Propuesta','Entrevista','Capacitación','Aprobado','Descartado')),
  -- Última etapa leída en la hoja: si cambia allí, se aplica; si no, manda lo decidido en la web.
  etapa_excel text CHECK (etapa_excel IN ('Propuesta','Entrevista','Capacitación','Aprobado','Descartado')),
  fecha_entrevista timestamptz,
  fecha_capacitacion timestamptz,
  -- Zona elegida en la web; tiene prioridad sobre la leída o deducida de la hoja.
  zona_asignada text NOT NULL DEFAULT '',
  notas text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_candidatos_etapa ON public.candidatos (etapa, fecha_registro DESC);
CREATE INDEX idx_candidatos_zona ON public.candidatos (zona);
GRANT SELECT, UPDATE ON public.candidatos TO authenticated;
GRANT ALL ON public.candidatos TO service_role;
ALTER TABLE public.candidatos ENABLE ROW LEVEL SECURITY;
CREATE POLICY candidatos_read ON public.candidatos FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY candidatos_edit ON public.candidatos FOR UPDATE TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());

-- Desde la web solo se cambian etapa, zona asignada, fechas y notas; lo demás lo alimenta la hoja.
CREATE OR REPLACE FUNCTION public.guard_candidatos() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  -- Dentro de sincronizar_candidatos (SECURITY DEFINER) current_user es el dueño y el cambio se permite.
  IF current_user = 'authenticated' AND (
       NEW.clave IS DISTINCT FROM OLD.clave OR NEW.origen IS DISTINCT FROM OLD.origen OR NEW.en_excel IS DISTINCT FROM OLD.en_excel
    OR NEW.fila_excel IS DISTINCT FROM OLD.fila_excel OR NEW.nombre IS DISTINCT FROM OLD.nombre OR NEW.cedula IS DISTINCT FROM OLD.cedula
    OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.correo IS DISTINCT FROM OLD.correo OR NEW.zona IS DISTINCT FROM OLD.zona
    OR NEW.direccion IS DISTINCT FROM OLD.direccion
    OR NEW.vehiculo IS DISTINCT FROM OLD.vehiculo OR NEW.documentos IS DISTINCT FROM OLD.documentos OR NEW.datos_extra IS DISTINCT FROM OLD.datos_extra
    OR NEW.fecha_registro IS DISTINCT FROM OLD.fecha_registro OR NEW.etapa_excel IS DISTINCT FROM OLD.etapa_excel) THEN
    RAISE EXCEPTION 'Los datos del candidato se editan en la hoja de Excel';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_candidatos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER candidatos_guard BEFORE UPDATE ON public.candidatos FOR EACH ROW EXECUTE FUNCTION public.guard_candidatos();
CREATE TRIGGER candidatos_updated BEFORE UPDATE ON public.candidatos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER candidatos_audit AFTER INSERT OR UPDATE ON public.candidatos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('candidatos');

-- ============ Sincronización ============
-- Recibe todas las filas de la hoja ya interpretadas y las aplica de una vez:
-- nuevas → se crean; existentes → se actualizan solo si algo cambió; ausentes → quedan marcadas "fuera del Excel".
-- La usa el servidor (cron con service_role) o personal activo desde la web.
CREATE OR REPLACE FUNCTION public.sincronizar_candidatos(_filas jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _nuevos int; _actualizados int; _retirados int; _total int;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'No tienes permiso para sincronizar candidatos';
  END IF;
  IF jsonb_typeof(_filas) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato de filas no válido'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sincronizar_candidatos'));
  DROP TABLE IF EXISTS pg_temp._entrada;
  CREATE TEMP TABLE _entrada ON COMMIT DROP AS
  SELECT DISTINCT ON (f.clave) f.*
  FROM jsonb_to_recordset(_filas) AS f(
    clave text, fila_excel int, nombre text, cedula text, telefono text, correo text, zona text, direccion text, vehiculo text,
    documentos jsonb, datos_extra jsonb, fecha_registro timestamptz, etapa_excel text)
  WHERE (f.etapa_excel IS NULL OR f.etapa_excel IN ('Propuesta','Entrevista','Capacitación','Aprobado','Descartado'))
    AND coalesce(trim(f.clave),'') <> '' AND length(trim(coalesce(f.nombre,''))) >= 2
  ORDER BY f.clave, f.fila_excel DESC;
  SELECT count(*) INTO _total FROM _entrada;

  UPDATE public.candidatos c SET
    en_excel = true, fila_excel = e.fila_excel, nombre = trim(e.nombre), cedula = coalesce(e.cedula,''), telefono = coalesce(e.telefono,''),
    correo = coalesce(e.correo,''), zona = coalesce(e.zona,''), direccion = coalesce(e.direccion,''), vehiculo = coalesce(e.vehiculo,''), documentos = coalesce(e.documentos,'[]'),
    datos_extra = coalesce(e.datos_extra,'{}'), fecha_registro = coalesce(e.fecha_registro, c.fecha_registro),
    etapa = CASE WHEN e.etapa_excel IS NOT NULL AND e.etapa_excel IS DISTINCT FROM c.etapa_excel THEN e.etapa_excel ELSE c.etapa END,
    etapa_excel = e.etapa_excel
  FROM _entrada e
  WHERE e.clave = c.clave
    AND (c.en_excel, c.fila_excel, c.nombre, c.cedula, c.telefono, c.correo, c.zona, c.direccion, c.vehiculo, c.documentos, c.datos_extra, c.fecha_registro, c.etapa_excel)
    IS DISTINCT FROM (true, e.fila_excel, trim(e.nombre), coalesce(e.cedula,''), coalesce(e.telefono,''), coalesce(e.correo,''), coalesce(e.zona,''), coalesce(e.direccion,''),
      coalesce(e.vehiculo,''), coalesce(e.documentos,'[]'), coalesce(e.datos_extra,'{}'), coalesce(e.fecha_registro, c.fecha_registro), e.etapa_excel);
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.candidatos (clave, origen, en_excel, fila_excel, nombre, cedula, telefono, correo, zona, direccion, vehiculo, documentos, datos_extra, fecha_registro, etapa, etapa_excel)
  SELECT e.clave, 'excel', true, e.fila_excel, trim(e.nombre), coalesce(e.cedula,''), coalesce(e.telefono,''), coalesce(e.correo,''),
    coalesce(e.zona,''), coalesce(e.direccion,''), coalesce(e.vehiculo,''), coalesce(e.documentos,'[]'), coalesce(e.datos_extra,'{}'), coalesce(e.fecha_registro, now()),
    coalesce(e.etapa_excel,'Propuesta'), e.etapa_excel
  FROM _entrada e
  WHERE NOT EXISTS (SELECT 1 FROM public.candidatos c WHERE c.clave = e.clave);
  GET DIAGNOSTICS _nuevos = ROW_COUNT;

  -- Una hoja vacía o ilegible no debe vaciar la lista.
  IF _total > 0 THEN
    UPDATE public.candidatos c SET en_excel = false
    WHERE c.origen = 'excel' AND c.en_excel AND NOT EXISTS (SELECT 1 FROM _entrada e WHERE e.clave = c.clave);
    GET DIAGNOSTICS _retirados = ROW_COUNT;
  ELSE
    _retirados := 0;
  END IF;

  UPDATE public.reclutamiento_fuente SET ultima_sincronizacion = now(), ultimo_ok = true, filas_leidas = _total,
    ultimo_mensaje = format('%s filas leídas · %s nuevos · %s actualizados · %s fuera del Excel', _total, _nuevos, _actualizados, _retirados)
  WHERE id = 1;

  RETURN jsonb_build_object('filas', _total, 'nuevos', _nuevos, 'actualizados', _actualizados, 'retirados', _retirados);
END $$;
REVOKE EXECUTE ON FUNCTION public.sincronizar_candidatos(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sincronizar_candidatos(jsonb) TO authenticated, service_role;

-- Deja constancia de un intento fallido (hoja no accesible, formato inválido…) sin tocar los candidatos.
CREATE OR REPLACE FUNCTION public.registrar_error_sincronizacion(_mensaje text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'No tienes permiso para sincronizar candidatos';
  END IF;
  UPDATE public.reclutamiento_fuente SET ultima_sincronizacion = now(), ultimo_ok = false, ultimo_mensaje = left(coalesce(_mensaje,''), 500) WHERE id = 1;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_error_sincronizacion(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_error_sincronizacion(text) TO authenticated, service_role;

-- ============ Resumen por zona y etapa ============
CREATE VIEW public.candidatos_por_zona WITH (security_invoker = true) AS
SELECT coalesce(nullif(trim(zona_asignada),''), nullif(trim(zona),''), 'Sin zona') AS zona,
  count(*) FILTER (WHERE etapa = 'Propuesta')::int AS propuestas,
  count(*) FILTER (WHERE etapa = 'Entrevista')::int AS entrevistas,
  count(*) FILTER (WHERE etapa = 'Capacitación')::int AS capacitaciones,
  count(*) FILTER (WHERE etapa = 'Aprobado')::int AS aprobados,
  count(*) FILTER (WHERE etapa = 'Descartado')::int AS descartados,
  count(*)::int AS total
FROM public.candidatos
GROUP BY 1;
GRANT SELECT ON public.candidatos_por_zona TO authenticated;
