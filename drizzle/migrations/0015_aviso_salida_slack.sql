CREATE TABLE public.aviso_salida_config (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  mensaje text NOT NULL DEFAULT 'Franco Ortiz no está disponible para las operaciones.' CHECK (char_length(btrim(mensaje)) BETWEEN 5 AND 2000),
  activo boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.aviso_salida_config (id) VALUES (1);
CREATE TABLE public.aviso_salida_horarios (
  dia smallint PRIMARY KEY CHECK (dia BETWEEN 1 AND 7),
  hora time,
  ultimo_envio date
);
INSERT INTO public.aviso_salida_horarios (dia) SELECT generate_series(1,7);
GRANT SELECT, UPDATE ON public.aviso_salida_config TO authenticated;
GRANT SELECT, UPDATE ON public.aviso_salida_horarios TO authenticated;
GRANT ALL ON public.aviso_salida_config TO service_role;
GRANT ALL ON public.aviso_salida_horarios TO service_role;
ALTER TABLE public.aviso_salida_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aviso_salida_horarios ENABLE ROW LEVEL SECURITY;
CREATE POLICY aviso_cfg_admin_read ON public.aviso_salida_config FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') AND public.is_active_staff());
CREATE POLICY aviso_cfg_admin_update ON public.aviso_salida_config FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin') AND public.is_active_staff()) WITH CHECK (public.has_role(auth.uid(),'admin') AND public.is_active_staff());
CREATE POLICY aviso_hor_admin_read ON public.aviso_salida_horarios FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') AND public.is_active_staff());
CREATE POLICY aviso_hor_admin_update ON public.aviso_salida_horarios FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin') AND public.is_active_staff()) WITH CHECK (public.has_role(auth.uid(),'admin') AND public.is_active_staff());