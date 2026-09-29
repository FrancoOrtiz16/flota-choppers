
ALTER POLICY choppers_select ON public.choppers USING (public.is_active_staff());
ALTER POLICY debts_read ON public.debts USING (public.is_active_staff());
ALTER POLICY feedbacks_read ON public.feedbacks USING (public.is_active_staff());
ALTER POLICY manual_feedbacks_read ON public.manual_feedbacks USING (public.is_active_staff());
ALTER POLICY orders_read ON public.orders USING (public.is_active_staff());
ALTER POLICY payments_read ON public.payments USING (public.is_active_staff());
ALTER POLICY standards_read ON public.time_standards USING (public.is_active_staff());
ALTER POLICY turnos_select ON public.turnos USING (public.is_active_staff());
ALTER POLICY profiles_select_auth ON public.profiles USING (id = auth.uid() OR public.is_active_staff());
ALTER POLICY user_roles_select_auth ON public.user_roles USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
