CREATE TABLE public.aprobados_ya_registrados (
  candidato_id uuid PRIMARY KEY REFERENCES public.candidatos(id) ON DELETE CASCADE,
  marcado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.aprobados_ya_registrados TO authenticated;
GRANT ALL ON public.aprobados_ya_registrados TO service_role;
ALTER TABLE public.aprobados_ya_registrados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff lee" ON public.aprobados_ya_registrados FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY "staff marca" ON public.aprobados_ya_registrados FOR INSERT TO authenticated WITH CHECK (public.is_active_staff());