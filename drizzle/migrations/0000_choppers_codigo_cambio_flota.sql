CREATE OR REPLACE FUNCTION public.choppers_codigo()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE n int;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.flota IS DISTINCT FROM OLD.flota THEN
    PERFORM pg_advisory_xact_lock(hashtext('chopper_' || NEW.flota));
    SELECT coalesce(max(substring(codigo from '-(\d+)$')::int),0) + 1 INTO n FROM public.choppers WHERE flota = NEW.flota;
    NEW.codigo := NEW.flota || '-' || lpad(n::text, 3, '0');
  ELSE
    NEW.codigo := OLD.codigo;
  END IF;
  NEW.nombre := trim(NEW.nombre);
  IF NEW.correo = '' THEN NEW.correo := NULL; END IF;
  IF NEW.id_sistema = '' THEN NEW.id_sistema := NULL; END IF;
  RETURN NEW;
END $function$;