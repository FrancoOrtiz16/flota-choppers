CREATE OR REPLACE FUNCTION public.nombre_ubicacion(_ubicacion uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(c.nombre, u.nombre)
  FROM public.stock_ubicaciones u
  LEFT JOIN public.choppers c ON c.id = u.chopper_id
  WHERE u.id = _ubicacion
    AND (public.is_active_staff() OR coalesce(auth.role(), '') NOT IN ('anon', 'authenticated'))
$function$;

CREATE OR REPLACE FUNCTION public.justificacion_exigida(_dia date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN public.is_active_staff() OR coalesce(auth.role(), '') NOT IN ('anon', 'authenticated')
      THEN coalesce(_dia >= (SELECT justificar_desde FROM public.ajustes_operacion LIMIT 1), true)
    ELSE false
  END
$function$;

REVOKE EXECUTE ON FUNCTION public.nombre_ubicacion(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.justificacion_exigida(date) FROM PUBLIC, anon;