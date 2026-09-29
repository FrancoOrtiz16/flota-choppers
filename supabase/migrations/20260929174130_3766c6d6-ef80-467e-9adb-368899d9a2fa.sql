CREATE OR REPLACE FUNCTION public.ensure_profile(_nombre text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid UUID := auth.uid();
  _email TEXT := COALESCE(auth.jwt() ->> 'email', '');
  _hay_roles BOOLEAN;
  _tiene_rol BOOLEAN;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'No hay sesión iniciada';
  END IF;

  INSERT INTO public.profiles (id, nombre, email, ultimo_acceso)
  VALUES (_uid, COALESCE(NULLIF(_nombre, ''), split_part(_email, '@', 1)), _email, now())
  ON CONFLICT (id) DO UPDATE
    SET ultimo_acceso = now(),
        email = EXCLUDED.email,
        nombre = CASE WHEN public.profiles.nombre = '' THEN EXCLUDED.nombre ELSE public.profiles.nombre END;

  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid) INTO _tiene_rol;
  IF _tiene_rol THEN
    RETURN;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.user_roles) INTO _hay_roles;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (_uid, CASE WHEN _hay_roles THEN 'soporte'::public.app_role ELSE 'admin'::public.app_role END)
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ensure_profile(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_profile(text) TO authenticated;