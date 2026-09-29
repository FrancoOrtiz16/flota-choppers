CREATE TABLE public.turnos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9]{1,6}$'),
  nombre text NOT NULL,
  aplica_a text NOT NULL DEFAULT 'Ambos' CHECK (aplica_a IN ('Fijo','Regular','Ambos')),
  hora_inicio time,
  hora_fin time,
  break_inicio time,
  break_fin time,
  color text NOT NULL DEFAULT '#FF7A00',
  descripcion text NOT NULL DEFAULT '',
  cuenta_cobertura boolean NOT NULL DEFAULT true,
  horas_efectivas numeric GENERATED ALWAYS AS (
    CASE WHEN hora_inicio IS NULL OR hora_fin IS NULL THEN 0
    ELSE round((extract(epoch FROM (hora_fin - hora_inicio)) - coalesce(extract(epoch FROM (break_fin - break_inicio)),0)) / 3600.0, 2) END
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT turno_horas_ok CHECK ((hora_inicio IS NULL AND hora_fin IS NULL) OR (hora_inicio IS NOT NULL AND hora_fin IS NOT NULL AND hora_fin > hora_inicio)),
  CONSTRAINT turno_break_ok CHECK ((break_inicio IS NULL AND break_fin IS NULL) OR (hora_inicio IS NOT NULL AND break_inicio IS NOT NULL AND break_fin IS NOT NULL AND break_fin > break_inicio AND break_inicio >= hora_inicio AND break_fin <= hora_fin))
);
GRANT SELECT ON public.turnos TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.turnos TO authenticated;
GRANT ALL ON public.turnos TO service_role;
ALTER TABLE public.turnos ENABLE ROW LEVEL SECURITY;
CREATE POLICY turnos_select ON public.turnos FOR SELECT TO authenticated USING (true);
CREATE POLICY turnos_insert ON public.turnos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY turnos_update ON public.turnos FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY turnos_delete ON public.turnos FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER turnos_updated BEFORE UPDATE ON public.turnos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.turnos (codigo,nombre,aplica_a,hora_inicio,hora_fin,break_inicio,break_fin,color,cuenta_cobertura) VALUES
('F0','Fijo estándar','Fijo','08:00','17:00',NULL,NULL,'#2563EB',true),
('F1','Fijo turno 1','Fijo','08:00','17:00','13:00','14:00','#1D4ED8',true),
('F2','Fijo turno 2','Fijo','11:00','20:00','15:00','16:00','#7C3AED',true),
('F3','Fijo turno 3','Fijo','10:00','19:00','17:00','18:00','#0D9488',true),
('M','Mañana','Regular','07:00','13:00',NULL,NULL,'#F59E0B',true),
('T','Tarde','Regular','13:00','18:00',NULL,NULL,'#FF7A00',true),
('N','Noche','Regular','18:00','21:00',NULL,NULL,'#4F46E5',true),
('N2','Tarde-noche corta','Regular','17:00','21:00',NULL,NULL,'#6366F1',true),
('MT','Mañana + Tarde','Regular','07:00','18:00',NULL,NULL,'#EA580C',true),
('TN','Tarde + Noche','Regular','13:00','21:00',NULL,NULL,'#9333EA',true),
('DC','Día completo','Ambos','07:00','21:00',NULL,NULL,'#16A34A',true),
('LIB','Libre','Ambos',NULL,NULL,NULL,NULL,'#94A3B8',false),
('NC','No confirmado','Ambos',NULL,NULL,NULL,NULL,'#DC2626',false);

CREATE TABLE public.choppers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  flota text NOT NULL CHECK (flota IN ('CC','MC','CG','MG')),
  nombre text NOT NULL CHECK (length(trim(nombre)) >= 3),
  cedula text NOT NULL UNIQUE CHECK (cedula ~ '^[0-9]{5,10}$'),
  correo text CHECK (correo IS NULL OR correo ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  whatsapp text NOT NULL CHECK (whatsapp ~ '^04[0-9]{9}$'),
  vehiculo text NOT NULL CHECK (vehiculo IN ('Carro','Moto','Ambos')),
  tipo text NOT NULL CHECK (tipo IN ('Fijo','Regular')),
  estado text NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo','Inactivo','Retirado')),
  tiene_camisa boolean NOT NULL DEFAULT false,
  firmo_contrato boolean NOT NULL DEFAULT false,
  comentarios text NOT NULL DEFAULT '',
  id_sistema text UNIQUE,
  lun text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  mar text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  mie text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  jue text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  vie text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  sab text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  dom text REFERENCES public.turnos(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.choppers TO authenticated;
GRANT ALL ON public.choppers TO service_role;
ALTER TABLE public.choppers ENABLE ROW LEVEL SECURITY;
CREATE POLICY choppers_select ON public.choppers FOR SELECT TO authenticated USING (true);
CREATE POLICY choppers_insert ON public.choppers FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte'));
CREATE POLICY choppers_update ON public.choppers FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte')) WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'soporte'));
CREATE POLICY choppers_delete ON public.choppers FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER choppers_updated BEFORE UPDATE ON public.choppers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.choppers_codigo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF TG_OP = 'INSERT' THEN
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
END $$;
REVOKE EXECUTE ON FUNCTION public.choppers_codigo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER choppers_codigo_trg BEFORE INSERT OR UPDATE ON public.choppers FOR EACH ROW EXECUTE FUNCTION public.choppers_codigo();

CREATE OR REPLACE FUNCTION public.audit_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); mail text; rid text;
BEGIN
  SELECT email INTO mail FROM public.profiles WHERE id = uid;
  rid := CASE WHEN TG_OP = 'DELETE' THEN OLD.id::text ELSE NEW.id::text END;
  INSERT INTO public.audit_log (user_id,user_email,accion,tabla,registro_id,valor_anterior,valor_nuevo)
  VALUES (uid, mail,
    CASE TG_OP WHEN 'INSERT' THEN 'crear' WHEN 'UPDATE' THEN 'editar' ELSE 'borrar' END,
    TG_ARGV[0], rid,
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_trigger() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER choppers_audit AFTER INSERT OR UPDATE OR DELETE ON public.choppers FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('choppers');
CREATE TRIGGER turnos_audit AFTER INSERT OR UPDATE OR DELETE ON public.turnos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('turnos');

CREATE VIEW public.choppers_resumen WITH (security_invoker = true) AS
SELECT c.*,
  (SELECT coalesce(sum(t.horas_efectivas),0) FROM unnest(ARRAY[c.lun,c.mar,c.mie,c.jue,c.vie,c.sab,c.dom]) d JOIN public.turnos t ON t.codigo = d) AS horas_semana,
  (SELECT count(*) FROM unnest(ARRAY[c.lun,c.mar,c.mie,c.jue,c.vie,c.sab,c.dom]) d JOIN public.turnos t ON t.codigo = d WHERE t.horas_efectivas > 0)::int AS dias_semana,
  (c.estado = 'Activo' AND c.lun IS NULL AND c.mar IS NULL AND c.mie IS NULL AND c.jue IS NULL AND c.vie IS NULL AND c.sab IS NULL AND c.dom IS NULL) AS alerta_sin_horario,
  ('NC' = ANY(ARRAY[c.lun,c.mar,c.mie,c.jue,c.vie,c.sab,c.dom])) AS alerta_por_confirmar
FROM public.choppers c;
GRANT SELECT ON public.choppers_resumen TO authenticated;

CREATE OR REPLACE FUNCTION public.turno_uso(_codigo text)
RETURNS int LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT count(*)::int FROM public.choppers WHERE _codigo IN (lun,mar,mie,jue,vie,sab,dom)
$$;
REVOKE EXECUTE ON FUNCTION public.turno_uso(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.turno_uso(text) TO authenticated;