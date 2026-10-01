-- Picking por producto: «Inició el picking» es la hora en que el chopper confirmó el primer producto del pedido.
-- Con ella y la cantidad de productos, la base calcula cuánto tardó en recoger cada producto.
-- La «Selección de productos» de siempre (llegada al comercio → caja) no cambia, para no mover el histórico.

ALTER TABLE public.orders ADD COLUMN inicio_picking_at timestamptz;
COMMENT ON COLUMN public.orders.inicio_picking_at IS 'Hora en que se confirmó el primer producto del pedido (inicio real del picking).';

-- orders_tiempos expone o.*: para que incluya la columna nueva hay que recrearla (y la vista que depende de ella).
-- Columnas nuevas al   inal:
--   espera_inicio_picking: llegada al comercio → primer producto confirmado (min).
--   tiempo_picking: primer producto confirmado → caja (min); sin inicio de picking, se mide desde la llegada al comercio.
--   productos_recogidos: productos surtidos (o, si no vienen, los pedidos).
--   min_por_producto: tiempo_picking / productos_recogidos.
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
    CASE WHEN o.cancelado OR o.tipo_programacion <> 'asap' THEN NULL ELSE public.stage_minutes(o.creado_at, o.asignado_at) END AS espera_asignacion,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.asignado_at, o.picking_at) END AS llegada_comercio,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.picking_at, o.checkout_at) END AS seleccion_productos,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.checkout_at, o.en_camino_at) END AS caja_pago,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.en_camino_at, o.entregado_at) END AS entrega_cliente,
    CASE WHEN o.cancelado OR o.creado_at IS NULL OR o.entregado_at IS NULL OR o.entregado_at < o.creado_at THEN NULL
         ELSE round(extract(epoch FROM o.entregado_at - o.creado_at)::numeric / 60, 2) END AS tiempo_total,
    CASE WHEN o.cantidad_productos_pedidos > 0 THEN round(o.cantidad_productos_surtidos::numeric / o.cantidad_productos_pedidos * 100, 1) END AS fill_rate,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(o.picking_at, o.inicio_picking_at) END AS espera_inicio_picking,
    CASE WHEN o.cancelado THEN NULL ELSE public.stage_minutes(coalesce(o.inicio_picking_at, o.picking_at), o.checkout_at) END AS tiempo_picking,
    coalesce(o.cantidad_productos_surtidos, o.cantidad_productos_pedidos) AS productos_recogidos
  FROM public.orders o LEFT JOIN public.choppers c ON c.id = o.chopper_id
) t
LEFT JOIN public.modelo_entrega m ON m.vehiculo = CASE WHEN t.vehiculo = 'Carro' THEN 'Carro' ELSE 'Moto' END
LEFT JOIN LATERAL (
  SELECT CASE WHEN NOT t.cancelado AND t.distancia_km > 0 AND m.metodo IS NOT NULL
              THEN round(greatest(1, m.base_min + m.min_por_km * t.distancia_km), 1) END AS esperada
) e ON true;
GRANT SELECT ON public.orders_tiempos TO authenticated;

-- Igual que antes, más el promedio de minutos por producto.
CREATE VIEW public.resumen_etapas_mensual WITH (security_invoker = true) AS
SELECT public.mes_caracas(coalesce(creado_at, created_at)) AS mes,
  round(avg(espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(caja_pago)::numeric, 1) AS caja_pago,
  round(avg(entrega_cliente)::numeric, 1) AS entrega_cliente,
  round(avg(min_por_producto)::numeric, 2) AS min_por_producto
FROM public.orders_tiempos
WHERE NOT cancelado
GROUP BY 1;
GRANT SELECT ON public.resumen_etapas_mensual TO authenticated;

-- La importación desde JSON también recibe inicio_picking_at.
CREATE OR REPLACE FUNCTION public.importar_pedidos_json(_pedidos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE _nuevos int; _actualizados int; _total int; _sin_chopper int; _vias jsonb; _faltan jsonb;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para cargar pedidos'; END IF;
  IF jsonb_typeof(_pedidos) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato de pedidos no válido'; END IF;

  DROP TABLE IF EXISTS pg_temp._p;
  CREATE TEMP TABLE _p ON COMMIT DROP AS
  SELECT DISTINCT ON (trim(x.codigo_pedido)) trim(x.codigo_pedido) AS codigo, x.*, NULL::uuid AS chopper, NULL::text AS via
  FROM jsonb_to_recordset(_pedidos) AS x(
    codigo_pedido text, id_chopper_sistema text, cedula_chopper text, telefono_chopper text, nombre_chopper text,
    comercio text, tipo_programacion text,
    creado_at timestamptz, asignado_at timestamptz, picking_at timestamptz, inicio_picking_at timestamptz, checkout_at timestamptz, en_camino_at timestamptz, entregado_at timestamptz,
    cantidad_productos_pedidos int, cantidad_productos_surtidos int, productos_eliminados int, reemplazos_ofrecidos int, reemplazos_aceptados int,
    distancia_km numeric, calificacion_cliente int, comentario_cliente text, cancelado boolean, motivo_cancelacion text, estado text, orden int)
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

  -- Pedidos existentes: se actualizan solo si algo cambia (así no se llena el Historial al recargar el mismo JSON).
  UPDATE public.orders o SET
    chopper_id = coalesce(p.chopper, o.chopper_id),
    id_chopper_sistema = coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
    cedula_chopper = coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
    comercio = coalesce(nullif(trim(p.comercio),''), o.comercio),
    tipo_programacion = coalesce(p.tipo_programacion, o.tipo_programacion),
    creado_at = coalesce(p.creado_at, o.creado_at), asignado_at = coalesce(p.asignado_at, o.asignado_at),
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
    AND (o.chopper_id, o.id_chopper_sistema, o.cedula_chopper, o.comercio, o.tipo_programacion, o.creado_at, o.asignado_at, o.picking_at, o.inicio_picking_at,
         o.checkout_at, o.en_camino_at, o.entregado_at, o.cantidad_productos_pedidos, o.cantidad_productos_surtidos, o.productos_eliminados,
         o.reemplazos_ofrecidos, o.reemplazos_aceptados, o.distancia_km, o.calificacion_cliente, o.comentario_cliente, o.cancelado, o.motivo_cancelacion, o.estado_origen)
    IS DISTINCT FROM
        (coalesce(p.chopper, o.chopper_id), coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
         coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
         coalesce(nullif(trim(p.comercio),''), o.comercio), coalesce(p.tipo_programacion, o.tipo_programacion),
         coalesce(p.creado_at, o.creado_at), coalesce(p.asignado_at, o.asignado_at), coalesce(p.picking_at, o.picking_at), coalesce(p.inicio_picking_at, o.inicio_picking_at),
         coalesce(p.checkout_at, o.checkout_at), coalesce(p.en_camino_at, o.en_camino_at), coalesce(p.entregado_at, o.entregado_at),
         coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos), coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
         coalesce(p.productos_eliminados, o.productos_eliminados), coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
         coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados), coalesce(p.distancia_km, o.distancia_km),
         coalesce(p.calificacion_cliente, o.calificacion_cliente), coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
         coalesce(p.cancelado, o.cancelado), coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
         coalesce(nullif(trim(p.estado),''), o.estado_origen));
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.orders (codigo_pedido, chopper_id, id_chopper_sistema, cedula_chopper, comercio, tipo_programacion,
    creado_at, asignado_at, picking_at, inicio_picking_at, checkout_at, en_camino_at, entregado_at,
    cantidad_productos_pedidos, cantidad_productos_surtidos, productos_eliminados, reemplazos_ofrecidos, reemplazos_aceptados,
    distancia_km, calificacion_cliente, comentario_cliente, cancelado, motivo_cancelacion, estado_origen)
  SELECT p.codigo, p.chopper, nullif(trim(p.id_chopper_sistema),''), nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''),
    coalesce(nullif(trim(p.comercio),''), 'Sin comercio'), coalesce(p.tipo_programacion, 'asap'),
    p.creado_at, p.asignado_at, p.picking_at, p.inicio_picking_at, p.checkout_at, p.en_camino_at, p.entregado_at,
    p.cantidad_productos_pedidos, p.cantidad_productos_surtidos, p.productos_eliminados, p.reemplazos_ofrecidos, p.reemplazos_aceptados,
    p.distancia_km, p.calificacion_cliente, nullif(trim(p.comentario_cliente),''), coalesce(p.cancelado, false), nullif(trim(p.motivo_cancelacion),''), nullif(trim(p.estado),'')
  FROM _p p
  WHERE NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.codigo_pedido = p.codigo);
  GET DIAGNOSTICS _nuevos = ROW_COUNT;

  SELECT count(*) INTO _sin_chopper FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.chopper_id IS NULL;
  SELECT coalesce(jsonb_object_agg(via, n), '{}') INTO _vias FROM (SELECT via, count(*) AS n FROM _p WHERE via IS NOT NULL GROUP BY via) v;
  SELECT coalesce(jsonb_agg(o.codigo_pedido ORDER BY o.codigo_pedido), '[]') INTO _faltan
  FROM (SELECT o.codigo_pedido FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.chopper_id IS NULL ORDER BY 1 LIMIT 50) o;

  RETURN jsonb_build_object('total', _total, 'nuevos', _nuevos, 'actualizados', _actualizados, 'sin_cambios', _total - _nuevos - _actualizados,
    'sin_chopper', _sin_chopper, 'asignados_por', _vias, 'codigos_sin_chopper', _faltan);
END $$;
REVOKE EXECUTE ON FUNCTION public.importar_pedidos_json(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_pedidos_json(jsonb) TO authenticated;
