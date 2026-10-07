-- Reasignaciones: cuando un pedido pasa de un chopper a otro, cada etapa se le atribuye solo a quien la hizo.
--   · asignado_at pasa a ser la asignación del chopper actual (el que entregó); primera_asignacion_at, la primera de todas.
--   · Espera de asignación (cliente): creación → primera asignación. Llegada al comercio: última asignación → comercio.
--   · Las etapas que empezaron antes de la última asignación las hizo el chopper anterior: no cuentan para nadie.
--   · Si no se sabe a qué hora lo recibió el chopper actual, su «Llegada al comercio» no se mide (antes se le cargaba la del anterior).
--   · pedido_asignaciones guarda el historial de choppers de cada pedido (se llena solo).
-- El tiempo total para el cliente no cambia. Pedidos sin reasignación: mismos números que antes.

ALTER TABLE public.orders
  ADD COLUMN primera_asignacion_at timestamptz,
  ADD COLUMN reasignaciones integer NOT NULL DEFAULT 0 CHECK (reasignaciones >= 0);
COMMENT ON COLUMN public.orders.primera_asignacion_at IS 'Primera asignación del pedido a un chopper (solo distinta de asignado_at si hubo reasignación).';
COMMENT ON COLUMN public.orders.asignado_at IS 'Asignación al chopper actual (el que entregó). Si hubo reasignación, es la última.';
COMMENT ON COLUMN public.orders.reasignaciones IS 'Veces que el pedido cambió de chopper.';

-- ============ Historial de choppers por pedido ============
CREATE TABLE public.pedido_asignaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  chopper_id uuid NOT NULL REFERENCES public.choppers(id),
  desde timestamptz,
  hasta timestamptz,
  actual boolean NOT NULL DEFAULT true,
  origen text NOT NULL DEFAULT 'Pedido' CHECK (origen IN ('Pedido','Archivo','Corrección')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.pedido_asignaciones IS 'Choppers por los que pasó cada pedido. desde/hasta vacíos = hora desconocida. Archivo = chopper anterior informado en la carga.';
CREATE UNIQUE INDEX pedido_asignaciones_actual ON public.pedido_asignaciones (order_id) WHERE actual;
CREATE INDEX idx_pedido_asignaciones_chopper ON public.pedido_asignaciones (chopper_id);
CREATE INDEX idx_pedido_asignaciones_order ON public.pedido_asignaciones (order_id, created_at);
GRANT SELECT, INSERT ON public.pedido_asignaciones TO authenticated;
GRANT ALL ON public.pedido_asignaciones TO service_role;
ALTER TABLE public.pedido_asignaciones ENABLE ROW LEVEL SECURITY;
CREATE POLICY pedido_asignaciones_read ON public.pedido_asignaciones FOR SELECT TO authenticated USING (public.es_staff());
-- Solo la importación agrega choppers anteriores (no vigentes); el resto lo escribe el trigger de orders.
CREATE POLICY pedido_asignaciones_create ON public.pedido_asignaciones FOR INSERT TO authenticated WITH CHECK (public.es_staff() AND NOT actual AND origen = 'Archivo');

INSERT INTO public.pedido_asignaciones (order_id, chopper_id, desde, origen)
SELECT id, chopper_id, asignado_at, 'Pedido' FROM public.orders WHERE chopper_id IS NOT NULL;

-- Un cambio de chopper es una reasignación, salvo la primera asignación (pedido sin chopper que se vincula)
-- o una corrección de datos (corregir_chopper_pedido). Si la carga no trae la hora de la nueva asignación,
-- la primera asignación queda en la hora anterior y la nueva se considera desconocida.
CREATE OR REPLACE FUNCTION public.orders_reasignacion() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF OLD.chopper_id IS NOT NULL AND NEW.chopper_id IS NOT NULL AND NEW.chopper_id <> OLD.chopper_id
     AND coalesce(current_setting('choppi.correccion_chopper', true), '') <> 'on' THEN
    NEW.primera_asignacion_at := coalesce(NEW.primera_asignacion_at, OLD.asignado_at);
    IF NEW.reasignaciones = OLD.reasignaciones THEN NEW.reasignaciones := OLD.reasignaciones + 1; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_reasignacion() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_reasignacion BEFORE UPDATE OF chopper_id ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_reasignacion();

CREATE OR REPLACE FUNCTION public.orders_historial_asignaciones() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _correccion boolean := coalesce(current_setting('choppi.correccion_chopper', true), '') = 'on';
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.chopper_id IS NOT DISTINCT FROM OLD.chopper_id THEN
    -- Mismo chopper: solo se actualiza la hora de su asignación si cambió.
    IF NEW.asignado_at IS DISTINCT FROM OLD.asignado_at THEN
      UPDATE public.pedido_asignaciones SET desde = NEW.asignado_at
      WHERE order_id = NEW.id AND actual AND (desde IS NULL OR desde IS NOT DISTINCT FROM OLD.asignado_at);
    END IF;
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.chopper_id IS NOT NULL THEN
    IF _correccion OR NEW.chopper_id IS NULL THEN
      DELETE FROM public.pedido_asignaciones WHERE order_id = NEW.id AND actual;
    ELSE
      UPDATE public.pedido_asignaciones SET actual = false, hasta = CASE WHEN NEW.asignado_at > OLD.asignado_at THEN NEW.asignado_at END
      WHERE order_id = NEW.id AND actual;
    END IF;
  END IF;
  IF NEW.chopper_id IS NOT NULL THEN
    INSERT INTO public.pedido_asignaciones (order_id, chopper_id, desde, origen)
    VALUES (NEW.id, NEW.chopper_id,
      CASE WHEN TG_OP = 'INSERT' OR OLD.chopper_id IS NULL OR _correccion OR NEW.asignado_at > OLD.asignado_at THEN NEW.asignado_at END,
      CASE WHEN _correccion THEN 'Corrección' ELSE 'Pedido' END);
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_historial_asignaciones() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_historial_asignaciones AFTER INSERT OR UPDATE OF chopper_id, asignado_at ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_historial_asignaciones();

-- Corregir un chopper mal cargado (no fue una reasignación): no suma reasignaciones ni deja al anterior en el historial.
CREATE OR REPLACE FUNCTION public.corregir_chopper_pedido(_order_id uuid, _chopper_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para editar pedidos'; END IF;
  PERFORM set_config('choppi.correccion_chopper', 'on', true);
  UPDATE public.orders SET chopper_id = _chopper_id WHERE id = _order_id;
  PERFORM set_config('choppi.correccion_chopper', '', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.corregir_chopper_pedido(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corregir_chopper_pedido(uuid, uuid) TO authenticated;

-- ============ Tiempos por etapa ============
-- orders_tiempos expone o.*: con columnas nuevas en orders hay que recrearla (y la vista que depende de ella).
-- Columnas nuevas: reasignado (bool) y tiempo_reasignacion (primera → última asignación, min).
DROP VIEW public.resumen_etapas_mensual;
DROP VIEW public.orders_tiempos;

CREATE VIEW public.orders_tiempos WITH (security_invoker = true) AS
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
       THEN round(t.tiempo_picking / t.productos_recogidos, 2) END AS min_por_producto
FROM (
  SELECT o.*, c.nombre AS chopper_nombre, c.flota, c.vehiculo,
    CASE WHEN o.cancelado OR o.tipo_programacion <> 'asap' THEN NULL ELSE public.stage_minutes(o.creado_at, r.primera) END AS espera_asignacion,
    CASE WHEN o.cancelado OR (r.reasignado AND NOT r.hora_conocida) THEN NULL ELSE public.stage_minutes(o.asignado_at, o.picking_at) END AS llegada_comercio,
    CASE WHEN o.cancelado OR r.reasignado AND o.picking_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.picking_at, o.checkout_at) END AS seleccion_productos,
    CASE WHEN o.cancelado OR r.reasignado AND o.checkout_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.checkout_at, o.en_camino_at) END AS caja_pago,
    CASE WHEN o.cancelado OR r.reasignado AND o.en_camino_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.en_camino_at, o.entregado_at) END AS entrega_cliente,
    CASE WHEN o.cancelado OR o.entregado_at IS NULL THEN NULL
         ELSE (SELECT round(extract(epoch FROM o.entregado_at - i.desde)::numeric / 60, 2)
               FROM (SELECT CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(r.primera, o.picking_at) END AS desde) i
               WHERE i.desde IS NOT NULL AND o.entregado_at >= i.desde) END AS tiempo_total,
    CASE WHEN o.cantidad_productos_pedidos > 0 THEN round(o.cantidad_productos_surtidos::numeric / o.cantidad_productos_pedidos * 100, 1) END AS fill_rate,
    CASE WHEN o.cancelado OR r.reasignado AND o.picking_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.picking_at, o.inicio_picking_at) END AS espera_inicio_picking,
    CASE WHEN o.cancelado OR r.reasignado AND coalesce(o.inicio_picking_at, o.picking_at) < o.asignado_at THEN NULL
         ELSE public.stage_minutes(coalesce(o.inicio_picking_at, o.picking_at), o.checkout_at) END AS tiempo_picking,
    coalesce(o.cantidad_productos_surtidos, o.cantidad_productos_pedidos) AS productos_recogidos,
    r.reasignado,
    CASE WHEN o.cancelado OR NOT r.reasignado OR NOT r.hora_conocida THEN NULL ELSE public.stage_minutes(r.primera, o.asignado_at) END AS tiempo_reasignacion
  FROM public.orders o
  LEFT JOIN public.choppers c ON c.id = o.chopper_id
  CROSS JOIN LATERAL (
    SELECT least(o.primera_asignacion_at, o.asignado_at) AS primera,
      (o.reasignaciones > 0 OR coalesce(o.primera_asignacion_at < o.asignado_at, false)) AS reasignado,
      -- Se sabe cuándo lo recibió el chopper actual si su asignación es posterior a la primera.
      coalesce(o.asignado_at > o.primera_asignacion_at, false) AS hora_conocida
  ) r
) t
LEFT JOIN public.modelo_entrega m ON m.vehiculo = CASE WHEN t.vehiculo = 'Carro' THEN 'Carro' ELSE 'Moto' END
LEFT JOIN LATERAL (
  SELECT CASE WHEN NOT t.cancelado AND t.distancia_km > 0 AND m.metodo IS NOT NULL
              THEN round(greatest(1, m.base_min + m.min_por_km * t.distancia_km), 1) END AS esperada
) e ON true;
GRANT SELECT ON public.orders_tiempos TO authenticated;

-- Igual que antes, más los pedidos reasignados y el tiempo promedio que tardó la reasignación.
CREATE VIEW public.resumen_etapas_mensual WITH (security_invoker = true) AS
SELECT public.mes_caracas(coalesce(creado_at, created_at)) AS mes,
  round(avg(espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(caja_pago)::numeric, 1) AS caja_pago,
  round(avg(entrega_cliente)::numeric, 1) AS entrega_cliente,
  round(avg(min_por_producto)::numeric, 2) AS min_por_producto,
  count(*) FILTER (WHERE reasignado)::int AS reasignados,
  round(avg(tiempo_reasignacion)::numeric, 1) AS tiempo_reasignacion
FROM public.orders_tiempos
WHERE NOT cancelado
GROUP BY 1;
GRANT SELECT ON public.resumen_etapas_mensual TO authenticated;

-- Programados: el total cuenta desde la primera asignación (antes, desde la del chopper que entregó).
CREATE OR REPLACE VIEW public.resumen_entregas WITH (security_invoker = true) AS
WITH base AS (
  SELECT o.tipo_programacion,
    public.estado_no_completado(o.estado_origen) AS otro_estado,
    o.estado_origen IS NULL AS sin_estado,
    extract(epoch FROM o.entregado_at - CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(least(o.primera_asignacion_at, o.asignado_at), o.picking_at) END) / 60 AS minutos
  FROM public.orders o
  WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL
)
SELECT tipo_programacion,
  count(*) FILTER (WHERE NOT otro_estado)::int AS entregados,
  count(*) FILTER (WHERE otro_estado)::int AS con_otro_estado,
  count(*) FILTER (WHERE sin_estado)::int AS sin_estado_origen,
  round((avg(minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS promedio_min,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS mediana_min,
  count(*) FILTER (WHERE NOT otro_estado AND (minutos IS NULL OR minutos < 0 OR minutos > 1440))::int AS sin_tiempo_valido
FROM base
GROUP BY tipo_programacion;
GRANT SELECT ON public.resumen_entregas TO authenticated;

CREATE OR REPLACE VIEW public.resumen_entregas_mensual WITH (security_invoker = true) AS
WITH base AS (
  SELECT public.mes_caracas(coalesce(o.creado_at, o.created_at)) AS mes, o.tipo_programacion,
    public.estado_no_completado(o.estado_origen) AS otro_estado,
    o.estado_origen IS NULL AS sin_estado,
    extract(epoch FROM o.entregado_at - CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(least(o.primera_asignacion_at, o.asignado_at), o.picking_at) END) / 60 AS minutos
  FROM public.orders o
  WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL
)
SELECT mes, tipo_programacion,
  count(*) FILTER (WHERE NOT otro_estado)::int AS entregados,
  count(*) FILTER (WHERE otro_estado)::int AS con_otro_estado,
  count(*) FILTER (WHERE sin_estado)::int AS sin_estado_origen,
  round((avg(minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS promedio_min,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) FILTER (WHERE NOT otro_estado AND minutos BETWEEN 0 AND 1440))::numeric, 1) AS mediana_min,
  count(*) FILTER (WHERE NOT otro_estado AND (minutos IS NULL OR minutos < 0 OR minutos > 1440))::int AS sin_tiempo_valido
FROM base
GROUP BY mes, tipo_programacion;
GRANT SELECT ON public.resumen_entregas_mensual TO authenticated;

-- ============ Importación ============
-- Recibe primera_asignacion_at, reasignaciones y el chopper anterior (id_chopper_anterior / cedula_chopper_anterior).
-- reasignaciones nunca baja al recargar (greatest), para que un archivo sin el dato no borre lo que ya se detectó.
CREATE OR REPLACE FUNCTION public.importar_pedidos_json(_pedidos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE _nuevos int; _actualizados int; _total int; _sin_chopper int; _vias jsonb; _faltan jsonb;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para cargar pedidos'; END IF;
  IF jsonb_typeof(_pedidos) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato de pedidos no válido'; END IF;

  DROP TABLE IF EXISTS pg_temp._p;
  CREATE TEMP TABLE _p ON COMMIT DROP AS
  SELECT DISTINCT ON (trim(x.codigo_pedido)) trim(x.codigo_pedido) AS codigo, x.*, NULL::uuid AS chopper, NULL::text AS via, NULL::uuid AS chopper_ant
  FROM jsonb_to_recordset(_pedidos) AS x(
    codigo_pedido text, id_chopper_sistema text, cedula_chopper text, telefono_chopper text, nombre_chopper text,
    comercio text, tipo_programacion text,
    creado_at timestamptz, primera_asignacion_at timestamptz, asignado_at timestamptz, picking_at timestamptz, inicio_picking_at timestamptz, checkout_at timestamptz, en_camino_at timestamptz, entregado_at timestamptz,
    cantidad_productos_pedidos int, cantidad_productos_surtidos int, productos_eliminados int, reemplazos_ofrecidos int, reemplazos_aceptados int,
    distancia_km numeric, calificacion_cliente int, comentario_cliente text, cancelado boolean, motivo_cancelacion text, estado text, orden int,
    reasignaciones int, id_chopper_anterior text, cedula_chopper_anterior text)
  WHERE coalesce(trim(x.codigo_pedido),'') <> ''
  ORDER BY trim(x.codigo_pedido), x.orden DESC NULLS LAST;
  SELECT count(*) INTO _total FROM _p;

  -- Asignación del chopper.
  UPDATE _p SET chopper = c.id, via = 'ID del sistema' FROM public.choppers c
  WHERE _p.chopper IS NULL AND nullif(trim(_p.id_chopper_sistema),'') IS NOT NULL AND c.id_sistema = trim(_p.id_chopper_sistema);
  UPDATE _p SET chopper = c.id, via = 'Cédula' FROM public.choppers c
  WHERE _p.chopper IS NULL AND regexp_replace(coalesce(_p.cedula_chopper,''), '[^0-9]', '', 'g') <> ''
    AND c.cedula = regexp_replace(_p.cedula_chopper, '[^0-9]', '', 'g');
  UPDATE _p SET chopper = c.id, via = 'Teléfono' FROM public.choppers c
  WHERE _p.chopper IS NULL AND public.normalizar_telefono_ve(_p.telefono_chopper) <> '' AND c.whatsapp = public.normalizar_telefono_ve(_p.telefono_chopper);
  -- Por nombre solo si hay exactamente un chopper con ese nombre.
  UPDATE _p SET chopper = u.id, via = 'Nombre' FROM (
    SELECT lower(trim(nombre)) AS n, (array_agg(id))[1] AS id FROM public.choppers GROUP BY 1 HAVING count(*) = 1
  ) u
  WHERE _p.chopper IS NULL AND lower(trim(coalesce(_p.nombre_chopper,''))) <> '' AND u.n = lower(trim(_p.nombre_chopper));

  -- Chopper anterior (si el archivo lo trae): solo por ID del sistema o cédula, para no adivinar.
  UPDATE _p SET chopper_ant = c.id FROM public.choppers c
  WHERE nullif(trim(_p.id_chopper_anterior),'') IS NOT NULL AND c.id_sistema = trim(_p.id_chopper_anterior);
  UPDATE _p SET chopper_ant = c.id FROM public.choppers c
  WHERE _p.chopper_ant IS NULL AND regexp_replace(coalesce(_p.cedula_chopper_anterior,''), '[^0-9]', '', 'g') <> ''
    AND c.cedula = regexp_replace(_p.cedula_chopper_anterior, '[^0-9]', '', 'g');
  -- Un chopper anterior distinto del que entregó ya es una reasignación, aunque no venga el número.
  UPDATE _p SET reasignaciones = 1
  WHERE reasignaciones IS NULL AND chopper_ant IS NOT NULL AND chopper IS NOT NULL AND chopper_ant <> chopper;

  -- Pedidos existentes: se actualizan solo si algo cambia (así no se llena el Historial al recargar el mismo JSON).
  UPDATE public.orders o SET
    chopper_id = coalesce(p.chopper, o.chopper_id),
    id_chopper_sistema = coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
    cedula_chopper = coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
    comercio = coalesce(nullif(trim(p.comercio),''), o.comercio),
    tipo_programacion = coalesce(p.tipo_programacion, o.tipo_programacion),
    creado_at = coalesce(p.creado_at, o.creado_at), primera_asignacion_at = coalesce(p.primera_asignacion_at, o.primera_asignacion_at),
    reasignaciones = greatest(p.reasignaciones, o.reasignaciones), asignado_at = coalesce(p.asignado_at, o.asignado_at),
    picking_at = coalesce(p.picking_at, o.picking_at), inicio_picking_at = coalesce(p.inicio_picking_at, o.inicio_picking_at), checkout_at = coalesce(p.checkout_at, o.checkout_at),
    en_camino_at = coalesce(p.en_camino_at, o.en_camino_at), entregado_at = coalesce(p.entregado_at, o.entregado_at),
    cantidad_productos_pedidos = coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos),
    cantidad_productos_surtidos = coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
    productos_eliminados = coalesce(p.productos_eliminados, o.productos_eliminados),
    reemplazos_ofrecidos = coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
    reemplazos_aceptados = coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados),
    distancia_km = coalesce(p.distancia_km, o.distancia_km),
    calificacion_cliente = coalesce(p.calificacion_cliente, o.calificacion_cliente),
    comentario_cliente = coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
    cancelado = coalesce(p.cancelado, o.cancelado),
    motivo_cancelacion = coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
    estado_origen = coalesce(nullif(trim(p.estado),''), o.estado_origen)
  FROM _p p
  WHERE o.codigo_pedido = p.codigo
    AND (o.chopper_id, o.id_chopper_sistema, o.cedula_chopper, o.comercio, o.tipo_programacion, o.creado_at, o.primera_asignacion_at, o.reasignaciones, o.asignado_at, o.picking_at, o.inicio_picking_at,
         o.checkout_at, o.en_camino_at, o.entregado_at, o.cantidad_productos_pedidos, o.cantidad_productos_surtidos, o.productos_eliminados,
         o.reemplazos_ofrecidos, o.reemplazos_aceptados, o.distancia_km, o.calificacion_cliente, o.comentario_cliente, o.cancelado, o.motivo_cancelacion, o.estado_origen)
    IS DISTINCT FROM
        (coalesce(p.chopper, o.chopper_id), coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
         coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
         coalesce(nullif(trim(p.comercio),''), o.comercio), coalesce(p.tipo_programacion, o.tipo_programacion),
         coalesce(p.creado_at, o.creado_at), coalesce(p.primera_asignacion_at, o.primera_asignacion_at),
         greatest(p.reasignaciones, o.reasignaciones), coalesce(p.asignado_at, o.asignado_at), coalesce(p.picking_at, o.picking_at), coalesce(p.inicio_picking_at, o.inicio_picking_at),
         coalesce(p.checkout_at, o.checkout_at), coalesce(p.en_camino_at, o.en_camino_at), coalesce(p.entregado_at, o.entregado_at),
         coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos), coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
         coalesce(p.productos_eliminados, o.productos_eliminados), coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
         coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados), coalesce(p.distancia_km, o.distancia_km),
         coalesce(p.calificacion_cliente, o.calificacion_cliente), coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
         coalesce(p.cancelado, o.cancelado), coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
         coalesce(nullif(trim(p.estado),''), o.estado_origen));
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.orders (codigo_pedido, chopper_id, id_chopper_sistema, cedula_chopper, comercio, tipo_programacion,
    creado_at, primera_asignacion_at, reasignaciones, asignado_at, picking_at, inicio_picking_at, checkout_at, en_camino_at, entregado_at,
    cantidad_productos_pedidos, cantidad_productos_surtidos, productos_eliminados, reemplazos_ofrecidos, reemplazos_aceptados,
    distancia_km, calificacion_cliente, comentario_cliente, cancelado, motivo_cancelacion, estado_origen)
  SELECT p.codigo, p.chopper, nullif(trim(p.id_chopper_sistema),''), nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''),
    coalesce(nullif(trim(p.comercio),''), 'Sin comercio'), coalesce(p.tipo_programacion, 'asap'),
    p.creado_at, p.primera_asignacion_at, coalesce(p.reasignaciones, 0), p.asignado_at, p.picking_at, p.inicio_picking_at, p.checkout_at, p.en_camino_at, p.entregado_at,
    p.cantidad_productos_pedidos, p.cantidad_productos_surtidos, p.productos_eliminados, p.reemplazos_ofrecidos, p.reemplazos_aceptados,
    p.distancia_km, p.calificacion_cliente, nullif(trim(p.comentario_cliente),''), coalesce(p.cancelado, false), nullif(trim(p.motivo_cancelacion),''), nullif(trim(p.estado),'')
  FROM _p p
  WHERE NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.codigo_pedido = p.codigo);
  GET DIAGNOSTICS _nuevos = ROW_COUNT;

  -- El chopper anterior queda en el historial (antes del actual) si todavía no estaba.
  INSERT INTO public.pedido_asignaciones (order_id, chopper_id, desde, hasta, actual, origen)
  SELECT o.id, p.chopper_ant, least(o.primera_asignacion_at, o.asignado_at),
    CASE WHEN o.asignado_at > o.primera_asignacion_at THEN o.asignado_at END, false, 'Archivo'
  FROM _p p JOIN public.orders o ON o.codigo_pedido = p.codigo
  WHERE p.chopper_ant IS NOT NULL AND p.chopper_ant IS DISTINCT FROM o.chopper_id
    AND NOT EXISTS (SELECT 1 FROM public.pedido_asignaciones a WHERE a.order_id = o.id AND a.chopper_id = p.chopper_ant);

  SELECT count(*) INTO _sin_chopper FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.chopper_id IS NULL;
  SELECT coalesce(jsonb_object_agg(via, n), '{}') INTO _vias FROM (SELECT via, count(*) AS n FROM _p WHERE via IS NOT NULL GROUP BY via) v;
  SELECT coalesce(jsonb_agg(o.codigo_pedido ORDER BY o.codigo_pedido), '[]') INTO _faltan
  FROM (SELECT o.codigo_pedido FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.chopper_id IS NULL ORDER BY 1 LIMIT 50) o;

  RETURN jsonb_build_object('total', _total, 'nuevos', _nuevos, 'actualizados', _actualizados, 'sin_cambios', _total - _nuevos - _actualizados,
    'sin_chopper', _sin_chopper, 'asignados_por', _vias, 'codigos_sin_chopper', _faltan,
    'reasignados', (SELECT count(*) FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.reasignaciones > 0 OR o.primera_asignacion_at < o.asignado_at));
END $$;
REVOKE EXECUTE ON FUNCTION public.importar_pedidos_json(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_pedidos_json(jsonb) TO authenticated;
