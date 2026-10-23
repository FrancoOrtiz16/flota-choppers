GRANT INSERT ON public.candidatos TO authenticated;
CREATE POLICY candidatos_create_manual ON public.candidatos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin') AND origen = 'manual' AND en_excel = false AND clave LIKE 'manual:%' AND documentos = '[]'::jsonb AND etapa_excel IS NULL);
CREATE OR REPLACE FUNCTION public.recibir_postulacion_basica(_datos jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _inicial text;
BEGIN
 IF jsonb_typeof(_datos) IS DISTINCT FROM 'object' OR length(trim(coalesce(_datos->>'nombre',''))) NOT BETWEEN 2 AND 120 OR coalesce(_datos->>'telefono','') !~ '^0(412|414|416|424|426)[0-9]{7}$' THEN
  RAISE EXCEPTION 'Indica tu nombre y un teléfono móvil venezolano válido.';
 END IF;
 IF length(coalesce(_datos->>'cedula','')) > 12 OR (coalesce(_datos->>'cedula','') <> '' AND _datos->>'cedula' !~ '^[VEve]?[0-9]{5,10}$') OR length(coalesce(_datos->>'correo','')) > 255 OR (coalesce(_datos->>'correo','') <> '' AND _datos->>'correo' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') OR coalesce(_datos->>'zona','') NOT IN ('','Caracas','Guarenas-Guatire','Otra zona') OR coalesce(_datos->>'vehiculo','') NOT IN ('','Moto','Carro','Ambos','Sin vehículo') OR length(coalesce(_datos->>'direccion','')) > 300 THEN
  RAISE EXCEPTION 'Revisa los datos de la postulación.';
 END IF;
 SELECT nombre INTO _inicial FROM public.reclutamiento_etapas WHERE inicial LIMIT 1;
 IF _inicial IS NULL THEN RAISE EXCEPTION 'No hay una etapa inicial configurada.'; END IF;
 INSERT INTO public.candidatos (clave,origen,en_excel,nombre,telefono,cedula,correo,zona,vehiculo,direccion,etapa)
 VALUES ('publico:' || gen_random_uuid()::text,'manual',false,trim(_datos->>'nombre'),_datos->>'telefono',coalesce(_datos->>'cedula',''),coalesce(_datos->>'correo',''),coalesce(_datos->>'zona',''),coalesce(_datos->>'vehiculo',''),trim(coalesce(_datos->>'direccion','')),_inicial);
END;
$$;
REVOKE ALL ON FUNCTION public.recibir_postulacion_basica(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recibir_postulacion_basica(jsonb) TO anon, authenticated;
COMMENT ON FUNCTION public.recibir_postulacion_basica(jsonb) IS 'Write-only basic recruitment submission. Validates allowed fields, sets origin and stage internally, and returns no private data.';