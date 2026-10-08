-- «bolsas_choppi» del JSON de Tiempos: cuántas bolsas usó el pedido. Antes el importador lo ignoraba y solo se
-- descontaba el consumo fijo del producto. Ahora un producto (marcado en Stock → Productos) toma esa cantidad.
-- Sigue valiendo «Descontar pedidos desde»: los pedidos anteriores a esa fecha no descuentan.

ALTER TABLE public.productos ADD COLUMN bolsas_json boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX productos_bolsas_json_unico ON public.productos (bolsas_json) WHERE bolsas_json;
COMMENT ON COLUMN public.productos.bolsas_json IS 'Recibe la cantidad «bolsas» del JSON de Tiempos en lugar de consumo_por_pedido.';
-- Si hay un único producto activo que es bolsa, se marca solo.
UPDATE public.productos SET bolsas_json = true
WHERE id = (SELECT (array_agg(id))[1] FROM public.productos WHERE activo AND (codigo LIKE 'BOLSA%' OR nombre ILIKE '%bolsa%') HAVING count(*) = 1);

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
    reasignaciones int, id_chopper_anterior text, cedula_chopper_anterior text, bolsas int)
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
