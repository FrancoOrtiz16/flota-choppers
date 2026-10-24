GRANT DELETE ON public.candidatos TO authenticated;
CREATE POLICY candidatos_delete_manual ON public.candidatos FOR DELETE TO authenticated
USING (public.is_active_staff() AND public.has_role(auth.uid(), 'admin') AND origen = 'manual');