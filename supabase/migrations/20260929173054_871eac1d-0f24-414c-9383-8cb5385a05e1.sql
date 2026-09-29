
-- Roles
CREATE TYPE public.app_role AS ENUM ('admin', 'soporte');

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  nombre TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  activo BOOLEAN NOT NULL DEFAULT true,
  ultimo_acceso TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

CREATE TABLE public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users ON DELETE SET NULL,
  user_email TEXT,
  accion TEXT NOT NULL,
  tabla TEXT NOT NULL,
  registro_id TEXT,
  valor_anterior JSONB,
  valor_nuevo JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_created_at ON public.audit_log (created_at DESC);
CREATE INDEX idx_audit_log_user ON public.audit_log (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
GRANT SELECT, INSERT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER update_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Profiles policies
CREATE POLICY "profiles_select_auth" ON public.profiles
FOR SELECT TO authenticated USING (true);

CREATE POLICY "profiles_update_self_or_admin" ON public.profiles
FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
WITH CHECK (id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "profiles_insert_self_or_admin" ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Roles policies
CREATE POLICY "user_roles_select_auth" ON public.user_roles
FOR SELECT TO authenticated USING (true);

CREATE POLICY "user_roles_admin_insert" ON public.user_roles
FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "user_roles_admin_update" ON public.user_roles
FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "user_roles_admin_delete" ON public.user_roles
FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Audit policies
CREATE POLICY "audit_select_admin_or_own" ON public.audit_log
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR user_id = auth.uid());

CREATE POLICY "audit_insert_self" ON public.audit_log
FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- Registra el perfil del usuario actual y asigna rol (primer usuario = admin)
CREATE OR REPLACE FUNCTION public.ensure_profile(_nombre TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid UUID := auth.uid();
  _email TEXT := COALESCE(auth.jwt() ->> 'email', '');
  _hay_roles BOOLEAN;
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

  SELECT EXISTS (SELECT 1 FROM public.user_roles) INTO _hay_roles;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (_uid, CASE WHEN _hay_roles THEN 'soporte'::public.app_role ELSE 'admin'::public.app_role END)
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_profile(TEXT) TO authenticated;
