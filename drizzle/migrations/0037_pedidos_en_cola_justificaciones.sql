CREATE OR REPLACE FUNCTION public.revisar_justificaciones_lotes(_claves text[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
IF auth.uid() IS NOT NULL AND NOT public.es_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
RETURN public.crear_justificaciones_pendientes(ARRAY(SELECT o.id FROM public.orders o WHERE o.pedidos_en_lote > 1
AND coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) = ANY(_claves)));
END $$;
REVOKE ALL ON FUNCTION public.revisar_justificaciones_lotes(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revisar_justificaciones_lotes(text[]) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.importar_pedidos_json(_pedidos jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE _r jsonb; _claves text[]; _lotes int; _en_lote int;
BEGIN
_r := public.importar_pedidos_json_base(_pedidos);
WITH archivo AS (
SELECT DISTINCT ON (btrim(a.codigo_pedido)) btrim(a.codigo_pedido) AS codigo, nullif(btrim(a.cliente_id),'') AS cliente_id, nullif(btrim(a.lote_id),'') AS lote_id,
CASE WHEN a.posicion_en_lote BETWEEN 1 AND 50 THEN a.posicion_en_lote END AS pos,
CASE WHEN a.pedidos_en_lote BETWEEN 1 AND 50 THEN a.pedidos_en_lote END AS total
FROM jsonb_to_recordset(_pedidos) AS a(codigo_pedido text, cliente_id text, lote_id text, posicion_en_lote int, pedidos_en_lote int, orden int)
WHERE coalesce(btrim(a.codigo_pedido),'') <> ''
ORDER BY btrim(a.codigo_pedido), a.orden DESC NULLS LAST
), nuevo AS (
SELECT o.id, coalesce(x.cliente_id, o.cliente_id) AS cliente_id, coalesce(x.lote_id, o.lote_id) AS lote_id,
CASE WHEN x.lote_id IS NOT NULL THEN x.pos ELSE o.posicion_en_lote END AS pos,
CASE WHEN x.lote_id IS NOT NULL THEN coalesce(x.total, 1) ELSE o.pedidos_en_lote END AS total,
o.lote_manual OR x.lote_id IS NOT NULL AS manual
FROM archivo x JOIN public.orders o ON o.codigo_pedido = x.codigo
WHERE x.cliente_id IS NOT NULL OR x.lote_id IS NOT NULL
)
UPDATE public.orders o SET cliente_id = nv.cliente_id, lote_id = nv.lote_id, posicion_en_lote = nv.pos, pedidos_en_lote = nv.total, lote_manual = nv.manual
FROM nuevo nv WHERE nv.id = o.id
AND (o.cliente_id, o.lote_id, o.posicion_en_lote, o.pedidos_en_lote, o.lote_manual) IS DISTINCT FROM (nv.cliente_id, nv.lote_id, nv.pos, nv.total, nv.manual);
SELECT coalesce(array_agg(DISTINCT coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text)), '{}') INTO _claves
FROM jsonb_to_recordset(_pedidos) AS a(codigo_pedido text) JOIN public.orders o ON o.codigo_pedido = btrim(a.codigo_pedido)
WHERE coalesce(nullif(btrim(o.id_chopper_sistema),''), o.chopper_id::text) IS NOT NULL AND (o.cliente_id IS NOT NULL OR o.lote_id IS NOT NULL);
IF cardinality(_claves) > 0 THEN
PERFORM public.recalcular_lotes(_claves);
PERFORM public.revisar_justificaciones_lotes(_claves);
END IF;
SELECT count(DISTINCT o.lote_id), count(*) INTO _lotes, _en_lote
FROM public.orders o WHERE o.pedidos_en_lote > 1 AND o.codigo_pedido IN (SELECT btrim(y.codigo_pedido) FROM jsonb_to_recordset(_pedidos) AS y(codigo_pedido text));
RETURN _r || jsonb_build_object('lotes', _lotes, 'pedidos_en_lote', _en_lote);
END $$;