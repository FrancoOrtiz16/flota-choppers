-- Justificación de tardanzas por etapa del pedido.
--   · orders_tiempos: Selección = inicio del picking → último producto (o checkout si falta);
--     Caja = último producto (o checkout) → en camino. Sin inicio del picking, la selección se mide desde la llegada
--     al comercio y queda marcada como estimada (seleccion_estimada). entrega_maxima = esperado por distancia × margen.
--   · motivos_demora: catálogo editable en Configuración.
--   · justificaciones: una por pedido y etapa; la crea la base en «pendiente» cuando la etapa pasa el máximo vigente.
--   · tardanzas_pedido: etapas sobre el máximo con su justificación (Feedback, bandeja y diálogo del pedido).
--   · Chopper Score, resúmenes de etapas y pedidos_feedback descuentan o separan las etapas justificadas.

-- ============ Etapas del pedido ============
-- orders_tiempos conserva sus columnas en el mismo orden (las vistas que dependen de ella no cambian)
-- y suma seleccion_estimada y entrega_maxima al final.
DO $$
DECLARE columnas text;
BEGIN
  SELECT string_agg(format('v.%I', attname), ', ' ORDER BY attnum) INTO columnas
  FROM pg_attribute WHERE attrelid = 'public.orders_tiempos'::regclass AND attnum > 0 AND NOT attisdropped;
  EXECUTE format($v$
CREATE OR REPLACE VIEW public.orders_tiempos WITH (security_invoker = true) AS
SELECT %s, v.seleccion_estimada, v.entrega_maxima FROM (
SELECT t.*,
  CASE WHEN t.entrega_cliente > 0 AND t.distancia_km > 0 THEN round(t.distancia_km / (t.entrega_cliente / 60), 1) END AS velocidad_kmh,
  e.esperada AS entrega_esperada,
  CASE WHEN t.entrega_cliente IS NOT NULL THEN round(t.entrega_cliente - e.esperada, 1) END AS entrega_desvio,
  CASE WHEN t.entrega_cliente IS NULL OR e.esperada IS NULL THEN NULL
       WHEN t.entrega_cliente = 0 THEN 'Revisar datos'
       WHEN t.distancia_km / (t.entrega_cliente / 60) > 90 THEN 'Revisar datos'
       WHEN t.entrega_cliente <= e.esperada THEN 'A tiempo'
       WHEN t.entrega_cliente <= e.esperada * m.margen THEN 'Aceptable'
       ELSE 'Retraso' END AS estado_entrega,
  CASE WHEN t.tiempo_picking IS NOT NULL AND t.productos_recogidos > 0
       THEN round(t.tiempo_picking / t.productos_recogidos, 2) END AS min_por_producto,
  -- Máximo de la entrega según su distancia: lo mismo que separa «Aceptable» de «Retraso».
  CASE WHEN t.entrega_cliente > 0 AND t.distancia_km / (t.entrega_cliente / 60) <= 90 THEN round(e.esperada * m.margen, 1) END AS entrega_maxima
FROM (
  SELECT o.*, c.nombre AS chopper_nombre, c.flota, c.vehiculo,
    CASE WHEN o.cancelado OR o.tipo_programacion <> 'asap' THEN NULL ELSE public.stage_minutes(o.creado_at, r.primera) END AS espera_asignacion,
    CASE WHEN o.cancelado OR (r.reasignado AND NOT r.hora_conocida) THEN NULL ELSE public.stage_minutes(o.asignado_at, o.picking_at) END AS llegada_comercio,
    CASE WHEN o.cancelado OR r.reasignado AND r.inicio_sel < o.asignado_at THEN NULL ELSE public.stage_minutes(r.inicio_sel, r.fin_sel) END AS seleccion_productos,
    CASE WHEN o.cancelado OR r.reasignado AND r.fin_sel < o.asignado_at THEN NULL ELSE public.stage_minutes(r.fin_sel, o.en_camino_at) END AS caja_pago,
    CASE WHEN o.cancelado OR r.reasignado AND o.en_camino_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.en_camino_at, o.entregado_at) END AS entrega_cliente,
    CASE WHEN o.cancelado OR o.entregado_at IS NULL THEN NULL
         ELSE (SELECT round(extract(epoch FROM o.entregado_at - i.desde)::numeric / 60, 2)
               FROM (SELECT CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(r.primera, o.picking_at) END AS desde) i
               WHERE i.desde IS NOT NULL AND o.entregado_at >= i.desde) END AS tiempo_total,
    CASE WHEN o.cantidad_productos_pedidos > 0 THEN round(o.cantidad_productos_surtidos::numeric / o.cantidad_productos_pedidos * 100, 1) END AS fill_rate,
    CASE WHEN o.cancelado OR r.reasignado AND o.picking_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.picking_at, o.inicio_picking_at) END AS espera_inicio_picking,
    -- El minuto por producto se mide sobre la misma selección.
    CASE WHEN o.cancelado OR r.reasignado AND r.inicio_sel < o.asignado_at THEN NULL ELSE public.stage_minutes(r.inicio_sel, r.fin_sel) END AS tiempo_picking,
    coalesce(o.cantidad_productos_surtidos, o.cantidad_productos_pedidos) AS productos_recogidos,
    r.reasignado,
    CASE WHEN o.cancelado OR NOT r.reasignado OR NOT r.hora_conocida THEN NULL ELSE public.stage_minutes(r.primera, o.asignado_at) END AS tiempo_reasignacion,
    (o.inicio_picking_at IS NULL AND o.picking_at IS NOT NULL) AS seleccion_estimada
  FROM public.orders o
  LEFT JOIN public.choppers c ON c.id = o.chopper_id
  CROSS JOIN LATERAL (
    SELECT least(o.primera_asignacion_at, o.asignado_at) AS primera,
      (o.reasignaciones > 0 OR coalesce(o.primera_asignacion_at < o.asignado_at, false)) AS reasignado,
      -- Se sabe cuándo lo recibió el chopper actual si su asignación es posterior a la primera.
      coalesce(o.asignado_at > o.primera_asignacion_at, false) AS hora_conocida,
      coalesce(o.inicio_picking_at, o.picking_at) AS inicio_sel,
      coalesce(o.ultimo_producto_at, o.checkout_at) AS fin_sel
  ) r
) t
LEFT JOIN public.modelo_entrega m ON m.vehiculo = CASE WHEN t.vehiculo = 'Carro' THEN 'Carro' ELSE 'Moto' END
LEFT JOIN LATERAL (
  SELECT CASE WHEN NOT t.cancelado AND t.distancia_km > 0 AND m.metodo IS NOT NULL
              THEN round(greatest(1, m.base_min + m.min_por_km * t.distancia_km), 1) END AS esperada
) e ON true
) v$v$, columnas);
END $$;

-- ============ Motivos de demora ============
CREATE TABLE public.motivos_demora (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL UNIQUE CHECK (length(trim(nombre)) BETWEEN 1 AND 80),
  descripcion text NOT NULL DEFAULT '' CHECK (length(descripcion) <= 300),
  activo boolean NOT NULL DEFAULT true,
  etapas text[] NOT NULL DEFAULT ARRAY['llegada','seleccion','caja','entrega'] CHECK (cardinality(etapas) > 0 AND etapas <@ ARRAY['llegada','seleccion','caja','entrega']),
  orden smallint NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.motivos_demora TO authenticated;
GRANT ALL ON public.motivos_demora TO service_role;
ALTER TABLE public.motivos_demora ENABLE ROW LEVEL SECURITY;
CREATE POLICY motivos_demora_read ON public.motivos_demora FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY motivos_demora_create ON public.motivos_demora FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY motivos_demora_edit ON public.motivos_demora FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER motivos_demora_updated BEFORE UPDATE ON public.motivos_demora FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER motivos_demora_audit AFTER INSERT OR UPDATE ON public.motivos_demora FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('motivos_demora');

INSERT INTO public.motivos_demora (nombre, descripcion, etapas, orden) VALUES
  ('Tráfico o lluvia', 'Tráfico fuera de lo normal, lluvia o vías cerradas.', ARRAY['llegada','entrega'], 1),
  ('Cola en caja del comercio', 'Fila o demora para pagar en el comercio.', ARRAY['caja'], 2),
  ('Falta de stock o sustituciones', 'Productos agotados o sustituciones consultadas con el cliente.', ARRAY['seleccion','caja'], 3),
  ('Cliente no responde', 'El cliente no contesta para confirmar sustituciones o recibir el pedido.', ARRAY['seleccion','entrega'], 4),
  ('Dirección incorrecta o difícil', 'Dirección errada, incompleta o de difícil acceso.', ARRAY['entrega'], 5),
  ('Reasignación del pedido', 'El pedido pasó de un chopper a otro.', ARRAY['llegada','seleccion','caja','entrega'], 6),
  ('Falla de la app', 'La app no cargó, no marcó la etapa o se cerró.', ARRAY['llegada','seleccion','caja','entrega'], 7),
  ('Pedido grande', 'Muchos productos o productos pesados.', ARRAY['seleccion','caja'], 8),
  ('Otro', 'Explica el motivo en el detalle.', ARRAY['llegada','seleccion','caja','entrega'], 99);

-- ============ Justificaciones ============
CREATE TABLE public.justificaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  etapa text NOT NULL CHECK (etapa IN ('llegada','seleccion','caja','entrega')),
  motivo_id uuid REFERENCES public.motivos_demora(id),
  detalle text NOT NULL DEFAULT '' CHECK (length(detalle) <= 1000),
  adjunto_path text,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','justificado','no_justificado')),
  creado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  creado_at timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actualizado_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pedido_id, etapa),
  CONSTRAINT justificaciones_motivo CHECK (estado <> 'justificado' OR motivo_id IS NOT NULL)
);
CREATE INDEX idx_justificaciones_estado ON public.justificaciones (estado) WHERE estado <> 'justificado';

-- Pedido, etapa y creación los fija la base; cada cambio guarda quién y cuándo. El motivo debe aplicar a la etapa.
CREATE OR REPLACE FUNCTION public.guard_justificaciones() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.creado_por := auth.uid();
    NEW.creado_at := now();
    NEW.actualizado_por := auth.uid();
  ELSE
    NEW.pedido_id := OLD.pedido_id;
    NEW.etapa := OLD.etapa;
    NEW.creado_por := OLD.creado_por;
    NEW.creado_at := OLD.creado_at;
    NEW.actualizado_por := auth.uid();
  END IF;
  NEW.actualizado_at := now();
  NEW.detalle := coalesce(trim(NEW.detalle), '');
  IF NEW.motivo_id IS NOT NULL AND NEW.motivo_id IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.motivo_id END)
     AND NOT EXISTS (SELECT 1 FROM public.motivos_demora m WHERE m.id = NEW.motivo_id AND m.activo AND NEW.etapa = ANY(m.etapas)) THEN
    RAISE EXCEPTION 'El motivo no aplica a esta etapa.';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_justificaciones() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER justificaciones_guard BEFORE INSERT OR UPDATE ON public.justificaciones FOR EACH ROW EXECUTE FUNCTION public.guard_justificaciones();
-- Historial: los cambios de las personas; las pendientes que crea la base no llenan el Historial.
CREATE TRIGGER justificaciones_audit AFTER UPDATE OR DELETE ON public.justificaciones FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('justificaciones');

GRANT SELECT, INSERT, UPDATE ON public.justificaciones TO authenticated;
GRANT ALL ON public.justificaciones TO service_role;
ALTER TABLE public.justificaciones ENABLE ROW LEVEL SECURITY;
-- (SELECT …): el permiso se evalúa una vez por consulta y no en cada fila (las vistas leen muchas justificaciones).
CREATE POLICY justificaciones_read ON public.justificaciones FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY justificaciones_create ON public.justificaciones FOR INSERT TO authenticated WITH CHECK ((SELECT public.es_staff()));
CREATE POLICY justificaciones_edit ON public.justificaciones FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));

-- Imágenes adjuntas (privado).
INSERT INTO storage.buckets (id, name, public) VALUES ('justificaciones', 'justificaciones', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY justificaciones_adjuntos_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'justificaciones' AND public.es_staff());
CREATE POLICY justificaciones_adjuntos_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'justificaciones' AND public.es_staff());

-- ============ Etapas sobre el máximo ============
-- Máximos vigentes el día del pedido (Configuración → Estándares de tiempo): llegada, minuto por producto × productos y caja.
-- La entrega se compara con lo esperado para su distancia × margen (modelo_entrega).
CREATE OR REPLACE FUNCTION public.etapas_sobre_maximo(_dia date, _llegada numeric, _seleccion numeric, _productos numeric, _caja numeric, _entrega numeric, _entrega_maxima numeric)
RETURNS TABLE (etapa text, orden int, minutos numeric, maximo numeric) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT s.etapa, s.orden, s.minutos, s.maximo
  FROM (SELECT 1) x
  LEFT JOIN LATERAL (SELECT * FROM public.estandares_tiempo e WHERE e.vigente_desde <= _dia ORDER BY e.vigente_desde DESC LIMIT 1) e ON true
  CROSS JOIN LATERAL (VALUES
    ('llegada', 1, _llegada, e.max_llegada_min),
    ('seleccion', 2, _seleccion, round(e.max_min_por_producto * nullif(_productos, 0), 1)),
    ('caja', 3, _caja, e.max_caja_min),
    ('entrega', 4, _entrega, _entrega_maxima)
  ) s(etapa, orden, minutos, maximo)
  WHERE s.minutos > s.maximo
$$;
GRANT EXECUTE ON FUNCTION public.etapas_sobre_maximo(date, numeric, numeric, numeric, numeric, numeric, numeric) TO authenticated, service_role;

-- Una fila por etapa sobre el máximo de un pedido no cancelado; sin justificación guardada cuenta como pendiente.
-- dia: el mismo de Feedback (día de Caracas de la entrega). semana: la de la Reunión (lunes de la creación).
CREATE VIEW public.tardanzas_pedido WITH (security_invoker = true) AS
SELECT t.id AS pedido_id, t.codigo_pedido, t.comercio, t.chopper_id, t.chopper_nombre, c.codigo AS chopper_codigo,
  CASE WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas')::date END AS dia,
  public.semana_caracas(coalesce(t.creado_at, t.created_at)) AS semana,
  s.etapa, s.orden, s.minutos, s.maximo, round(s.minutos - s.maximo, 1) AS exceso,
  (s.etapa = 'seleccion' AND t.seleccion_estimada) AS estimado,
  coalesce(j.estado, 'pendiente') AS estado,
  j.id AS justificacion_id, j.motivo_id, m.nombre AS motivo, coalesce(j.detalle, '') AS detalle, j.adjunto_path,
  j.actualizado_at, CASE WHEN j.estado <> 'pendiente' THEN p.nombre END AS actualizado_por_nombre
FROM public.orders_tiempos t
LEFT JOIN public.choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL public.etapas_sobre_maximo(public.dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos,
  t.productos_recogidos, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s
LEFT JOIN public.justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
LEFT JOIN public.profiles p ON p.id = j.actualizado_por
WHERE NOT public.pedido_cancelado(t.cancelado, t.estado_origen);
GRANT SELECT ON public.tardanzas_pedido TO authenticated, service_role;

-- Crea en «pendiente» las justificaciones que faltan (todas, o las de los pedidos indicados).
CREATE OR REPLACE FUNCTION public.crear_justificaciones_pendientes(_pedidos uuid[] DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  INSERT INTO public.justificaciones (pedido_id, etapa)
  SELECT pedido_id, etapa FROM public.tardanzas_pedido
  WHERE justificacion_id IS NULL AND (_pedidos IS NULL OR pedido_id = ANY(_pedidos))
  ON CONFLICT (pedido_id, etapa) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.crear_justificaciones_pendientes(uuid[]) FROM PUBLIC, anon, authenticated;

-- Pedidos nuevos o editados (a mano o por importación) y cambios de estándares generan sus pendientes.
CREATE OR REPLACE FUNCTION public.justificaciones_por_pedidos() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.crear_justificaciones_pendientes(ARRAY(SELECT id FROM nuevos));
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.justificaciones_por_pedidos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_justificaciones_insert AFTER INSERT ON public.orders REFERENCING NEW TABLE AS nuevos FOR EACH STATEMENT EXECUTE FUNCTION public.justificaciones_por_pedidos();
CREATE TRIGGER orders_justificaciones_update AFTER UPDATE ON public.orders REFERENCING NEW TABLE AS nuevos FOR EACH STATEMENT EXECUTE FUNCTION public.justificaciones_por_pedidos();

CREATE OR REPLACE FUNCTION public.justificaciones_por_estandares() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.crear_justificaciones_pendientes(NULL);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.justificaciones_por_estandares() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER estandares_tiempo_justificaciones AFTER INSERT OR UPDATE ON public.estandares_tiempo FOR EACH STATEMENT EXECUTE FUNCTION public.justificaciones_por_estandares();

SELECT public.crear_justificaciones_pendientes(NULL);

-- Guarda la justificación de una etapa sobre el máximo (desde «Editar pedido», la tabla de Feedback o la bandeja).
CREATE OR REPLACE FUNCTION public.guardar_justificacion(_pedido_id uuid, _etapa text, _estado text, _motivo_id uuid DEFAULT NULL, _detalle text DEFAULT '', _adjunto_path text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE jid uuid;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para justificar tardanzas.'; END IF;
  IF _estado NOT IN ('pendiente','justificado','no_justificado') THEN RAISE EXCEPTION 'Estado no válido.'; END IF;
  IF _estado = 'justificado' AND _motivo_id IS NULL THEN RAISE EXCEPTION 'Elige el motivo de la demora.'; END IF;
  IF _adjunto_path IS NOT NULL AND _adjunto_path NOT LIKE _pedido_id::text || '/%' THEN RAISE EXCEPTION 'Adjunto no válido.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.justificaciones WHERE pedido_id = _pedido_id AND etapa = _etapa)
     AND NOT EXISTS (SELECT 1 FROM public.tardanzas_pedido WHERE pedido_id = _pedido_id AND etapa = _etapa) THEN
    RAISE EXCEPTION 'Esa etapa no pasa el máximo.';
  END IF;
  INSERT INTO public.justificaciones (pedido_id, etapa) VALUES (_pedido_id, _etapa) ON CONFLICT (pedido_id, etapa) DO NOTHING;
  UPDATE public.justificaciones SET estado = _estado, motivo_id = _motivo_id, detalle = coalesce(_detalle, ''), adjunto_path = _adjunto_path
  WHERE pedido_id = _pedido_id AND etapa = _etapa
    AND (estado, motivo_id, detalle, adjunto_path) IS DISTINCT FROM (_estado, _motivo_id, coalesce(trim(_detalle), ''), _adjunto_path)
  RETURNING id INTO jid;
  RETURN coalesce(jid, (SELECT id FROM public.justificaciones WHERE pedido_id = _pedido_id AND etapa = _etapa));
END $$;
REVOKE EXECUTE ON FUNCTION public.guardar_justificacion(uuid, text, text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_justificacion(uuid, text, text, uuid, text, text) TO authenticated;

-- ============ Pedidos para feedback ============
-- revisar = alertas (requieren acción: etapa pendiente sobre el máximo, datos imposibles, calificación ≤ 3).
-- avisos = informativo (sin calificación, llegada < 1 min, selección estimada, marcas faltantes, sin productos).
-- tardanzas = etapas sobre el máximo con su estado y motivo.
CREATE OR REPLACE VIEW public.pedidos_feedback WITH (security_invoker = true) AS
SELECT
  t.id, t.codigo_pedido, t.comercio, t.tipo_programacion, x.cancelado, t.motivo_cancelacion, t.estado_origen,
  t.chopper_id, t.chopper_nombre, c.codigo AS chopper_codigo, t.flota,
  coalesce(o.vehiculo_pedido, CASE WHEN t.vehiculo IN ('Moto','Carro') THEN t.vehiculo END) AS vehiculo_pedido, c.tipo AS tipo_chopper,
  t.reasignado, t.reasignaciones,
  t.creado_at, t.asignado_at, t.picking_at AS llegada_comercio_at, t.inicio_picking_at, o.ultimo_producto_at, t.checkout_at, t.en_camino_at, t.entregado_at,
  t.espera_asignacion, t.llegada_comercio, t.espera_inicio_picking AS espera_inicio, t.seleccion_productos AS seleccion, t.caja_pago AS caja,
  t.entrega_cliente AS entrega, t.tiempo_total AS total,
  CASE WHEN o.ultimo_producto_at IS NOT NULL THEN 'ultimo_producto' WHEN t.checkout_at IS NOT NULL THEN 'checkout' END AS fin_seleccion_origen,
  t.cantidad_productos_pedidos AS productos_pedidos, t.cantidad_productos_surtidos AS productos_surtidos, t.productos_eliminados,
  t.reemplazos_ofrecidos, t.reemplazos_aceptados, o.reemplazos_rechazados,
  t.fill_rate, t.productos_recogidos AS productos_seleccion, t.min_por_producto,
  t.distancia_km, t.entrega_esperada AS entrega_esperada_min, t.entrega_desvio AS entrega_desvio_min,
  t.calificacion_cliente, t.comentario_cliente, o.comentarios_predefinidos,
  CASE WHEN x.cancelado THEN '' ELSE array_to_string(array_remove(ARRAY[
    -- Marcas que existen, en orden. En un pedido reasignado, la asignación final puede ser posterior a etapas del chopper anterior.
    CASE WHEN EXISTS (
      SELECT 1 FROM (
        SELECT u.m, lag(u.m) OVER (ORDER BY u.i) AS previa
        FROM unnest(ARRAY[t.creado_at, CASE WHEN NOT t.reasignado THEN t.asignado_at END, t.picking_at, t.inicio_picking_at, t.checkout_at, t.en_camino_at, t.entregado_at]) WITH ORDINALITY AS u(m, i)
        WHERE u.m IS NOT NULL
      ) s WHERE s.m < s.previa) THEN 'marcas fuera de orden' END,
    CASE WHEN o.ultimo_producto_at > t.checkout_at THEN 'último producto después del checkout' END,
    CASE WHEN t.cantidad_productos_surtidos > t.cantidad_productos_pedidos THEN 'surtidos > pedidos' END,
    CASE WHEN t.calificacion_cliente <= 3 THEN 'calificación ' || t.calificacion_cliente END,
    tz.pendientes
  ], NULL), ' | ') END AS revisar,
  CASE WHEN x.cancelado THEN public.dia_pedido(t.creado_at, t.created_at)
       WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas')::date END AS dia,
  CASE WHEN x.cancelado THEN '' ELSE array_to_string(array_remove(ARRAY[
    CASE WHEN t.creado_at IS NULL THEN 'falta marca de tiempo creado_at' END,
    CASE WHEN t.asignado_at IS NULL THEN 'falta marca de tiempo asignado_at' END,
    CASE WHEN t.picking_at IS NULL THEN 'falta marca de tiempo llegada_comercio_at' END,
    CASE WHEN t.seleccion_estimada THEN 'selección estimada (sin inicio del picking)' END,
    CASE WHEN t.checkout_at IS NULL AND o.ultimo_producto_at IS NULL THEN 'falta marca de tiempo checkout_at' END,
    CASE WHEN t.en_camino_at IS NULL THEN 'falta marca de tiempo en_camino_at' END,
    CASE WHEN t.entregado_at IS NULL THEN 'falta marca de tiempo entregado_at' END,
    CASE WHEN t.llegada_comercio < 1 THEN 'llegada < 1 min (ya estaba en el comercio)' END,
    CASE WHEN coalesce(t.cantidad_productos_pedidos, 0) = 0 AND coalesce(t.productos_recogidos, 0) = 0 THEN 'sin productos' END,
    CASE WHEN t.calificacion_cliente IS NULL THEN 'sin calificación' END
  ], NULL), ' | ') END AS avisos,
  t.seleccion_estimada,
  CASE WHEN x.cancelado THEN '[]'::jsonb ELSE coalesce(tz.lista, '[]'::jsonb) END AS tardanzas
FROM public.orders_tiempos t
JOIN public.orders o ON o.id = t.id
LEFT JOIN public.choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL (SELECT public.pedido_cancelado(t.cancelado, t.estado_origen) AS cancelado) x
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object('etapa', s.etapa, 'minutos', s.minutos, 'maximo', s.maximo, 'exceso', round(s.minutos - s.maximo, 1),
      'estado', coalesce(j.estado, 'pendiente'), 'motivo', m.nombre, 'estimado', s.etapa = 'seleccion' AND t.seleccion_estimada) ORDER BY s.orden) AS lista,
    string_agg(CASE WHEN coalesce(j.estado, 'pendiente') = 'pendiente' THEN
      CASE s.etapa WHEN 'llegada' THEN 'llegada' WHEN 'seleccion' THEN 'selección' WHEN 'caja' THEN 'caja' ELSE 'entrega' END || ' sobre el máximo' END, ' | ' ORDER BY s.orden) AS pendientes
  FROM public.etapas_sobre_maximo(public.dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos,
    t.productos_recogidos, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s
  LEFT JOIN public.justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
  LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
) tz ON true;

-- ============ Chopper Score ============
-- Tiempos /25: una etapa justificada cuenta como dentro del máximo.
CREATE OR REPLACE VIEW public.chopper_score_semanal WITH (security_invoker=true) AS
WITH est AS (
 SELECT vehiculo,
 max(maximo_min) FILTER(WHERE etapa='llegada_comercio') llegada,
 max(maximo_min) FILTER(WHERE etapa='caja_pago') caja,
 max(maximo_min) FILTER(WHERE etapa='entrega_cliente') entrega,
 max(maximo_min) FILTER(WHERE etapa='min_por_producto') por_producto
 FROM public.time_standards GROUP BY vehiculo
), ped AS (
 SELECT public.semana_caracas(COALESCE(t.creado_at,t.created_at)) semana, t.chopper_id, t.cancelado, t.fill_rate, t.calificacion_cliente,
 (NOT t.cancelado AND t.entregado_at IS NOT NULL AND NOT public.estado_no_completado(t.estado_origen)) entregado,
 ((COALESCE(t.llegada_comercio<=e.llegada,true) OR 'llegada'=ANY(j.etapas))
  AND (COALESCE(t.seleccion_productos<=e.por_producto*NULLIF(t.cantidad_productos_pedidos,0),true) OR 'seleccion'=ANY(j.etapas))
  AND (COALESCE(t.caja_pago<=e.caja,true) OR 'caja'=ANY(j.etapas))
  AND (COALESCE(t.entrega_cliente<=e.entrega,true) OR 'entrega'=ANY(j.etapas))) a_tiempo
 FROM public.orders_tiempos t LEFT JOIN est e ON e.vehiculo=t.vehiculo
 CROSS JOIN LATERAL (SELECT coalesce(array_agg(etapa),'{}') etapas FROM public.justificaciones WHERE pedido_id=t.id AND estado='justificado') j
 WHERE t.chopper_id IS NOT NULL
), g AS (
 SELECT semana,chopper_id,count(*)::int asignados,count(*) FILTER(WHERE entregado)::int entregados,
 count(*) FILTER(WHERE entregado AND a_tiempo)::int a_tiempo,
 avg(fill_rate) FILTER(WHERE NOT cancelado) fill, avg(calificacion_cliente) FILTER(WHERE NOT cancelado) cal
 FROM ped GROUP BY 1,2
), c AS (
 SELECT g.*, ch.codigo, ch.nombre, ch.flota,
 ((ch.lun IS NOT DISTINCT FROM 'NC')::int+(ch.mar IS NOT DISTINCT FROM 'NC')::int+(ch.mie IS NOT DISTINCT FROM 'NC')::int+(ch.jue IS NOT DISTINCT FROM 'NC')::int+(ch.vie IS NOT DISTINCT FROM 'NC')::int+(ch.sab IS NOT DISTINCT FROM 'NC')::int+(ch.dom IS NOT DISTINCT FROM 'NC')::int) sin_confirmar,
 max(g.entregados) OVER(PARTITION BY g.semana,ch.flota) max_flota
 FROM g JOIN public.choppers ch ON ch.id=g.chopper_id
), p AS (
 SELECT semana,chopper_id,codigo,nombre,flota,asignados,entregados,a_tiempo,sin_confirmar,
 round(cal,2) calificacion, round(fill,1) fill_rate,
 round(COALESCE(cal,4.5)/5*35,2) servicio,
 round(CASE WHEN entregados>0 THEN a_tiempo::numeric/entregados*25 ELSE 0 END,2) tiempos,
 round(entregados::numeric/NULLIF(asignados,0)*10 + LEAST(COALESCE(fill,100),100)/100*10,2) efectividad,
 round(GREATEST(0,10-3*sin_confirmar) + LEAST(10,COALESCE(entregados::numeric/NULLIF(max_flota,0),0)*10),2) compromiso
 FROM c
)
SELECT *, round(servicio+tiempos+efectividad+compromiso,1) score, public.chopper_score_nivel(round(servicio+tiempos+efectividad+compromiso,1)) nivel FROM p;

-- ============ Resúmenes de etapas: real y sin justificadas ============
-- «Sin justificadas» excluye de cada etapa los pedidos con esa etapa justificada.
CREATE OR REPLACE VIEW public.resumen_etapas_semanal WITH (security_invoker = true) AS
SELECT public.semana_caracas(coalesce(t.creado_at, t.created_at)) AS semana,
  round(avg(t.espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(t.llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(t.seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(t.caja_pago)::numeric, 1) AS caja_pago,
  round(avg(t.entrega_cliente)::numeric, 1) AS entrega_cliente,
  round(avg(t.min_por_producto)::numeric, 2) AS min_por_producto,
  count(*) FILTER (WHERE t.reasignado)::int AS reasignados,
  round(avg(t.tiempo_reasignacion)::numeric, 1) AS tiempo_reasignacion,
  round((avg(t.llegada_comercio) FILTER (WHERE NOT 'llegada' = ANY(j.etapas)))::numeric, 1) AS llegada_comercio_sin_justificadas,
  round((avg(t.seleccion_productos) FILTER (WHERE NOT 'seleccion' = ANY(j.etapas)))::numeric, 1) AS seleccion_productos_sin_justificadas,
  round((avg(t.caja_pago) FILTER (WHERE NOT 'caja' = ANY(j.etapas)))::numeric, 1) AS caja_pago_sin_justificadas,
  round((avg(t.entrega_cliente) FILTER (WHERE NOT 'entrega' = ANY(j.etapas)))::numeric, 1) AS entrega_cliente_sin_justificadas,
  count(*) FILTER (WHERE cardinality(j.etapas) > 0)::int AS pedidos_justificados
FROM public.orders_tiempos t
CROSS JOIN LATERAL (SELECT coalesce(array_agg(etapa), '{}') AS etapas FROM public.justificaciones WHERE pedido_id = t.id AND estado = 'justificado') j
WHERE NOT t.cancelado GROUP BY 1;

CREATE OR REPLACE VIEW public.resumen_etapas_mensual WITH (security_invoker = true) AS
SELECT public.mes_caracas(coalesce(t.creado_at, t.created_at)) AS mes,
  round(avg(t.espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(t.llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(t.seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(t.caja_pago)::numeric, 1) AS caja_pago,
  round(avg(t.entrega_cliente)::numeric, 1) AS entrega_cliente,
  round(avg(t.min_por_producto)::numeric, 2) AS min_por_producto,
  count(*) FILTER (WHERE t.reasignado)::int AS reasignados,
  round(avg(t.tiempo_reasignacion)::numeric, 1) AS tiempo_reasignacion,
  round((avg(t.llegada_comercio) FILTER (WHERE NOT 'llegada' = ANY(j.etapas)))::numeric, 1) AS llegada_comercio_sin_justificadas,
  round((avg(t.seleccion_productos) FILTER (WHERE NOT 'seleccion' = ANY(j.etapas)))::numeric, 1) AS seleccion_productos_sin_justificadas,
  round((avg(t.caja_pago) FILTER (WHERE NOT 'caja' = ANY(j.etapas)))::numeric, 1) AS caja_pago_sin_justificadas,
  round((avg(t.entrega_cliente) FILTER (WHERE NOT 'entrega' = ANY(j.etapas)))::numeric, 1) AS entrega_cliente_sin_justificadas,
  count(*) FILTER (WHERE cardinality(j.etapas) > 0)::int AS pedidos_justificados
FROM public.orders_tiempos t
CROSS JOIN LATERAL (SELECT coalesce(array_agg(etapa), '{}') AS etapas FROM public.justificaciones WHERE pedido_id = t.id AND estado = 'justificado') j
WHERE NOT t.cancelado GROUP BY 1;

-- ============ Reunión semanal ============
-- tardanzas: etapas sobre el máximo de la semana con su estado y motivo (sin el detalle escrito ni el adjunto).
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
 FROM public.orders WHERE public.semana_caracas(COALESCE(creado_at,created_at))=_semana GROUP BY 1) r),'[]'::jsonb),
 'comentarios',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.fecha DESC) FROM (
 SELECT COALESCE(o.creado_at,o.created_at) fecha,o.codigo_pedido,COALESCE(c.nombre,'Sin chopper asociado') nombre,COALESCE(c.codigo,'—') codigo,
 o.calificacion_cliente calificacion,NULLIF(btrim(o.comentario_cliente),'') comentario,NULLIF(btrim(o.comentarios_predefinidos),'') predefinidos
 FROM public.orders o LEFT JOIN public.choppers c ON c.id=o.chopper_id
 WHERE public.semana_caracas(COALESCE(o.creado_at,o.created_at))=_semana
 AND (o.calificacion_cliente IS NOT NULL OR NULLIF(btrim(o.comentario_cliente),'') IS NOT NULL OR NULLIF(btrim(o.comentarios_predefinidos),'') IS NOT NULL)) r),'[]'::jsonb),
 'tardanzas',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.estado='pendiente' DESC, r.exceso DESC) FROM (
 SELECT codigo_pedido,COALESCE(chopper_nombre,'Sin chopper asociado') nombre,COALESCE(chopper_codigo,'—') codigo,
 etapa,minutos,maximo,exceso,estimado,estado,motivo
 FROM public.tardanzas_pedido WHERE semana=_semana) r),'[]'::jsonb));
END $$;
