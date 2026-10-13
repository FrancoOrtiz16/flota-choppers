-- Feedback semanal: un solo cálculo de etapas para el resumen por chopper, el generador y el CSV del reporte.
--   · orders gana las marcas y datos que faltaban: último producto confirmado, reemplazos rechazados,
--     comentarios predefinidos del cliente y el vehículo usado en el pedido (para choppers «Ambos»).
--   · pedidos_feedback: una fila por pedido con las etapas de orders_tiempos (el estándar del servicio, el mismo del perfil),
--     el día de Caracas para filtrar y la columna «revisar» con los problemas de datos.
--   · estandares_tiempo: metas y máximos con fecha de vigencia (un solo lugar; reemplaza los valores fijos del generador).
--   · metas_chopper: hasta 4 metas por chopper y semana, que el export siguiente muestra como metas de la semana anterior.
--   · importar_pedidos_json acepta los campos nuevos y, como antes, una celda vacía no borra lo que ya había.
-- orders_tiempos (Tiempos y perfil del chopper) no cambia: el feedback se rige por él.

ALTER TABLE public.orders
  ADD COLUMN ultimo_producto_at timestamptz,
  ADD COLUMN reemplazos_rechazados integer CHECK (reemplazos_rechazados >= 0),
  ADD COLUMN comentarios_predefinidos text,
  ADD COLUMN vehiculo_pedido text CHECK (vehiculo_pedido IN ('Moto','Carro'));
COMMENT ON COLUMN public.orders.ultimo_producto_at IS 'Hora en que se confirmó el último producto (fin real de la selección).';
COMMENT ON COLUMN public.orders.comentarios_predefinidos IS 'Comentarios predefinidos que eligió el cliente, separados por « | ».';
COMMENT ON COLUMN public.orders.vehiculo_pedido IS 'Vehículo usado en este pedido. Vacío = el del chopper (si no es «Ambos»).';

-- ============ Estándares de tiempo con vigencia ============
CREATE TABLE public.estandares_tiempo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vigente_desde date NOT NULL UNIQUE,
  meta_llegada_min numeric NOT NULL CHECK (meta_llegada_min > 0),
  max_llegada_min numeric NOT NULL CHECK (max_llegada_min > 0),
  meta_caja_min numeric NOT NULL CHECK (meta_caja_min > 0),
  max_caja_min numeric NOT NULL CHECK (max_caja_min > 0),
  meta_min_por_producto numeric NOT NULL CHECK (meta_min_por_producto > 0),
  max_min_por_producto numeric NOT NULL CHECK (max_min_por_producto > 0),
  nota_llegada_carro text NOT NULL DEFAULT 'En carro es normal estar algo sobre la meta.',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT estandares_meta_max CHECK (meta_llegada_min <= max_llegada_min AND meta_caja_min <= max_caja_min AND meta_min_por_producto <= max_min_por_producto)
);
COMMENT ON TABLE public.estandares_tiempo IS 'Metas y máximos del feedback. Vale la fila con la vigencia más reciente que no sea posterior al día evaluado. La entrega se compara con lo esperado según la distancia (modelo_entrega).';
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estandares_tiempo TO authenticated;
GRANT ALL ON public.estandares_tiempo TO service_role;
ALTER TABLE public.estandares_tiempo ENABLE ROW LEVEL SECURITY;
CREATE POLICY estandares_tiempo_read ON public.estandares_tiempo FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY estandares_tiempo_create ON public.estandares_tiempo FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY estandares_tiempo_edit ON public.estandares_tiempo FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY estandares_tiempo_remove ON public.estandares_tiempo FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER estandares_tiempo_updated BEFORE UPDATE ON public.estandares_tiempo FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.estandares_tiempo (vigente_desde, meta_llegada_min, max_llegada_min, meta_caja_min, max_caja_min, meta_min_por_producto, max_min_por_producto)
VALUES ('2026-01-01', 15, 20, 10, 15, 2, 3);

-- ============ Metas por chopper y semana ============
CREATE TABLE public.metas_chopper (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chopper_id uuid NOT NULL REFERENCES public.choppers(id) ON DELETE CASCADE,
  -- Lunes de la semana evaluada en el feedback; la meta se trabaja la semana siguiente.
  semana date NOT NULL CHECK (extract(isodow FROM semana) = 1),
  orden smallint NOT NULL CHECK (orden BETWEEN 1 AND 4),
  texto text NOT NULL CHECK (length(trim(texto)) > 0),
  metrica text CHECK (metrica IN ('espera_asignacion','llegada_comercio','espera_inicio','seleccion','caja','entrega','total','min_por_producto','fill_rate','calificacion_cliente','entrega_desvio_min')),
  operador text CHECK (operador IN ('<=','<','>=','>','=')),
  valor numeric,
  creado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chopper_id, semana, orden),
  CONSTRAINT metas_chopper_condicion CHECK ((metrica IS NULL) = (operador IS NULL) AND (metrica IS NULL) = (valor IS NULL))
);
CREATE INDEX idx_metas_chopper_semana ON public.metas_chopper (semana, chopper_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.metas_chopper TO authenticated;
GRANT ALL ON public.metas_chopper TO service_role;
ALTER TABLE public.metas_chopper ENABLE ROW LEVEL SECURITY;
CREATE POLICY metas_chopper_read ON public.metas_chopper FOR SELECT TO authenticated USING (public.es_staff());
CREATE POLICY metas_chopper_create ON public.metas_chopper FOR INSERT TO authenticated WITH CHECK (public.es_staff());
CREATE POLICY metas_chopper_edit ON public.metas_chopper FOR UPDATE TO authenticated USING (public.es_staff()) WITH CHECK (public.es_staff());
CREATE POLICY metas_chopper_remove ON public.metas_chopper FOR DELETE TO authenticated USING (public.es_staff());
CREATE TRIGGER metas_chopper_updated BEFORE UPDATE ON public.metas_chopper FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ Pedidos para feedback ============
-- El estándar del servicio es el cálculo de orders_tiempos (Tiempos y perfil del chopper): el feedback lo sigue tal cual,
-- con los mismos minutos, reglas de reasignación y entrega esperada. Aquí solo se agregan los datos del CSV:
--   seleccion = llegada al comercio → checkout          caja = checkout → en camino
--   espera_inicio = llegada al comercio → 1.er producto  min_por_producto = 1.er producto → checkout ÷ productos recogidos
--   total = asap: creado → entregado; programado: primera asignación → entregado
-- dia: día de Caracas de la entrega; para cancelados, de la creación.
CREATE VIEW public.pedidos_feedback WITH (security_invoker = true) AS
SELECT
  t.id, t.codigo_pedido, t.comercio, t.tipo_programacion, x.cancelado, t.motivo_cancelacion, t.estado_origen,
  t.chopper_id, t.chopper_nombre, c.codigo AS chopper_codigo, t.flota,
  coalesce(o.vehiculo_pedido, CASE WHEN t.vehiculo IN ('Moto','Carro') THEN t.vehiculo END) AS vehiculo_pedido, c.tipo AS tipo_chopper,
  t.reasignado, t.reasignaciones,
  t.creado_at, t.asignado_at, t.picking_at AS llegada_comercio_at, t.inicio_picking_at, o.ultimo_producto_at, t.checkout_at, t.en_camino_at, t.entregado_at,
  t.espera_asignacion, t.llegada_comercio, t.espera_inicio_picking AS espera_inicio, t.seleccion_productos AS seleccion, t.caja_pago AS caja,
  t.entrega_cliente AS entrega, t.tiempo_total AS total,
  CASE WHEN t.checkout_at IS NOT NULL THEN 'checkout' END AS fin_seleccion_origen,
  t.cantidad_productos_pedidos AS productos_pedidos, t.cantidad_productos_surtidos AS productos_surtidos, t.productos_eliminados,
  t.reemplazos_ofrecidos, t.reemplazos_aceptados, o.reemplazos_rechazados,
  t.fill_rate, t.productos_recogidos AS productos_seleccion, t.min_por_producto,
  t.distancia_km, t.entrega_esperada AS entrega_esperada_min, t.entrega_desvio AS entrega_desvio_min,
  t.calificacion_cliente, t.comentario_cliente, o.comentarios_predefinidos,
  CASE WHEN x.cancelado THEN '' ELSE array_to_string(array_remove(ARRAY[
    CASE WHEN t.creado_at IS NULL THEN 'falta marca de tiempo creado_at' END,
    CASE WHEN t.asignado_at IS NULL THEN 'falta marca de tiempo asignado_at' END,
    CASE WHEN t.picking_at IS NULL THEN 'falta marca de tiempo llegada_comercio_at' END,
    CASE WHEN t.inicio_picking_at IS NULL THEN 'falta marca de tiempo inicio_picking_at' END,
    CASE WHEN t.checkout_at IS NULL THEN 'falta marca de tiempo checkout_at' END,
    CASE WHEN t.en_camino_at IS NULL THEN 'falta marca de tiempo en_camino_at' END,
    CASE WHEN t.entregado_at IS NULL THEN 'falta marca de tiempo entregado_at' END,
    -- Marcas que existen, en orden. En un pedido reasignado, la asignación final puede ser posterior a etapas del chopper anterior.
    CASE WHEN EXISTS (
      SELECT 1 FROM (
        SELECT u.m, lag(u.m) OVER (ORDER BY u.i) AS previa
        FROM unnest(ARRAY[t.creado_at, CASE WHEN NOT t.reasignado THEN t.asignado_at END, t.picking_at, t.inicio_picking_at, t.checkout_at, t.en_camino_at, t.entregado_at]) WITH ORDINALITY AS u(m, i)
        WHERE u.m IS NOT NULL
      ) s WHERE s.m < s.previa) THEN 'marcas fuera de orden' END,
    CASE WHEN t.llegada_comercio < 1 THEN 'llegada < 1 min (ya estaba en el comercio)' END,
    CASE WHEN o.ultimo_producto_at > t.checkout_at THEN 'último producto después del checkout' END,
    CASE WHEN coalesce(t.cantidad_productos_pedidos, 0) = 0 AND coalesce(t.productos_recogidos, 0) = 0 THEN 'sin productos' END,
    CASE WHEN t.calificacion_cliente IS NULL THEN 'sin calificación' END
  ], NULL), ' | ') END AS revisar,
  CASE WHEN x.cancelado THEN public.dia_pedido(t.creado_at, t.created_at)
       WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas')::date END AS dia
FROM public.orders_tiempos t
JOIN public.orders o ON o.id = t.id
LEFT JOIN public.choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL (SELECT public.pedido_cancelado(t.cancelado, t.estado_origen) AS cancelado) x;
GRANT SELECT ON public.pedidos_feedback TO authenticated;

-- ============ Importación ============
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
    creado_at timestamptz, primera_asignacion_at timestamptz, asignado_at timestamptz, picking_at timestamptz, inicio_picking_at timestamptz, ultimo_producto_at timestamptz, checkout_at timestamptz, en_camino_at timestamptz, entregado_at timestamptz,
    cantidad_productos_pedidos int, cantidad_productos_surtidos int, productos_eliminados int, reemplazos_ofrecidos int, reemplazos_aceptados int, reemplazos_rechazados int,
    distancia_km numeric, calificacion_cliente int, comentario_cliente text, comentarios_predefinidos text, vehiculo_pedido text,
    cancelado boolean, motivo_cancelacion text, estado text, orden int,
    reasignaciones int, id_chopper_anterior text, cedula_chopper_anterior text, bolsas int)
  WHERE coalesce(trim(x.codigo_pedido),'') <> ''
  ORDER BY trim(x.codigo_pedido), x.orden DESC NULLS LAST;
  SELECT count(*) INTO _total FROM _p;
  UPDATE _p SET vehiculo_pedido = NULL WHERE vehiculo_pedido NOT IN ('Moto','Carro');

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

  -- Pedidos existentes: solo se pisan los campos que vienen con valor, y solo si algo cambia
  -- (así no se llena el Historial al recargar el mismo archivo).
  UPDATE public.orders o SET
    chopper_id = coalesce(p.chopper, o.chopper_id),
    id_chopper_sistema = coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
    cedula_chopper = coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
    comercio = coalesce(nullif(trim(p.comercio),''), o.comercio),
    tipo_programacion = coalesce(p.tipo_programacion, o.tipo_programacion),
    creado_at = coalesce(p.creado_at, o.creado_at), primera_asignacion_at = coalesce(p.primera_asignacion_at, o.primera_asignacion_at),
    reasignaciones = greatest(p.reasignaciones, o.reasignaciones), asignado_at = coalesce(p.asignado_at, o.asignado_at),
    picking_at = coalesce(p.picking_at, o.picking_at), inicio_picking_at = coalesce(p.inicio_picking_at, o.inicio_picking_at),
    ultimo_producto_at = coalesce(p.ultimo_producto_at, o.ultimo_producto_at), checkout_at = coalesce(p.checkout_at, o.checkout_at),
    en_camino_at = coalesce(p.en_camino_at, o.en_camino_at), entregado_at = coalesce(p.entregado_at, o.entregado_at),
    cantidad_productos_pedidos = coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos),
    cantidad_productos_surtidos = coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
    productos_eliminados = coalesce(p.productos_eliminados, o.productos_eliminados),
    reemplazos_ofrecidos = coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
    reemplazos_aceptados = coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados),
    reemplazos_rechazados = coalesce(p.reemplazos_rechazados, o.reemplazos_rechazados),
    distancia_km = coalesce(p.distancia_km, o.distancia_km),
    calificacion_cliente = coalesce(p.calificacion_cliente, o.calificacion_cliente),
    comentario_cliente = coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
    comentarios_predefinidos = coalesce(nullif(trim(p.comentarios_predefinidos),''), o.comentarios_predefinidos),
    vehiculo_pedido = coalesce(p.vehiculo_pedido, o.vehiculo_pedido),
    cancelado = coalesce(p.cancelado, o.cancelado),
    motivo_cancelacion = coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
    estado_origen = coalesce(nullif(trim(p.estado),''), o.estado_origen)
  FROM _p p
  WHERE o.codigo_pedido = p.codigo
    AND (o.chopper_id, o.id_chopper_sistema, o.cedula_chopper, o.comercio, o.tipo_programacion, o.creado_at, o.primera_asignacion_at, o.reasignaciones, o.asignado_at, o.picking_at, o.inicio_picking_at,
         o.ultimo_producto_at, o.checkout_at, o.en_camino_at, o.entregado_at, o.cantidad_productos_pedidos, o.cantidad_productos_surtidos, o.productos_eliminados,
         o.reemplazos_ofrecidos, o.reemplazos_aceptados, o.reemplazos_rechazados, o.distancia_km, o.calificacion_cliente, o.comentario_cliente,
         o.comentarios_predefinidos, o.vehiculo_pedido, o.cancelado, o.motivo_cancelacion, o.estado_origen)
    IS DISTINCT FROM
        (coalesce(p.chopper, o.chopper_id), coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
         coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
         coalesce(nullif(trim(p.comercio),''), o.comercio), coalesce(p.tipo_programacion, o.tipo_programacion),
         coalesce(p.creado_at, o.creado_at), coalesce(p.primera_asignacion_at, o.primera_asignacion_at),
         greatest(p.reasignaciones, o.reasignaciones), coalesce(p.asignado_at, o.asignado_at), coalesce(p.picking_at, o.picking_at), coalesce(p.inicio_picking_at, o.inicio_picking_at),
         coalesce(p.ultimo_producto_at, o.ultimo_producto_at), coalesce(p.checkout_at, o.checkout_at), coalesce(p.en_camino_at, o.en_camino_at), coalesce(p.entregado_at, o.entregado_at),
         coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos), coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
         coalesce(p.productos_eliminados, o.productos_eliminados), coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
         coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados), coalesce(p.reemplazos_rechazados, o.reemplazos_rechazados), coalesce(p.distancia_km, o.distancia_km),
         coalesce(p.calificacion_cliente, o.calificacion_cliente), coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
         coalesce(nullif(trim(p.comentarios_predefinidos),''), o.comentarios_predefinidos), coalesce(p.vehiculo_pedido, o.vehiculo_pedido),
         coalesce(p.cancelado, o.cancelado), coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
         coalesce(nullif(trim(p.estado),''), o.estado_origen));
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.orders (codigo_pedido, chopper_id, id_chopper_sistema, cedula_chopper, comercio, tipo_programacion,
    creado_at, primera_asignacion_at, reasignaciones, asignado_at, picking_at, inicio_picking_at, ultimo_producto_at, checkout_at, en_camino_at, entregado_at,
    cantidad_productos_pedidos, cantidad_productos_surtidos, productos_eliminados, reemplazos_ofrecidos, reemplazos_aceptados, reemplazos_rechazados,
    distancia_km, calificacion_cliente, comentario_cliente, comentarios_predefinidos, vehiculo_pedido, cancelado, motivo_cancelacion, estado_origen)
  SELECT p.codigo, p.chopper, nullif(trim(p.id_chopper_sistema),''), nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''),
    coalesce(nullif(trim(p.comercio),''), 'Sin comercio'), coalesce(p.tipo_programacion, 'asap'),
    p.creado_at, p.primera_asignacion_at, coalesce(p.reasignaciones, 0), p.asignado_at, p.picking_at, p.inicio_picking_at, p.ultimo_producto_at, p.checkout_at, p.en_camino_at, p.entregado_at,
    p.cantidad_productos_pedidos, p.cantidad_productos_surtidos, p.productos_eliminados, p.reemplazos_ofrecidos, p.reemplazos_aceptados, p.reemplazos_rechazados,
    p.distancia_km, p.calificacion_cliente, nullif(trim(p.comentario_cliente),''), nullif(trim(p.comentarios_predefinidos),''), p.vehiculo_pedido,
    coalesce(p.cancelado, false), nullif(trim(p.motivo_cancelacion),''), nullif(trim(p.estado),'')
  FROM _p p
  WHERE NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.codigo_pedido = p.codigo);
  GET DIAGNOSTICS _nuevos = ROW_COUNT;

  -- Bolsas informadas en el archivo: reemplazan el consumo fijo del producto bolsa (los triggers ya pusieron el fijo).
  INSERT INTO public.pedido_productos (order_id, producto_id, cantidad)
  SELECT o.id, pr.id, p.bolsas
  FROM _p p JOIN public.orders o ON o.codigo_pedido = p.codigo
  JOIN public.productos pr ON pr.bolsas_json AND pr.activo AND public.dia_pedido(o.creado_at, o.created_at) >= pr.descontar_desde
  WHERE p.bolsas IS NOT NULL
  ON CONFLICT (order_id, producto_id) DO UPDATE SET cantidad = EXCLUDED.cantidad
  WHERE public.pedido_productos.cantidad IS DISTINCT FROM EXCLUDED.cantidad;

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
