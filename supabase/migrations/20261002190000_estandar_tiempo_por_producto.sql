-- «Tiempo por producto» como estándar configurable (min por producto), junto a las etapas.
-- Meta = lo ideal; Máximo = desde dónde ya es un retraso. Entre ambos el perfil lo marca en amarillo.
ALTER TABLE public.time_standards DROP CONSTRAINT IF EXISTS time_standards_etapa_check;
ALTER TABLE public.time_standards ADD CONSTRAINT time_standards_etapa_check
  CHECK (etapa IN ('espera_asignacion','llegada_comercio','seleccion_productos','caja_pago','entrega_cliente','min_por_producto'));

-- Valores iniciales: 3 min por producto ideal, 4 como máximo. Se editan en Configuración.
INSERT INTO public.time_standards (etapa, vehiculo, meta_min, maximo_min)
VALUES ('min_por_producto','Carro',3,4), ('min_por_producto','Moto',3,4)
ON CONFLICT (etapa, vehiculo) DO NOTHING;
