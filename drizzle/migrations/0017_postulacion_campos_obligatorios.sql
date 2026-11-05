ALTER TABLE public.candidatos ADD COLUMN IF NOT EXISTS fecha_nacimiento date, ADD COLUMN IF NOT EXISTS vehiculo_marca text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS vehiculo_modelo text NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public.recibir_postulacion_basica(_datos jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _inicial text; _nac date;
BEGIN
 IF jsonb_typeof(_datos) IS DISTINCT FROM 'object'
  OR length(trim(coalesce(_datos->>'nombre',''))) NOT BETWEEN 2 AND 120
  OR coalesce(_datos->>'telefono','') !~ '^0(412|414|416|422|424|426)[0-9]{7}$'
  OR coalesce(_datos->>'cedula','') !~ '^[VEve]?[0-9]{5,10}$'
  OR coalesce(_datos->>'correo','') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(_datos->>'correo') > 255
  OR coalesce(_datos->>'zona','') NOT IN ('Caracas','Guarenas-Guatire','Otra zona')
  OR coalesce(_datos->>'vehiculo','') NOT IN ('Moto','Carro','Ambos')
  OR length(trim(coalesce(_datos->>'direccion',''))) NOT BETWEEN 3 AND 300
  OR length(trim(coalesce(_datos->>'vehiculo_marca',''))) NOT BETWEEN 2 AND 60
  OR length(trim(coalesce(_datos->>'vehiculo_modelo',''))) NOT BETWEEN 1 AND 60
  OR coalesce(_datos->>'fecha_nacimiento','') !~ '^\d{4}-\d{2}-\d{2}$' THEN
  RAISE EXCEPTION 'Completa todos los datos de la postulación.';
 END IF;
 _nac := (_datos->>'fecha_nacimiento')::date;
 IF _nac > (now() AT TIME ZONE 'America/Caracas')::date - interval '18 years' OR _nac < date '1940-01-01' THEN
  RAISE EXCEPTION 'Fecha de nacimiento no válida.';
 END IF;
 SELECT nombre INTO _inicial FROM public.reclutamiento_etapas WHERE inicial LIMIT 1;
 IF _inicial IS NULL THEN RAISE EXCEPTION 'No hay una etapa inicial configurada.'; END IF;
 INSERT INTO public.candidatos (clave,origen,en_excel,nombre,telefono,cedula,correo,zona,vehiculo,direccion,fecha_nacimiento,vehiculo_marca,vehiculo_modelo,etapa)
 VALUES ('publico:' || gen_random_uuid()::text,'manual',false,trim(_datos->>'nombre'),_datos->>'telefono',upper(_datos->>'cedula'),trim(_datos->>'correo'),_datos->>'zona',_datos->>'vehiculo',trim(_datos->>'direccion'),_nac,trim(_datos->>'vehiculo_marca'),trim(_datos->>'vehiculo_modelo'),_inicial);
END;
$$;
REVOKE ALL ON FUNCTION public.recibir_postulacion_basica(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recibir_postulacion_basica(jsonb) TO anon, authenticated;