-- Reclutamiento queda solo para administración: soporte ya no puede cambiar etapas, fechas ni notas.
-- La lectura sigue abierta al personal activo porque Flota muestra los aprobados pendientes de registrar.
DROP POLICY IF EXISTS candidatos_edit ON public.candidatos;
CREATE POLICY candidatos_edit ON public.candidatos FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
