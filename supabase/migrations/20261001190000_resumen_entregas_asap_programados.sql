-- Resumen de entregas separado en ASAP y programados, calculado en la base.
-- Antes el Resumen promediaba «creado → entregado» de todos los pedidos: en un programado la creación puede ser
-- horas o días antes de la entrega, e inflaba el promedio. Además contaba como entregado cualquier pedido con hora
-- de entrega, aunque el sistema de origen lo informara como fallido o devuelto.

-- Estado tal como lo informa el sistema de origen (se llena al importar desde JSON).
ALTER TABLE public.orders ADD COLUMN estado_origen text;

-- Estados del sistema de origen que no son una entrega completada.
CREATE OR REPLACE FUNCTION public.estado_no_completado(_estado text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT coalesce(lower(_estado) ~ '(cancel|anulad|rechaz|fallid|fail|devuel|return|retorn|reembols|refund|perdid|lost|incomplet|no entreg|sin entreg|not deliver|undeliver)', false)
$$;

-- La importación guarda también el estado de origen («estado» en el JSON).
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
    creado_at timestamptz, asignado_at timestamptz, picking_at timestamptz, checkout_at timestamptz, en_camino_at timestamptz, entregado_at timestamptz,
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
    picking_at = coalesce(p.picking_at, o.picking_at), checkout_at = coalesce(p.checkout_at, o.checkout_at),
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
    AND (o.chopper_id, o.id_chopper_sistema, o.cedula_chopper, o.comercio, o.tipo_programacion, o.creado_at, o.asignado_at, o.picking_at,
         o.checkout_at, o.en_camino_at, o.entregado_at, o.cantidad_productos_pedidos, o.cantidad_productos_surtidos, o.productos_eliminados,
         o.reemplazos_ofrecidos, o.reemplazos_aceptados, o.distancia_km, o.calificacion_cliente, o.comentario_cliente, o.cancelado, o.motivo_cancelacion, o.estado_origen)
    IS DISTINCT FROM
        (coalesce(p.chopper, o.chopper_id), coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
         coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
         coalesce(nullif(trim(p.comercio),''), o.comercio), coalesce(p.tipo_programacion, o.tipo_programacion),
         coalesce(p.creado_at, o.creado_at), coalesce(p.asignado_at, o.asignado_at), coalesce(p.picking_at, o.picking_at),
         coalesce(p.checkout_at, o.checkout_at), coalesce(p.en_camino_at, o.en_camino_at), coalesce(p.entregado_at, o.entregado_at),
         coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos), coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
         coalesce(p.productos_eliminados, o.productos_eliminados), coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
         coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados), coalesce(p.distancia_km, o.distancia_km),
         coalesce(p.calificacion_cliente, o.calificacion_cliente), coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
         coalesce(p.cancelado, o.cancelado), coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
         coalesce(nullif(trim(p.estado),''), o.estado_origen));
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.orders (codigo_pedido, chopper_id, id_chopper_sistema, cedula_chopper, comercio, tipo_programacion,
    creado_at, asignado_at, picking_at, checkout_at, en_camino_at, entregado_at,
    cantidad_productos_pedidos, cantidad_productos_surtidos, productos_eliminados, reemplazos_ofrecidos, reemplazos_aceptados,
    distancia_km, calificacion_cliente, comentario_cliente, cancelado, motivo_cancelacion, estado_origen)
  SELECT p.codigo, p.chopper, nullif(trim(p.id_chopper_sistema),''), nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''),
    coalesce(nullif(trim(p.comercio),''), 'Sin comercio'), coalesce(p.tipo_programacion, 'asap'),
    p.creado_at, p.asignado_at, p.picking_at, p.checkout_at, p.en_camino_at, p.entregado_at,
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

-- Una fila por tipo (asap / programmed).
-- ASAP: minutos de la creación a la entrega. Programados: de la asignación (o la llegada al comercio) a la entrega.
-- Tiempos negativos o de más de 24 h son errores de datos: no entran en el promedio y se cuentan aparte.
CREATE VIEW public.resumen_entregas WITH (security_invoker = true) AS
WITH base AS (
  SELECT o.tipo_programacion,
    public.estado_no_completado(o.estado_origen) AS otro_estado,
    o.estado_origen IS NULL AS sin_estado,
    extract(epoch FROM o.entregado_at - CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(o.asignado_at, o.picking_at) END) / 60 AS minutos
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

-- Estados de origen que el Resumen dejó fuera, para que se vea qué explica la diferencia.
CREATE VIEW public.resumen_estados_excluidos WITH (security_invoker = true) AS
SELECT estado_origen, count(*)::int AS pedidos
FROM public.orders
WHERE NOT cancelado AND entregado_at IS NOT NULL AND public.estado_no_completado(estado_origen)
GROUP BY estado_origen;
GRANT SELECT ON public.resumen_estados_excluidos TO authenticated;
