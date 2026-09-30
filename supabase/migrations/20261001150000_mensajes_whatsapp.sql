-- Mensajes de WhatsApp configurables por la empresa.
-- Antes los textos estaban fijos en el código; ahora Administración los edita en Configuración.
-- Las plantillas usan variables entre llaves ({nombre}, {empresa}, {saldo}…) que la web reemplaza al enviar.

-- ============ Datos de la empresa (una sola fila) ============
CREATE TABLE public.whatsapp_ajustes (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  empresa text NOT NULL DEFAULT 'Choppi' CHECK (length(trim(empresa)) >= 2),
  firma text NOT NULL DEFAULT '' CHECK (length(firma) <= 300),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.whatsapp_ajustes (id, empresa, firma) VALUES (1, 'Choppi', 'Equipo de Choppi');
GRANT SELECT, UPDATE ON public.whatsapp_ajustes TO authenticated;
GRANT ALL ON public.whatsapp_ajustes TO service_role;
ALTER TABLE public.whatsapp_ajustes ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_ajustes_read ON public.whatsapp_ajustes FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY whatsapp_ajustes_edit ON public.whatsapp_ajustes FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER whatsapp_ajustes_updated BEFORE UPDATE ON public.whatsapp_ajustes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER whatsapp_ajustes_audit AFTER UPDATE ON public.whatsapp_ajustes FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('whatsapp_ajustes');

-- ============ Plantillas (conjunto fijo: solo se editan) ============
CREATE TABLE public.whatsapp_plantillas (
  clave text PRIMARY KEY CHECK (clave IN ('contacto_chopper','cobro_deuda','feedback','contacto_candidato','contacto_proveedor')),
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  texto text NOT NULL CHECK (length(trim(texto)) >= 5 AND length(texto) <= 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.whatsapp_plantillas (clave, texto) VALUES
  ('contacto_chopper', E'Hola {nombre}, te escribimos de {empresa}.\n\n{firma}'),
  ('cobro_deuda', E'Hola {nombre}, te escribimos de {empresa} por tu deuda {codigo} de {concepto}. Tienes {cuotas_pendientes} cuotas pendientes y un saldo de {saldo}.\n\n{firma}'),
  ('feedback', E'Hola {nombre},\n\nEste es tu resumen del {desde} al {hasta}. Entregaste {pedidos} pedidos.\n\n{detalle}\n\n{comentarios}\n\nSigue cuidando los tiempos en cada paso y mantén la comunicación con el cliente. ¡Gracias por tu trabajo!\n\n{firma}'),
  ('contacto_candidato', E'Hola {nombre}, te escribimos de {empresa} por tu postulación para ser chopper.\n\n{firma}'),
  ('contacto_proveedor', E'Hola {contacto}, te escribimos de {empresa}.\n\n{firma}');
GRANT SELECT, UPDATE ON public.whatsapp_plantillas TO authenticated;
GRANT ALL ON public.whatsapp_plantillas TO service_role;
ALTER TABLE public.whatsapp_plantillas ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_plantillas_read ON public.whatsapp_plantillas FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY whatsapp_plantillas_edit ON public.whatsapp_plantillas FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
-- La clave identifica dónde se usa la plantilla: no se puede cambiar.
CREATE OR REPLACE FUNCTION public.guard_whatsapp_plantillas() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.clave IS DISTINCT FROM OLD.clave OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Solo se puede cambiar el texto de la plantilla';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_whatsapp_plantillas() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER whatsapp_plantillas_guard BEFORE UPDATE ON public.whatsapp_plantillas FOR EACH ROW EXECUTE FUNCTION public.guard_whatsapp_plantillas();
CREATE TRIGGER whatsapp_plantillas_updated BEFORE UPDATE ON public.whatsapp_plantillas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER whatsapp_plantillas_audit AFTER UPDATE ON public.whatsapp_plantillas FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('whatsapp_plantillas');
