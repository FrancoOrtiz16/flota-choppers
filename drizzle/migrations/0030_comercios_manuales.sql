-- Comercios cargados a mano: el staff puede agregar comercios que todavía no aparecen en ningún pedido (p. ej. todos los
-- comercios aliados). Se unen a los pedidos por el nombre (orders.comercio), igual que los que crea la base; cuando
-- llegue el primer pedido con ese nombre, la ficha ya existe y no se duplica. No se borran.
GRANT INSERT ON public.comercios TO authenticated;
CREATE POLICY comercios_create ON public.comercios FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_staff()) AND trim(nombre) NOT IN ('', 'Sin comercio') AND nombre = trim(nombre));
DROP TRIGGER comercios_audit ON public.comercios;
CREATE TRIGGER comercios_audit AFTER INSERT OR UPDATE ON public.comercios FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('comercios');
