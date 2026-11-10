-- Escaleras de consecuencias separadas por régimen; Fijos y Regulares nunca se mezclan.
--   · Fijos (Anexo G): escalera POR TIPO con las incidencias del mismo tipo en la ventana del tipo (30 días móviles; Abandono
--     de orden 90 días; Ausencia avisada, mes calendario). Más incidencias que pasos: se repite el último. Tope mensual de
--     cargos USD de nivel 1 y 2, alerta de pausa con 4 de nivel 2 en el mes y escudo G.6 (reportó a tiempo: sin cargo).
--   · Regulares (Anexo B): las críticas y las operativas son dos contadores del MES CALENDARIO (se reinician el día 1),
--     sin importar el tipo. C7 = terminación inmediata. Las faltas fuera del catálogo B siguen el Manual del Regular (por
--     tipo, 30 días). Los eventos E1–E5 no llevan consecuencia ni cuentan en ningún contador.
--   · En ambos: 2 suspensiones en 90 días → alerta de terminación con causa.
-- Cada incidencia guarda el régimen del chopper al registrarse, la vez, el cargo en USD cobrado y si suspende; con eso se
-- cuentan tope, pausas y suspensiones. No se borra ninguna incidencia: los tipos existentes equivalentes se renombran.

-- ============ Tipos: a qué régimen pertenece cada uno ============
ALTER TABLE public.tipos_incidencia
  ADD COLUMN nivel_fijo text CHECK (nivel_fijo IN ('Calidad', 'Disponibilidad', 'Grave')),
  ADD COLUMN clase_regular text CHECK (clase_regular IN ('Crítica', 'Operativa', 'Terminación', 'Manual', 'Evento')),
  ADD COLUMN codigo text NOT NULL DEFAULT '' CHECK (length(codigo) <= 10),
  ADD COLUMN ventana text NOT NULL DEFAULT '30 días' CHECK (ventana IN ('30 días', '90 días', 'Mes'));
COMMENT ON COLUMN public.tipos_incidencia.nivel_fijo IS 'Fijos (Anexo G): Calidad = nivel 1, Disponibilidad = nivel 2, Grave = nivel 3. Vacío = no aplica a Fijos.';
COMMENT ON COLUMN public.tipos_incidencia.clase_regular IS 'Regulares (Anexo B): Crítica y Operativa (contadores del mes), Terminación (C7), Manual (Manual del Regular, por tipo) o Evento (no imputable). Vacío = no aplica a Regulares.';
COMMENT ON COLUMN public.tipos_incidencia.codigo IS 'Código del Anexo B (C1…C7, O1…O3, E1…E5).';
COMMENT ON COLUMN public.tipos_incidencia.ventana IS 'Periodo en que se cuentan las incidencias del mismo tipo para la escalera por tipo.';

-- Catálogo. Si el tipo ya existe con su nombre se actualiza; si existe con el nombre de antes, se renombra (las
-- incidencias lo siguen por ON UPDATE CASCADE); si no, se crea.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- nombre, nombre anterior, código, nivel Fijo, clase Regular, ventana, gravedad, disciplinaria, orden, descripción
    ('Inicio tardío / sin foto de apertura', 'Retraso al inicio del turno', '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 1, 'Empieza el turno tarde o sin la foto de apertura.'),
    ('No acepta asignación en 5 min', NULL, '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 2, ''),
    ('Desconexión injustificada (GPS apagado, app cerrada, pausa no autorizada)', NULL, '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 3, ''),
    ('Sin foto de llegada al comercio', NULL, '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 4, ''),
    ('Fuera de zona reiterado', NULL, '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 5, ''),
    ('Llegada tarde al comercio (>20 min sin reporte)', NULL, '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 6, ''),
    ('Falta de reporte de retraso', NULL, '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 7, ''),
    ('Abandono de orden (35 min sin llegar ni reportar)', 'Abandono del pedido', '', 'Disponibilidad', NULL, '90 días', 'Grave', true, 8, 'La 2.ª en 90 días suma suspensión de 3 días.'),
    ('Inasistencia sin aviso de 2h (incluye domingo voluntario no cumplido)', 'Ausencia sin aviso', '', 'Disponibilidad', NULL, '30 días', 'Grave', true, 9, ''),
    ('Ausencia avisada simple', NULL, '', 'Disponibilidad', NULL, 'Mes', 'Leve', false, 10, 'Sin cargo. Máximo 2 por mes; desde la 3.ª se pide justificativo.'),
    ('Entrega sin bolso / sin uniforme o kit incompleto', 'Uniforme o bolso incompleto', '', 'Calidad', 'Manual', '30 días', 'Leve', true, 11, ''),
    ('Sustitución o eliminación fuera del flujo / producto errado', NULL, '', 'Calidad', NULL, '30 días', 'Leve', true, 12, ''),
    ('No responde el chat del cliente en 15 min', NULL, '', 'Calidad', 'Manual', '30 días', 'Leve', true, 13, ''),
    ('Pedido >20 kg en moto sin reportar', NULL, '', 'Calidad', NULL, '30 días', 'Leve', true, 14, ''),
    ('Producto vencido/dañado no revisado', NULL, '', 'Calidad', NULL, '30 días', 'Leve', true, 15, ''),
    ('Ítem faltante, daño en bolso, cadena de frío', 'Faltante por descuido', '', 'Calidad', NULL, '30 días', 'Leve', true, 16, 'Se debita el costo de lo afectado.'),
    ('Restricción médica ignorada', NULL, '', 'Grave', 'Manual', '30 días', 'Muy grave', true, 17, ''),
    ('Contacto fuera de la App, uso de datos del cliente, cobro o propina por fuera', NULL, '', 'Grave', NULL, '30 días', 'Muy grave', true, 18, ''),
    ('Apropiación de dinero o productos, alteración de evidencia, Fake GPS', NULL, '', 'Grave', NULL, '30 días', 'Muy grave', true, 19, ''),
    ('Maltrato a cliente o comercio', NULL, 'C7', 'Grave', 'Terminación', '30 días', 'Muy grave', true, 20, 'Trato irrespetuoso o agresivo.'),
    ('Sustitución arbitraria', NULL, 'C1', NULL, 'Crítica', '30 días', 'Grave', true, 21, ''),
    ('Producto vencido / mal estado', NULL, 'C2', NULL, 'Crítica', '30 días', 'Grave', true, 22, ''),
    ('Ítem faltante', NULL, 'C3', NULL, 'Crítica', '30 días', 'Grave', true, 23, ''),
    ('Daño de producto en bolso', NULL, 'C4', NULL, 'Crítica', '30 días', 'Grave', true, 24, ''),
    ('Picking erróneo', NULL, 'C5', NULL, 'Crítica', '30 días', 'Grave', true, 25, ''),
    ('Pérdida de cadena de frío', NULL, 'C6', NULL, 'Crítica', '30 días', 'Grave', true, 26, ''),
    ('Fraude, alteración tecnológica, hurto o apropiación', NULL, 'C7', NULL, 'Terminación', '30 días', 'Muy grave', true, 27, ''),
    ('Picking lento', NULL, 'O1', NULL, 'Operativa', '30 días', 'Leve', true, 28, ''),
    ('Falta de actualización de estatus', NULL, 'O2', NULL, 'Operativa', '30 días', 'Leve', true, 29, ''),
    ('Comunicación tardía de agotado', NULL, 'O3', NULL, 'Operativa', '30 días', 'Leve', true, 30, ''),
    ('Acepta y no llega ni reporta en 20 min', NULL, '', NULL, 'Manual', '30 días', 'Grave', true, 31, ''),
    ('Cola crítica en caja', NULL, 'E1', NULL, 'Evento', '30 días', 'Leve', false, 40, 'No imputable si se reporta en máx. 10 min con soporte visual.'),
    ('Cliente modifica en ruta', NULL, 'E2', NULL, 'Evento', '30 días', 'Leve', false, 41, 'No imputable si se reporta en máx. 10 min con soporte visual.'),
    ('Lluvia, tráfico u otros factores externos', NULL, 'E3', NULL, 'Evento', '30 días', 'Leve', false, 42, 'No imputable si se reporta en máx. 10 min con soporte visual.'),
    ('Agotado sin sustituto', NULL, 'E4', NULL, 'Evento', '30 días', 'Leve', false, 43, 'No imputable si se reporta en máx. 10 min con soporte visual.'),
    ('Error de catálogo en la app', NULL, 'E5', NULL, 'Evento', '30 días', 'Leve', false, 44, 'No imputable si se reporta en máx. 10 min con soporte visual.')
  ) AS v(nombre, anterior, codigo, nivel_fijo, clase_regular, ventana, gravedad, disciplinaria, orden, descripcion)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.tipos_incidencia WHERE nombre = r.nombre) THEN
      IF r.anterior IS NOT NULL AND EXISTS (SELECT 1 FROM public.tipos_incidencia WHERE nombre = r.anterior) THEN
        UPDATE public.tipos_incidencia SET nombre = r.nombre WHERE nombre = r.anterior;
      ELSE
        INSERT INTO public.tipos_incidencia (nombre) VALUES (r.nombre);
      END IF;
    END IF;
    UPDATE public.tipos_incidencia SET codigo = r.codigo, nivel_fijo = r.nivel_fijo, clase_regular = r.clase_regular,
      ventana = r.ventana, gravedad = r.gravedad, disciplinaria = r.disciplinaria, orden = r.orden, activo = true,
      descripcion = CASE WHEN r.descripcion <> '' THEN r.descripcion ELSE descripcion END
    WHERE nombre = r.nombre;
  END LOOP;
END $$;

-- ============ Escalones ============
-- Cada escalón es la n.ª vez de un tipo (por tipo) o de un contador mensual de Regulares (Crítica / Operativa).
-- La escalera anterior (por gravedad, 90 días) se reemplaza; el borrado queda en la auditoría.
DELETE FROM public.consecuencias_incidencia;
ALTER TABLE public.consecuencias_incidencia
  DROP COLUMN gravedad,
  ADD COLUMN regimen text NOT NULL CHECK (regimen IN ('Fijo', 'Regular')),
  ADD COLUMN tipo text REFERENCES public.tipos_incidencia(nombre) ON UPDATE CASCADE ON DELETE CASCADE,
  ADD COLUMN contador text CHECK (contador IN ('Crítica', 'Operativa')),
  ADD COLUMN cargo_usd numeric(8,2) NOT NULL DEFAULT 0 CHECK (cargo_usd BETWEEN 0 AND 1000),
  ADD COLUMN descuento_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (descuento_pct BETWEEN 0 AND 100),
  ADD COLUMN debito_mercancia boolean NOT NULL DEFAULT false,
  ADD COLUMN suspension boolean NOT NULL DEFAULT false,
  ADD COLUMN alerta text NOT NULL DEFAULT '' CHECK (length(alerta) <= 200),
  ADD CONSTRAINT consecuencias_incidencia_destino CHECK ((tipo IS NULL) <> (contador IS NULL) AND (contador IS NULL OR regimen = 'Regular'));
CREATE UNIQUE INDEX consecuencias_incidencia_escalon ON public.consecuencias_incidencia (regimen, coalesce(tipo, contador), ocurrencia);
COMMENT ON TABLE public.consecuencias_incidencia IS 'Escaleras de consecuencias por régimen: la n.ª vez de un tipo, o del contador mensual Crítica/Operativa en Regulares. Más allá del último escalón se repite el último.';
COMMENT ON COLUMN public.consecuencias_incidencia.cargo_usd IS 'Cargo en USD del escalón. En Fijos de nivel 1 y 2 suma al tope mensual.';
COMMENT ON COLUMN public.consecuencias_incidencia.debito_mercancia IS 'Débito del costo de la mercancía afectada (fuera del tope).';
COMMENT ON COLUMN public.consecuencias_incidencia.suspension IS 'El escalón suspende: cuenta para «2 suspensiones en 90 días».';
COMMENT ON COLUMN public.consecuencias_incidencia.alerta IS 'Alerta que se muestra al aplicar el escalón.';

INSERT INTO public.consecuencias_incidencia (regimen, tipo, contador, ocurrencia, consecuencia, cargo_usd, descuento_pct, debito_mercancia, suspension, alerta)
SELECT v.regimen, v.tipo, v.contador, v.n, v.consecuencia, v.usd, v.pct, v.debito, v.susp, v.alerta
FROM (VALUES
  ('Fijo', 'Inicio tardío / sin foto de apertura', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'Inicio tardío / sin foto de apertura', NULL, 2, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Inicio tardío / sin foto de apertura', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Fijo', 'No acepta asignación en 5 min', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'No acepta asignación en 5 min', NULL, 2, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'No acepta asignación en 5 min', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Fijo', 'Desconexión injustificada (GPS apagado, app cerrada, pausa no autorizada)', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'Desconexión injustificada (GPS apagado, app cerrada, pausa no autorizada)', NULL, 2, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Desconexión injustificada (GPS apagado, app cerrada, pausa no autorizada)', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Fijo', 'Sin foto de llegada al comercio', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'Sin foto de llegada al comercio', NULL, 2, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Sin foto de llegada al comercio', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Fijo', 'Fuera de zona reiterado', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'Fuera de zona reiterado', NULL, 2, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Fuera de zona reiterado', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Fijo', 'Llegada tarde al comercio (>20 min sin reporte)', NULL, 1, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Falta de reporte de retraso', NULL, 1, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Abandono de orden (35 min sin llegar ni reportar)', NULL, 1, 'USD 15', 15, 0, false, false, ''),
  ('Fijo', 'Abandono de orden (35 min sin llegar ni reportar)', NULL, 2, 'USD 15 + Suspensión 3 días', 15, 0, false, true, ''),
  ('Fijo', 'Inasistencia sin aviso de 2h (incluye domingo voluntario no cumplido)', NULL, 1, 'USD 15', 15, 0, false, false, ''),
  ('Fijo', 'Ausencia avisada simple', NULL, 1, 'Sin cargo', 0, 0, false, false, ''),
  ('Fijo', 'Ausencia avisada simple', NULL, 3, 'Sin cargo · pedir justificativo', 0, 0, false, false, 'Más de 2 ausencias avisadas en el mes: pedir justificativo.'),
  ('Fijo', 'Entrega sin bolso / sin uniforme o kit incompleto', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'Entrega sin bolso / sin uniforme o kit incompleto', NULL, 2, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Entrega sin bolso / sin uniforme o kit incompleto', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Fijo', 'Sustitución o eliminación fuera del flujo / producto errado', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'Sustitución o eliminación fuera del flujo / producto errado', NULL, 2, 'USD 3', 3, 0, false, false, ''),
  ('Fijo', 'Sustitución o eliminación fuera del flujo / producto errado', NULL, 3, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'No responde el chat del cliente en 15 min', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'No responde el chat del cliente en 15 min', NULL, 2, 'USD 2', 2, 0, false, false, ''),
  ('Fijo', 'No responde el chat del cliente en 15 min', NULL, 3, 'USD 5', 5, 0, false, false, ''),
  ('Fijo', 'Pedido >20 kg en moto sin reportar', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Fijo', 'Pedido >20 kg en moto sin reportar', NULL, 2, 'USD 3', 3, 0, false, false, ''),
  ('Fijo', 'Pedido >20 kg en moto sin reportar', NULL, 3, 'Restricción de alto peso', 0, 0, false, false, ''),
  ('Fijo', 'Producto vencido/dañado no revisado', NULL, 1, 'Costo del producto', 0, 0, true, false, ''),
  ('Fijo', 'Producto vencido/dañado no revisado', NULL, 2, 'Costo del producto + USD 3', 3, 0, true, false, ''),
  ('Fijo', 'Producto vencido/dañado no revisado', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Fijo', 'Ítem faltante, daño en bolso, cadena de frío', NULL, 1, 'Débito del costo de lo afectado', 0, 0, true, false, ''),
  ('Fijo', 'Restricción médica ignorada', NULL, 1, 'Suspensión inmediata 7 días + revisión de continuidad', 0, 0, false, true, ''),
  ('Fijo', 'Contacto fuera de la App, uso de datos del cliente, cobro o propina por fuera', NULL, 1, 'Suspensión inmediata + revisión de continuidad', 0, 0, false, true, ''),
  ('Fijo', 'Apropiación de dinero o productos, alteración de evidencia, Fake GPS', NULL, 1, 'Terminación con causa', 0, 0, false, false, ''),
  ('Fijo', 'Maltrato a cliente o comercio', NULL, 1, 'Desactivación inmediata', 0, 0, false, false, 'Desactivación inmediata: requiere confirmación de Franco.'),
  ('Regular', NULL, 'Crítica', 1, 'Registro formal + feedback de Soporte', 0, 0, false, false, ''),
  ('Regular', NULL, 'Crítica', 2, 'Descuento del 10% de las ganancias del día de la incidencia + Plan de Mejora', 0, 10, false, false, ''),
  ('Regular', NULL, 'Crítica', 3, 'Descuento del 25% de las ganancias del día + Suspensión 24-48h', 0, 25, false, true, ''),
  ('Regular', NULL, 'Crítica', 4, 'Rescisión del contrato', 0, 0, false, false, ''),
  ('Regular', NULL, 'Operativa', 1, 'Solo registro', 0, 0, false, false, ''),
  ('Regular', NULL, 'Operativa', 4, 'Advertencia formal', 0, 0, false, false, ''),
  ('Regular', NULL, 'Operativa', 7, 'Descuento del 5% de las ganancias del día', 0, 5, false, false, ''),
  ('Regular', 'Maltrato a cliente o comercio', NULL, 1, 'Terminación inmediata', 0, 0, false, false, ''),
  ('Regular', 'Fraude, alteración tecnológica, hurto o apropiación', NULL, 1, 'Terminación inmediata', 0, 0, false, false, ''),
  ('Regular', 'Entrega sin bolso / sin uniforme o kit incompleto', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Regular', 'Entrega sin bolso / sin uniforme o kit incompleto', NULL, 2, 'USD 5', 5, 0, false, false, ''),
  ('Regular', 'Entrega sin bolso / sin uniforme o kit incompleto', NULL, 3, 'Suspensión 3 días', 0, 0, false, true, ''),
  ('Regular', 'No responde el chat del cliente en 15 min', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Regular', 'No responde el chat del cliente en 15 min', NULL, 2, 'USD 2', 2, 0, false, false, ''),
  ('Regular', 'No responde el chat del cliente en 15 min', NULL, 3, 'USD 5', 5, 0, false, false, ''),
  ('Regular', 'Acepta y no llega ni reporta en 20 min', NULL, 1, 'Advertencia', 0, 0, false, false, ''),
  ('Regular', 'Acepta y no llega ni reporta en 20 min', NULL, 2, 'Hasta USD 3', 3, 0, false, false, ''),
  ('Regular', 'Acepta y no llega ni reporta en 20 min', NULL, 3, 'Hasta USD 5 + revisión de suspensión', 5, 0, false, false, ''),
  ('Regular', 'Restricción médica ignorada', NULL, 1, 'Suspensión inmediata 7 días + revisión', 0, 0, false, true, '')
) AS v(regimen, tipo, contador, n, consecuencia, usd, pct, debito, susp, alerta);

-- ============ Reglas generales (editables en Configuración) ============
ALTER TABLE public.ajustes_operacion
  ADD COLUMN tope_cargos_fijo_usd numeric(8,2) NOT NULL DEFAULT 45 CHECK (tope_cargos_fijo_usd >= 0),
  ADD COLUMN pausa_nivel2_mes smallint NOT NULL DEFAULT 4 CHECK (pausa_nivel2_mes BETWEEN 1 AND 31),
  ADD COLUMN suspensiones_terminacion smallint NOT NULL DEFAULT 2 CHECK (suspensiones_terminacion BETWEEN 1 AND 10);
COMMENT ON COLUMN public.ajustes_operacion.tope_cargos_fijo_usd IS 'Fijos: tope de cargos en USD de nivel 1 y 2 por mes calendario (no incluye débitos de mercancía ni faltas graves).';
COMMENT ON COLUMN public.ajustes_operacion.pausa_nivel2_mes IS 'Fijos: incidencias de nivel 2 en el mes calendario que activan la alerta de pausa de cuenta 24h.';
COMMENT ON COLUMN public.ajustes_operacion.suspensiones_terminacion IS 'Suspensiones en 90 días que activan la alerta de terminación con causa (Fijos y Regulares por separado).';

-- ============ Incidencias: régimen, vez, cargo y suspensión ============
-- USD cobrado según el texto de una consecuencia escrita a mano («se cobran USD n» manda sobre el primer «USD n»).
CREATE OR REPLACE FUNCTION public.cargo_en_texto(_t text) RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(replace(coalesce((regexp_match(_t, 'se cobran USD\s*(\d+(?:[.,]\d+)?)', 'i'))[1],
    (regexp_match(_t, 'USD\s*(\d+(?:[.,]\d+)?)', 'i'))[1]), ',', '.')::numeric, 0)
$$;
CREATE OR REPLACE FUNCTION public.suspension_en_texto(_t text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(_t ~* 'suspensi[oó]n' AND _t !~* 'revisi[oó]n de (la )?suspensi[oó]n', false)
$$;

ALTER TABLE public.incidencias
  ADD COLUMN regimen text CHECK (regimen IN ('Fijo', 'Regular')),
  ADD COLUMN vez smallint,
  ADD COLUMN cargo_usd numeric(8,2) NOT NULL DEFAULT 0 CHECK (cargo_usd >= 0),
  ADD COLUMN suspension boolean NOT NULL DEFAULT false,
  ADD COLUMN reporto_a_tiempo boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.incidencias.regimen IS 'Régimen del chopper al registrarla (Fijo / Regular). Solo cuenta en la escalera de ese régimen.';
COMMENT ON COLUMN public.incidencias.vez IS 'Vez en la escalera al registrarla: por tipo (Fijos y Manual del Regular) o por contador mensual (críticas / operativas).';
COMMENT ON COLUMN public.incidencias.cargo_usd IS 'Cargo en USD cobrado (ya ajustado al tope mensual de Fijos).';
COMMENT ON COLUMN public.incidencias.suspension IS 'La consecuencia aplicada suspende al chopper.';
COMMENT ON COLUMN public.incidencias.reporto_a_tiempo IS 'Reportó a tiempo con evidencia: escudo G.6 en Fijos; en Regulares, evento reportado en máx. 10 min con soporte visual.';
UPDATE public.incidencias i SET regimen = c.tipo, reporto_a_tiempo = i.resolucion LIKE 'Reportó a tiempo con evidencia%',
  cargo_usd = public.cargo_en_texto(i.consecuencia), suspension = public.suspension_en_texto(i.consecuencia)
FROM public.choppers c WHERE c.id = i.chopper_id;
ALTER TABLE public.incidencias ALTER COLUMN regimen SET NOT NULL;
CREATE INDEX idx_incidencias_regimen ON public.incidencias (chopper_id, regimen, ocurrido_at);

-- ============ Consecuencia sugerida ============
-- Devuelve el paso de la escalera del régimen del chopper para esta incidencia y las alertas que se activan.
DROP FUNCTION public.sugerir_consecuencia(uuid, text, timestamptz, uuid);
CREATE OR REPLACE FUNCTION public.sugerir_consecuencia(_chopper uuid, _tipo text, _fecha timestamptz DEFAULT now(), _reporto boolean DEFAULT false, _excluir uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_reg text; v_t public.tipos_incidencia; v_aj public.ajustes_operacion; v_e public.consecuencias_incidencia;
  v_mes timestamptz; v_mes_fin timestamptz; v_desde timestamptz; v_clase text; v_contador text;
  v_previas int; v_vez int; v_n int; v_usado numeric; v_cobra numeric; v_previo text;
  v_texto text; v_cargo numeric := 0; v_pct numeric := 0; v_debito boolean := false; v_susp boolean := false;
  v_escudo boolean := false; v_alertas text[] := '{}';
BEGIN
  SELECT c.tipo INTO v_reg FROM public.choppers c WHERE c.id = _chopper;
  SELECT * INTO v_t FROM public.tipos_incidencia ti WHERE ti.nombre = _tipo;
  IF v_reg IS NULL OR v_t.id IS NULL THEN RAISE EXCEPTION 'Chopper o tipo de incidencia no encontrado'; END IF;
  SELECT * INTO v_aj FROM public.ajustes_operacion LIMIT 1;
  v_mes := date_trunc('month', _fecha AT TIME ZONE 'America/Caracas') AT TIME ZONE 'America/Caracas';
  v_mes_fin := (date_trunc('month', _fecha AT TIME ZONE 'America/Caracas') + interval '1 month') AT TIME ZONE 'America/Caracas';
  v_clase := CASE v_reg WHEN 'Fijo' THEN v_t.nivel_fijo ELSE v_t.clase_regular END;

  IF v_clase IS NULL THEN
    -- Tipo de otro régimen o sin clasificar: los sucesos (accidente, salud…) no llevan consecuencia.
    IF v_t.disciplinaria THEN
      v_alertas := v_alertas || format('«%s» no está en la escalera de %s: elige la consecuencia a mano o configúrala.', _tipo,
        CASE v_reg WHEN 'Fijo' THEN 'Fijos (Anexo G)' ELSE 'Regulares (Anexo B)' END);
    END IF;
  ELSIF v_clase = 'Evento' THEN
    -- Eventos no imputables de Regulares: sin consecuencia y fuera de todos los contadores.
    v_texto := 'Sin consecuencia (evento no imputable)';
    IF NOT _reporto THEN
      v_alertas := v_alertas || 'Evento no imputable sin reporte en máx. 10 minutos con soporte visual: revisa si corresponde registrarlo como falta.'::text;
    END IF;
  ELSE
    v_contador := CASE WHEN v_clase IN ('Crítica', 'Operativa') THEN v_clase END;
    IF v_contador IS NULL THEN
      v_desde := CASE v_t.ventana WHEN 'Mes' THEN v_mes WHEN '90 días' THEN _fecha - interval '90 days' ELSE _fecha - interval '30 days' END;
      SELECT count(*) INTO v_previas FROM public.incidencias i
      WHERE i.chopper_id = _chopper AND i.regimen = v_reg AND i.tipo = _tipo AND i.id IS DISTINCT FROM _excluir
        AND i.ocurrido_at >= v_desde AND i.ocurrido_at <= _fecha;
    ELSE
      SELECT count(*) INTO v_previas FROM public.incidencias i JOIN public.tipos_incidencia ti ON ti.nombre = i.tipo
      WHERE i.chopper_id = _chopper AND i.regimen = 'Regular' AND ti.clase_regular = v_contador AND i.id IS DISTINCT FROM _excluir
        AND i.ocurrido_at >= v_mes AND i.ocurrido_at <= _fecha;
    END IF;
    v_vez := v_previas + 1;

    SELECT * INTO v_e FROM public.consecuencias_incidencia c
    WHERE c.regimen = v_reg AND c.ocurrencia <= v_vez
      AND CASE WHEN v_contador IS NULL THEN c.tipo = _tipo ELSE c.contador = v_contador END
    ORDER BY c.ocurrencia DESC LIMIT 1;
    IF v_e.id IS NULL THEN
      v_alertas := v_alertas || format('No hay escalón configurado para «%s» en %s.', coalesce(v_contador, _tipo), CASE v_reg WHEN 'Fijo' THEN 'Fijos' ELSE 'Regulares' END);
    ELSE
      v_texto := v_e.consecuencia; v_cargo := v_e.cargo_usd; v_pct := v_e.descuento_pct; v_debito := v_e.debito_mercancia; v_susp := v_e.suspension;
      IF v_e.alerta <> '' THEN v_alertas := v_alertas || v_e.alerta; END IF;
    END IF;

    -- Escudo G.6 (solo Fijos, niveles 1 y 2): reportó a tiempo con evidencia → sin consecuencia económica; la falta cuenta.
    IF _reporto AND v_reg = 'Fijo' THEN
      IF v_clase = 'Grave' THEN
        v_alertas := v_alertas || 'El escudo G.6 no aplica a faltas graves.'::text;
      ELSIF v_cargo > 0 OR v_debito THEN
        v_escudo := true;
        v_alertas := v_alertas || format('Escudo G.6 (reportó a tiempo con evidencia): no se cobra «%s»; la falta cuenta en la escalera.', v_texto);
        v_texto := CASE WHEN v_susp THEN coalesce(nullif(trim(both ' +' from regexp_replace(regexp_replace(v_texto,
            '(hasta\s+)?USD\s*\d+([.,]\d+)?|d[ée]bito del costo[^+]*|costo( del producto)?', '', 'gi'), '\s*\+\s*(\+\s*)+', ' + ', 'g')), ''), 'Suspensión')
            || ' (escudo G.6: sin cargo)' ELSE 'Sin consecuencia económica (escudo G.6)' END;
        v_cargo := 0; v_debito := false;
      END IF;
    ELSIF _reporto THEN
      v_alertas := v_alertas || 'En Regulares el reporte a tiempo solo exime los eventos no imputables (E1–E5).'::text;
    END IF;

    -- Fijos: tope mensual de cargos USD de nivel 1 y 2 (lo ya cobrado en el mes calendario).
    IF v_reg = 'Fijo' AND v_clase IN ('Calidad', 'Disponibilidad') AND v_cargo > 0 THEN
      SELECT coalesce(sum(i.cargo_usd), 0) INTO v_usado FROM public.incidencias i JOIN public.tipos_incidencia ti ON ti.nombre = i.tipo
      WHERE i.chopper_id = _chopper AND i.regimen = 'Fijo' AND ti.nivel_fijo IN ('Calidad', 'Disponibilidad') AND i.id IS DISTINCT FROM _excluir
        AND i.ocurrido_at >= v_mes AND i.ocurrido_at < v_mes_fin;
      IF v_usado + v_cargo > v_aj.tope_cargos_fijo_usd THEN
        v_cobra := greatest(v_aj.tope_cargos_fijo_usd - v_usado, 0);
        v_alertas := v_alertas || format('Tope mensual de USD %s: este mes ya se cobraron USD %s; de los USD %s de este paso se cobran USD %s y el exceso no se cobra.',
          trim_scale(v_aj.tope_cargos_fijo_usd), trim_scale(v_usado), trim_scale(v_cargo), trim_scale(v_cobra));
        v_texto := v_texto || format(' (se cobran USD %s por el tope mensual)', trim_scale(v_cobra));
        v_cargo := v_cobra;
      END IF;
    END IF;

    -- Fijos: faltas de nivel 2 en el mes calendario.
    IF v_reg = 'Fijo' AND v_clase = 'Disponibilidad' AND v_t.disciplinaria THEN
      SELECT count(*) + 1 INTO v_n FROM public.incidencias i JOIN public.tipos_incidencia ti ON ti.nombre = i.tipo
      WHERE i.chopper_id = _chopper AND i.regimen = 'Fijo' AND ti.nivel_fijo = 'Disponibilidad' AND ti.disciplinaria
        AND i.id IS DISTINCT FROM _excluir AND i.ocurrido_at >= v_mes AND i.ocurrido_at <= _fecha;
      IF v_n >= v_aj.pausa_nivel2_mes THEN
        v_alertas := v_alertas || format('%s.ª incidencia de nivel 2 en el mes: Pausa de cuenta 24h + pérdida de prioridad.', v_n);
      END IF;
    END IF;

    -- Regulares: dos críticas seguidas del mismo tipo en el mes.
    IF v_contador = 'Crítica' AND v_previas > 0 THEN
      SELECT i.tipo INTO v_previo FROM public.incidencias i JOIN public.tipos_incidencia ti ON ti.nombre = i.tipo
      WHERE i.chopper_id = _chopper AND i.regimen = 'Regular' AND ti.clase_regular = 'Crítica' AND i.id IS DISTINCT FROM _excluir
        AND i.ocurrido_at >= v_mes AND i.ocurrido_at <= _fecha
      ORDER BY i.ocurrido_at DESC, i.created_at DESC LIMIT 1;
      IF v_previo = _tipo THEN
        v_alertas := v_alertas || format('Dos críticas seguidas del mismo tipo («%s»): Rescisión según Anexo B — requiere confirmación de Franco.', _tipo);
      END IF;
    END IF;

    -- Regulares: la misma falta operativa también en cada uno de los dos meses anteriores.
    IF v_contador = 'Operativa' THEN
      SELECT count(DISTINCT date_trunc('month', i.ocurrido_at AT TIME ZONE 'America/Caracas')) INTO v_n FROM public.incidencias i
      WHERE i.chopper_id = _chopper AND i.regimen = 'Regular' AND i.tipo = _tipo AND i.id IS DISTINCT FROM _excluir
        AND i.ocurrido_at >= (date_trunc('month', _fecha AT TIME ZONE 'America/Caracas') - interval '2 months') AT TIME ZONE 'America/Caracas'
        AND i.ocurrido_at < v_mes;
      IF v_n = 2 THEN
        v_alertas := v_alertas || format('«%s» 3 meses seguidos: Auditoría presencial y revisión de continuidad.', _tipo);
      END IF;
    END IF;

    -- Ambos regímenes: suspensiones en 90 días.
    IF v_susp THEN
      SELECT count(*) + 1 INTO v_n FROM public.incidencias i
      WHERE i.chopper_id = _chopper AND i.regimen = v_reg AND i.suspension AND i.id IS DISTINCT FROM _excluir
        AND i.ocurrido_at > _fecha - interval '90 days' AND i.ocurrido_at <= _fecha;
      IF v_n >= v_aj.suspensiones_terminacion THEN
        v_alertas := v_alertas || format('%s suspensiones en 90 días: Terminación con causa.', v_n);
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('regimen', v_reg, 'clase', v_clase, 'contador', CASE WHEN v_vez IS NULL THEN NULL ELSE coalesce(v_contador, 'Tipo') END,
    'ventana', CASE WHEN v_vez IS NULL THEN NULL WHEN v_contador IS NULL THEN v_t.ventana ELSE 'Mes' END,
    'previas', v_previas, 'vez', v_vez, 'consecuencia', v_texto, 'cargo_usd', v_cargo, 'descuento_pct', v_pct,
    'debito_mercancia', v_debito, 'suspension', v_susp, 'escudo', v_escudo, 'alertas', to_jsonb(v_alertas));
END $$;
GRANT EXECUTE ON FUNCTION public.sugerir_consecuencia(uuid, text, timestamptz, boolean, uuid) TO authenticated, service_role;

-- Al registrar: régimen del chopper, vez, cargo y suspensión. Si la consecuencia es la sugerida se toman sus valores;
-- si se escribió a mano, se leen del texto («USD n», «Suspensión»). El régimen y la vez quedan fijos.
CREATE OR REPLACE FUNCTION public.incidencias_consecuencia() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE s jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.regimen := (SELECT tipo FROM public.choppers WHERE id = NEW.chopper_id);
    s := public.sugerir_consecuencia(NEW.chopper_id, NEW.tipo, NEW.ocurrido_at, NEW.reporto_a_tiempo, NEW.id);
    NEW.vez := (s->>'vez')::smallint;
    IF NEW.consecuencia <> '' AND NEW.consecuencia = coalesce(s->>'consecuencia', '') THEN
      NEW.cargo_usd := (s->>'cargo_usd')::numeric;
      NEW.suspension := (s->>'suspension')::boolean;
    ELSE
      NEW.cargo_usd := public.cargo_en_texto(NEW.consecuencia);
      NEW.suspension := public.suspension_en_texto(NEW.consecuencia);
    END IF;
  ELSE
    NEW.regimen := OLD.regimen;
    NEW.vez := OLD.vez;
    IF NEW.consecuencia IS DISTINCT FROM OLD.consecuencia THEN
      NEW.cargo_usd := public.cargo_en_texto(NEW.consecuencia);
      NEW.suspension := public.suspension_en_texto(NEW.consecuencia);
    ELSE
      NEW.cargo_usd := OLD.cargo_usd;
      NEW.suspension := OLD.suspension;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER incidencias_consecuencia BEFORE INSERT OR UPDATE ON public.incidencias
  FOR EACH ROW EXECUTE FUNCTION public.incidencias_consecuencia();

-- La vista usa i.*: se recrea para que incluya las columnas nuevas y la clasificación del tipo.
DROP VIEW public.incidencias_detalle;
CREATE VIEW public.incidencias_detalle WITH (security_invoker = true) AS
SELECT i.*, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo, t.disciplinaria, r.nombre AS responsable_nombre, a.nombre AS registrado_por_nombre,
  t.codigo AS tipo_codigo, t.nivel_fijo, t.clase_regular
FROM public.incidencias i
JOIN public.choppers c ON c.id = i.chopper_id
LEFT JOIN public.tipos_incidencia t ON t.nombre = i.tipo
LEFT JOIN public.profiles r ON r.id = i.responsable
LEFT JOIN public.profiles a ON a.id = i.registrado_por;
GRANT SELECT ON public.incidencias_detalle TO authenticated;
