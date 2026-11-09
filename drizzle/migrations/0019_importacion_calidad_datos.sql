-- Importación de pedidos y calidad de datos.
--   · orders: programado_para (hora pedida por el cliente) y es_prueba (pedido de prueba).
--   · pedidos_reales: los pedidos sin los de prueba. Toda vista o función que calcule algo lee de aquí (o de
--     orders_tiempos filtrando es_prueba); solo Feedback (pedidos_feedback) y la edición siguen viendo los de prueba.
--   · Puntualidad de programados: entregado − programado_para, con límites en ajustes_puntualidad (Configuración).
--   · Choppers «Por completar»: los crea la importación cuando el ID del sistema y la cédula no están en la flota.
--   · simular_importacion_pedidos: corre la importación y la deshace, para el reporte previo a guardar.
--   · importaciones_pedidos, pedidos_calidad_datos: página «Estado de los datos».
--   · query_pedidos: la consulta SQL vigente que alimenta la importación, con historial de versiones.

-- ============ Pedidos ============
ALTER TABLE public.orders
  ADD COLUMN programado_para timestamptz,
  ADD COLUMN es_prueba boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.orders.programado_para IS 'Fecha y hora de entrega que pidió el cliente (pedidos programados).';
COMMENT ON COLUMN public.orders.es_prueba IS 'Pedido de prueba: se ve en Feedback (tachado) pero no entra en ningún cálculo.';
CREATE INDEX idx_orders_es_prueba ON public.orders (id) WHERE es_prueba;

CREATE VIEW public.pedidos_reales WITH (security_invoker = true) AS
SELECT * FROM public.orders WHERE NOT es_prueba;
COMMENT ON VIEW public.pedidos_reales IS 'Pedidos sin los de prueba: base de todos los cálculos (resúmenes, score, reunión, stock).';
GRANT SELECT ON public.pedidos_reales TO authenticated, service_role;

-- ============ Puntualidad de programados ============
CREATE TABLE public.ajustes_puntualidad (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  a_tiempo_max_min numeric NOT NULL DEFAULT 0 CHECK (a_tiempo_max_min >= 0),
  tarde_leve_max_min numeric NOT NULL DEFAULT 15,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ajustes_puntualidad_orden CHECK (tarde_leve_max_min > a_tiempo_max_min)
);
COMMENT ON TABLE public.ajustes_puntualidad IS 'Programados: hasta a_tiempo_max_min minutos tras la hora pedida es «A tiempo»; hasta tarde_leve_max_min, «Tarde leve»; más, «Tarde».';
INSERT INTO public.ajustes_puntualidad DEFAULT VALUES;
GRANT SELECT, UPDATE ON public.ajustes_puntualidad TO authenticated;
GRANT ALL ON public.ajustes_puntualidad TO service_role;
ALTER TABLE public.ajustes_puntualidad ENABLE ROW LEVEL SECURITY;
CREATE POLICY ajustes_puntualidad_read ON public.ajustes_puntualidad FOR SELECT TO authenticated USING ((SELECT public.is_active_staff()));
CREATE POLICY ajustes_puntualidad_edit ON public.ajustes_puntualidad FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER ajustes_puntualidad_updated BEFORE UPDATE ON public.ajustes_puntualidad FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER ajustes_puntualidad_audit AFTER UPDATE ON public.ajustes_puntualidad FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('ajustes_puntualidad');

-- Registro de cada carga de pedidos (lo escribe importar_pedidos_json).
CREATE TABLE public.importaciones_pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  total integer NOT NULL, nuevos integer NOT NULL, actualizados integer NOT NULL, sin_chopper integer NOT NULL
);
CREATE INDEX idx_importaciones_pedidos_fecha ON public.importaciones_pedidos (created_at DESC);
GRANT SELECT, INSERT ON public.importaciones_pedidos TO authenticated;
GRANT ALL ON public.importaciones_pedidos TO service_role;
ALTER TABLE public.importaciones_pedidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY importaciones_pedidos_read ON public.importaciones_pedidos FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY importaciones_pedidos_create ON public.importaciones_pedidos FOR INSERT TO authenticated WITH CHECK (public.es_staff() AND usuario = auth.uid());

-- ============ Choppers «Por completar» ============
-- Flota «PC» y cédula «PC-…» / WhatsApp vacío solo mientras el chopper está «Por completar»; para pasarlo a
-- Activo, Inactivo o Retirado hacen falta flota, cédula y WhatsApp reales.
ALTER TABLE public.choppers DROP CONSTRAINT choppers_estado_check;
ALTER TABLE public.choppers ADD CONSTRAINT choppers_estado_check CHECK (estado IN ('Activo','Inactivo','Retirado','Por completar'));
ALTER TABLE public.choppers DROP CONSTRAINT choppers_flota_check;
ALTER TABLE public.choppers ADD CONSTRAINT choppers_flota_check CHECK (flota IN ('CC','MC','CG','MG','PC'));
ALTER TABLE public.choppers DROP CONSTRAINT choppers_cedula_check;
ALTER TABLE public.choppers ADD CONSTRAINT choppers_cedula_check CHECK (cedula ~ '^[0-9]{5,10}$' OR (estado = 'Por completar' AND cedula ~ '^PC-'));
ALTER TABLE public.choppers DROP CONSTRAINT choppers_whatsapp_check;
ALTER TABLE public.choppers ADD CONSTRAINT choppers_whatsapp_check CHECK (whatsapp ~ '^04[0-9]{9}$' OR estado = 'Por completar');
ALTER TABLE public.choppers ADD CONSTRAINT choppers_por_completar_flota CHECK (estado = 'Por completar' OR flota <> 'PC');

-- Crea los choppers que trae la importación y no existen (ni por ID del sistema ni por cédula).
-- _choppers: [{ "id_sistema", "cedula", "nombre", "telefono", "vehiculo" }]. Devuelve cuántos creó.
CREATE OR REPLACE FUNCTION public.crear_choppers_por_completar(_choppers jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; n integer := 0; ced text; tel text; ident text;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para crear choppers'; END IF;
  IF jsonb_typeof(_choppers) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato no válido'; END IF;
  FOR c IN SELECT nullif(trim(x.id_sistema), '') AS id_sistema, regexp_replace(coalesce(x.cedula, ''), '[^0-9]', '', 'g') AS cedula,
      nullif(trim(x.nombre), '') AS nombre, x.telefono, x.vehiculo
    FROM jsonb_to_recordset(_choppers) AS x(id_sistema text, cedula text, nombre text, telefono text, vehiculo text)
  LOOP
    CONTINUE WHEN c.id_sistema IS NULL AND c.cedula = '';
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.choppers WHERE id_sistema = c.id_sistema)
      OR EXISTS (SELECT 1 FROM public.choppers WHERE c.cedula <> '' AND cedula = c.cedula);
    ident := coalesce(c.id_sistema, c.cedula);
    ced := CASE WHEN c.cedula ~ '^[0-9]{5,10}$' THEN c.cedula ELSE 'PC-' || ident END;
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.choppers WHERE cedula = ced);
    tel := public.normalizar_telefono_ve(c.telefono);
    INSERT INTO public.choppers (codigo, flota, nombre, cedula, whatsapp, vehiculo, tipo, estado, id_sistema, comentarios)
    VALUES ('', 'PC', CASE WHEN length(coalesce(c.nombre, '')) >= 3 THEN c.nombre ELSE 'Chopper ' || ident END, ced,
      CASE WHEN tel ~ '^04[0-9]{9}$' THEN tel ELSE '' END,
      CASE WHEN c.vehiculo IN ('Moto','Carro') THEN c.vehiculo ELSE 'Moto' END, 'Regular', 'Por completar', c.id_sistema,
      'Creado desde la importación de pedidos el ' || to_char(now() AT TIME ZONE 'America/Caracas', 'DD/MM/YYYY') || '. Completa nombre, cédula, WhatsApp, flota, tipo y vehículo.');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.crear_choppers_por_completar(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_choppers_por_completar(jsonb) TO authenticated;

-- ============ Consulta SQL vigente de pedidos ============
CREATE TABLE public.query_pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL UNIQUE,
  texto text NOT NULL CHECK (length(trim(texto)) > 0 AND length(texto) <= 100000),
  nota text NOT NULL CHECK (length(trim(nota)) BETWEEN 1 AND 500),
  creado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Cada cambio es una versión nueva (no se editan ni borran): número, autor y fecha los pone la base.
CREATE OR REPLACE FUNCTION public.guard_query_pedidos() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('query_pedidos'));
  NEW.version := coalesce((SELECT max(version) FROM public.query_pedidos), 0) + 1;
  NEW.creado_por := auth.uid();
  NEW.created_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_query_pedidos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER query_pedidos_guard BEFORE INSERT ON public.query_pedidos FOR EACH ROW EXECUTE FUNCTION public.guard_query_pedidos();
CREATE TRIGGER query_pedidos_audit AFTER INSERT ON public.query_pedidos FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('query_pedidos');
GRANT SELECT, INSERT ON public.query_pedidos TO authenticated;
GRANT ALL ON public.query_pedidos TO service_role;
ALTER TABLE public.query_pedidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY query_pedidos_read ON public.query_pedidos FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY query_pedidos_create ON public.query_pedidos FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE VIEW public.query_pedidos_detalle WITH (security_invoker = true) AS
SELECT q.*, p.nombre AS creado_por_nombre FROM public.query_pedidos q LEFT JOIN public.profiles p ON p.id = q.creado_por;
GRANT SELECT ON public.query_pedidos_detalle TO authenticated;

-- ============ Vistas y funciones que calculan: sin pedidos de prueba ============
CREATE OR REPLACE VIEW public.modelo_entrega WITH (security_invoker = true) AS
 WITH muestra AS (
         SELECT
                CASE
                    WHEN c.vehiculo = 'Carro'::text THEN 'Carro'::text
                    ELSE 'Moto'::text
                END AS vehiculo,
            o.distancia_km AS km,
            stage_minutes(o.en_camino_at, o.entregado_at) AS minutos
           FROM pedidos_reales o
             JOIN choppers c ON c.id = o.chopper_id
          WHERE NOT o.cancelado AND o.distancia_km > 0::numeric AND o.distancia_km <= 50::numeric AND o.entregado_at >= (now() - '60 days'::interval)
        ), limpia AS (
         SELECT muestra.vehiculo,
            muestra.km,
            muestra.minutos
           FROM muestra
          WHERE
                CASE
                    WHEN muestra.minutos > 0::numeric THEN (muestra.km / (muestra.minutos / 60::numeric)) >= 3::numeric AND (muestra.km / (muestra.minutos / 60::numeric)) <= 90::numeric
                    ELSE false
                END
        ), ajuste AS (
         SELECT limpia.vehiculo,
            count(*) AS n,
            regr_slope(limpia.minutos::double precision, limpia.km::double precision) AS pendiente,
            regr_intercept(limpia.minutos::double precision, limpia.km::double precision) AS intercepto,
            var_samp(limpia.km) AS var_km,
            percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY ((limpia.minutos / limpia.km)::double precision)) AS min_km_mediana,
            percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY ((limpia.km / (limpia.minutos / 60::numeric))::double precision)) AS velocidad_mediana
           FROM limpia
          GROUP BY limpia.vehiculo
        ), modelo AS (
         SELECT ajuste.vehiculo,
            ajuste.n,
            ajuste.velocidad_mediana,
                CASE
                    WHEN ajuste.n >= 20 AND ajuste.var_km > 0::numeric AND ajuste.pendiente > 0::double precision AND ajuste.intercepto >= 0::double precision THEN 'Regresión'::text
                    WHEN ajuste.n >= 5 THEN 'Mediana'::text
                    ELSE NULL::text
                END AS metodo,
                CASE
                    WHEN ajuste.n >= 20 AND ajuste.var_km > 0::numeric AND ajuste.pendiente > 0::double precision AND ajuste.intercepto >= 0::double precision THEN ajuste.intercepto
                    WHEN ajuste.n >= 5 THEN 0::double precision
                    ELSE NULL::double precision
                END AS base_min,
                CASE
                    WHEN ajuste.n >= 20 AND ajuste.var_km > 0::numeric AND ajuste.pendiente > 0::double precision AND ajuste.intercepto >= 0::double precision THEN ajuste.pendiente
                    WHEN ajuste.n >= 5 THEN ajuste.min_km_mediana
                    ELSE NULL::double precision
                END AS min_por_km
           FROM ajuste
        ), margen AS (
         SELECT m_1.vehiculo,
            percentile_cont(0.8::double precision) WITHIN GROUP (ORDER BY (l.minutos::double precision / GREATEST(1::double precision, m_1.base_min + m_1.min_por_km * l.km::double precision))) AS p80
           FROM modelo m_1
             JOIN limpia l ON l.vehiculo = m_1.vehiculo
          WHERE m_1.metodo IS NOT NULL
          GROUP BY m_1.vehiculo
        )
 SELECT v.vehiculo,
    COALESCE(m.n, 0::bigint)::integer AS pedidos_muestra,
    m.metodo,
    round(m.base_min::numeric, 2) AS base_min,
    round(m.min_por_km::numeric, 2) AS min_por_km,
    round(GREATEST(1.1::double precision, COALESCE(g.p80, 1.3::double precision))::numeric, 2) AS margen,
    round(m.velocidad_mediana::numeric, 1) AS velocidad_mediana_kmh
   FROM ( VALUES ('Moto'::text), ('Carro'::text)) v(vehiculo)
     LEFT JOIN modelo m ON m.vehiculo = v.vehiculo
     LEFT JOIN margen g ON g.vehiculo = v.vehiculo;

CREATE OR REPLACE VIEW public.pedidos_cancelados WITH (security_invoker = true) AS
 SELECT o.id,
    o.codigo_pedido,
    o.tipo_programacion,
    o.comercio,
    COALESCE(o.creado_at, o.created_at) AS fecha,
    COALESCE(NULLIF(TRIM(BOTH FROM o.motivo_cancelacion), ''::text), NULLIF(TRIM(BOTH FROM o.estado_origen), ''::text), 'Sin motivo'::text) AS motivo,
    o.chopper_id,
    c.nombre AS chopper_nombre,
    c.codigo AS chopper_codigo,
    c.flota,
    mes_caracas(COALESCE(o.creado_at, o.created_at)) AS mes,
    cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos,
    semana_caracas(COALESCE(o.creado_at, o.created_at)) AS semana
   FROM pedidos_reales o
     LEFT JOIN choppers c ON c.id = o.chopper_id
  WHERE pedido_cancelado(o.cancelado, o.estado_origen);

CREATE OR REPLACE VIEW public.resumen_cancelaciones WITH (security_invoker = true) AS
 WITH base AS (
         SELECT o.tipo_programacion,
            pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado,
            pedido_cancelado(o.cancelado, o.estado_origen) AND cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos
           FROM pedidos_reales o
        )
 SELECT base.tipo_programacion,
    count(*)::integer AS pedidos,
    count(*) FILTER (WHERE base.cancelado)::integer AS cancelados,
    round(100.0 * count(*) FILTER (WHERE base.cancelado AND NOT base.sin_fondos)::numeric / NULLIF(count(*), 0)::numeric, 1) AS porcentaje_cancelados,
    count(*) FILTER (WHERE base.sin_fondos)::integer AS sin_fondos
   FROM base
  GROUP BY base.tipo_programacion
UNION ALL
 SELECT 'total'::text AS tipo_programacion,
    count(*)::integer AS pedidos,
    count(*) FILTER (WHERE base.cancelado)::integer AS cancelados,
    round(100.0 * count(*) FILTER (WHERE base.cancelado AND NOT base.sin_fondos)::numeric / NULLIF(count(*), 0)::numeric, 1) AS porcentaje_cancelados,
    count(*) FILTER (WHERE base.sin_fondos)::integer AS sin_fondos
   FROM base;

CREATE OR REPLACE VIEW public.resumen_cancelaciones_mensual WITH (security_invoker = true) AS
 WITH base AS (
         SELECT mes_caracas(COALESCE(o.creado_at, o.created_at)) AS mes,
            o.tipo_programacion,
            pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado,
            pedido_cancelado(o.cancelado, o.estado_origen) AND cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos
           FROM pedidos_reales o
        )
 SELECT base.mes,
    base.tipo_programacion,
    count(*)::integer AS pedidos,
    count(*) FILTER (WHERE base.cancelado)::integer AS cancelados,
    round(100.0 * count(*) FILTER (WHERE base.cancelado AND NOT base.sin_fondos)::numeric / NULLIF(count(*), 0)::numeric, 1) AS porcentaje_cancelados,
    count(*) FILTER (WHERE base.sin_fondos)::integer AS sin_fondos
   FROM base
  GROUP BY base.mes, base.tipo_programacion
UNION ALL
 SELECT base.mes,
    'total'::text AS tipo_programacion,
    count(*)::integer AS pedidos,
    count(*) FILTER (WHERE base.cancelado)::integer AS cancelados,
    round(100.0 * count(*) FILTER (WHERE base.cancelado AND NOT base.sin_fondos)::numeric / NULLIF(count(*), 0)::numeric, 1) AS porcentaje_cancelados,
    count(*) FILTER (WHERE base.sin_fondos)::integer AS sin_fondos
   FROM base
  GROUP BY base.mes;

CREATE OR REPLACE VIEW public.resumen_cancelaciones_semanal WITH (security_invoker = true) AS
 WITH base AS (
         SELECT semana_caracas(COALESCE(o.creado_at, o.created_at)) AS semana,
            o.tipo_programacion,
            pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado,
            pedido_cancelado(o.cancelado, o.estado_origen) AND cancelacion_sin_fondos(o.motivo_cancelacion) AS sin_fondos
           FROM pedidos_reales o
        )
 SELECT base.semana,
    base.tipo_programacion,
    count(*)::integer AS pedidos,
    count(*) FILTER (WHERE base.cancelado)::integer AS cancelados,
    round(100.0 * count(*) FILTER (WHERE base.cancelado AND NOT base.sin_fondos)::numeric / NULLIF(count(*), 0)::numeric, 1) AS porcentaje_cancelados,
    count(*) FILTER (WHERE base.sin_fondos)::integer AS sin_fondos
   FROM base
  GROUP BY base.semana, base.tipo_programacion
UNION ALL
 SELECT base.semana,
    'total'::text AS tipo_programacion,
    count(*)::integer AS pedidos,
    count(*) FILTER (WHERE base.cancelado)::integer AS cancelados,
    round(100.0 * count(*) FILTER (WHERE base.cancelado AND NOT base.sin_fondos)::numeric / NULLIF(count(*), 0)::numeric, 1) AS porcentaje_cancelados,
    count(*) FILTER (WHERE base.sin_fondos)::integer AS sin_fondos
   FROM base
  GROUP BY base.semana;

CREATE OR REPLACE VIEW public.resumen_entregas WITH (security_invoker = true) AS
 WITH base AS (
         SELECT o.tipo_programacion,
            estado_no_completado(o.estado_origen) AS otro_estado,
            o.estado_origen IS NULL AS sin_estado,
            EXTRACT(epoch FROM o.entregado_at -
                CASE
                    WHEN o.tipo_programacion = 'asap'::text THEN o.creado_at
                    ELSE COALESCE(LEAST(o.primera_asignacion_at, o.asignado_at), o.picking_at)
                END) / 60::numeric AS minutos
           FROM pedidos_reales o
          WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL
        )
 SELECT tipo_programacion,
    count(*) FILTER (WHERE NOT otro_estado)::integer AS entregados,
    count(*) FILTER (WHERE otro_estado)::integer AS con_otro_estado,
    count(*) FILTER (WHERE sin_estado)::integer AS sin_estado_origen,
    round(avg(minutos) FILTER (WHERE NOT otro_estado AND minutos >= 0::numeric AND minutos <= 1440::numeric), 1) AS promedio_min,
    round(percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (minutos::double precision)) FILTER (WHERE NOT otro_estado AND minutos >= 0::numeric AND minutos <= 1440::numeric)::numeric, 1) AS mediana_min,
    count(*) FILTER (WHERE NOT otro_estado AND (minutos IS NULL OR minutos < 0::numeric OR minutos > 1440::numeric))::integer AS sin_tiempo_valido
   FROM base
  GROUP BY tipo_programacion;

CREATE OR REPLACE VIEW public.resumen_entregas_mensual WITH (security_invoker = true) AS
 WITH base AS (
         SELECT mes_caracas(COALESCE(o.creado_at, o.created_at)) AS mes,
            o.tipo_programacion,
            estado_no_completado(o.estado_origen) AS otro_estado,
            o.estado_origen IS NULL AS sin_estado,
            EXTRACT(epoch FROM o.entregado_at -
                CASE
                    WHEN o.tipo_programacion = 'asap'::text THEN o.creado_at
                    ELSE COALESCE(LEAST(o.primera_asignacion_at, o.asignado_at), o.picking_at)
                END) / 60::numeric AS minutos
           FROM pedidos_reales o
          WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL
        )
 SELECT mes,
    tipo_programacion,
    count(*) FILTER (WHERE NOT otro_estado)::integer AS entregados,
    count(*) FILTER (WHERE otro_estado)::integer AS con_otro_estado,
    count(*) FILTER (WHERE sin_estado)::integer AS sin_estado_origen,
    round(avg(minutos) FILTER (WHERE NOT otro_estado AND minutos >= 0::numeric AND minutos <= 1440::numeric), 1) AS promedio_min,
    round(percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (minutos::double precision)) FILTER (WHERE NOT otro_estado AND minutos >= 0::numeric AND minutos <= 1440::numeric)::numeric, 1) AS mediana_min,
    count(*) FILTER (WHERE NOT otro_estado AND (minutos IS NULL OR minutos < 0::numeric OR minutos > 1440::numeric))::integer AS sin_tiempo_valido
   FROM base
  GROUP BY mes, tipo_programacion;

CREATE OR REPLACE VIEW public.resumen_entregas_semanal WITH (security_invoker = true) AS
 WITH base AS (
         SELECT semana_caracas(COALESCE(o.creado_at, o.created_at)) AS semana,
            o.tipo_programacion,
            estado_no_completado(o.estado_origen) AS otro_estado,
            o.estado_origen IS NULL AS sin_estado,
            EXTRACT(epoch FROM o.entregado_at -
                CASE
                    WHEN o.tipo_programacion = 'asap'::text THEN o.creado_at
                    ELSE COALESCE(o.asignado_at, o.picking_at)
                END) / 60::numeric AS minutos
           FROM pedidos_reales o
          WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL
        )
 SELECT semana,
    tipo_programacion,
    count(*) FILTER (WHERE NOT otro_estado)::integer AS entregados,
    count(*) FILTER (WHERE otro_estado)::integer AS con_otro_estado,
    count(*) FILTER (WHERE sin_estado)::integer AS sin_estado_origen,
    round(avg(minutos) FILTER (WHERE NOT otro_estado AND minutos >= 0::numeric AND minutos <= 1440::numeric), 1) AS promedio_min,
    round(percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (minutos::double precision)) FILTER (WHERE NOT otro_estado AND minutos >= 0::numeric AND minutos <= 1440::numeric)::numeric, 1) AS mediana_min,
    count(*) FILTER (WHERE NOT otro_estado AND (minutos IS NULL OR minutos < 0::numeric OR minutos > 1440::numeric))::integer AS sin_tiempo_valido
   FROM base
  GROUP BY semana, tipo_programacion;

CREATE OR REPLACE VIEW public.resumen_estados_excluidos WITH (security_invoker = true) AS
 SELECT estado_origen,
    count(*)::integer AS pedidos
   FROM pedidos_reales orders
  WHERE NOT cancelado AND entregado_at IS NOT NULL AND estado_no_completado(estado_origen)
  GROUP BY estado_origen;

CREATE OR REPLACE VIEW public.resumen_estados_excluidos_mensual WITH (security_invoker = true) AS
 SELECT mes_caracas(COALESCE(creado_at, created_at)) AS mes,
    estado_origen,
    count(*)::integer AS pedidos
   FROM pedidos_reales orders
  WHERE NOT cancelado AND entregado_at IS NOT NULL AND estado_no_completado(estado_origen)
  GROUP BY (mes_caracas(COALESCE(creado_at, created_at))), estado_origen;

CREATE OR REPLACE VIEW public.resumen_estados_excluidos_semanal WITH (security_invoker = true) AS
 SELECT semana_caracas(COALESCE(creado_at, created_at)) AS semana,
    estado_origen,
    count(*)::integer AS pedidos
   FROM pedidos_reales orders
  WHERE NOT cancelado AND entregado_at IS NOT NULL AND estado_no_completado(estado_origen)
  GROUP BY (semana_caracas(COALESCE(creado_at, created_at))), estado_origen;

CREATE OR REPLACE VIEW public.stock_choppers WITH (security_invoker = true) AS
 SELECT c.id AS chopper_id,
    c.codigo AS chopper_codigo,
    c.nombre AS chopper_nombre,
    c.flota,
        CASE
            WHEN c.flota ~~ '_G'::text THEN 'Guarenas-Guatire'::text
            ELSE 'Caracas'::text
        END AS ciudad,
    c.estado AS chopper_estado,
    c.tipo AS chopper_tipo,
    c.vehiculo,
    u.id AS ubicacion_id,
    p.id AS producto_id,
    p.codigo AS producto_codigo,
    p.nombre AS producto_nombre,
    p.unidad,
    p.activo AS producto_activo,
    p.precio_venta,
    COALESCE(m.saldo_inicial, 0::bigint)::integer AS saldo_inicial,
    COALESCE(m.cargado, 0::bigint)::integer AS cargado,
    COALESCE(m.devuelto, 0::bigint)::integer AS devuelto,
    COALESCE(m.merma, 0::bigint)::integer AS merma,
    COALESCE(m.ajustes, 0::bigint)::integer AS ajustes,
    COALESCE(k.consumido, 0::bigint)::integer AS consumido,
    s.disponible,
    t.tope,
    p.minimo_pct,
    t.minimo,
        CASE
            WHEN t.tope > 0 THEN round(s.disponible::numeric * 100.0 / t.tope::numeric)::integer
            ELSE NULL::integer
        END AS porcentaje,
    GREATEST(t.tope - s.disponible, 0) AS para_tope,
        CASE
            WHEN c.estado <> 'Activo'::text THEN 'Congelado'::text
            WHEN s.disponible < 0 THEN 'Negativo'::text
            WHEN t.tope > 0 AND s.disponible = 0 THEN 'Agotado'::text
            WHEN s.disponible <= t.minimo THEN 'Bajo'::text
            ELSE 'OK'::text
        END AS estado_stock,
    GREATEST(m.ultimo_movimiento, k.ultimo_pedido) AS ultima_actividad,
    q.ultimo_conteo,
    (now() AT TIME ZONE 'America/Caracas'::text)::date - (COALESCE(q.ultimo_conteo, m.primer_movimiento) AT TIME ZONE 'America/Caracas'::text)::date AS dias_sin_conteo
   FROM choppers c
     JOIN stock_ubicaciones u ON u.chopper_id = c.id
     CROSS JOIN productos p
     LEFT JOIN LATERAL ( SELECT count(*) AS movimientos,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id = u.id THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) FILTER (WHERE inventario_movimientos.tipo = 'Saldo inicial'::text) AS saldo_inicial,
            sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.destino_id = u.id AND (inventario_movimientos.tipo = ANY (ARRAY['Entrega a chopper'::text, 'Entrega desde punto'::text, 'Entrega desde buffer'::text]))) AS cargado,
            sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.origen_id = u.id AND inventario_movimientos.tipo = 'Devolución'::text) AS devuelto,
            sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.origen_id = u.id AND inventario_movimientos.tipo = 'Merma'::text) AS merma,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id = u.id THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) FILTER (WHERE inventario_movimientos.tipo = ANY (ARRAY['Ajuste'::text, 'Ajuste por conteo'::text])) AS ajustes,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id = u.id THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) AS neto,
            max(inventario_movimientos.fecha) AS ultimo_movimiento,
            min(inventario_movimientos.fecha) AS primer_movimiento
           FROM inventario_movimientos
          WHERE (inventario_movimientos.origen_id = u.id OR inventario_movimientos.destino_id = u.id) AND inventario_movimientos.producto_id = p.id) m ON true
     LEFT JOIN LATERAL ( SELECT sum(pp.cantidad) AS consumido,
            max(COALESCE(o.creado_at, o.created_at)) AS ultimo_pedido
           FROM pedido_productos pp
             JOIN pedidos_reales o ON o.id = pp.order_id
          WHERE o.chopper_id = c.id AND pp.producto_id = p.id AND NOT o.cancelado) k ON true
     LEFT JOIN LATERAL ( SELECT max(stock_conteos.fecha) AS ultimo_conteo
           FROM stock_conteos
          WHERE stock_conteos.ubicacion_id = u.id AND stock_conteos.producto_id = p.id) q ON true
     CROSS JOIN LATERAL ( SELECT (COALESCE(m.neto, 0::bigint) - COALESCE(k.consumido, 0::bigint))::integer AS disponible) s
     CROSS JOIN LATERAL ( SELECT x.tope,
            ceil((x.tope * p.minimo_pct)::numeric / 100.0)::integer AS minimo
           FROM ( SELECT
                        CASE
                            WHEN c.tipo = 'Regular'::text THEN p.tope_regular
                            ELSE p.tope_fijo
                        END AS tope) x) t
  WHERE m.movimientos > 0 OR k.consumido > 0;

CREATE OR REPLACE VIEW public.stock_conciliacion WITH (security_invoker = true) AS
 SELECT p.id AS producto_id,
    p.codigo AS producto_codigo,
    p.nombre AS producto_nombre,
    p.unidad,
    COALESCE(l.ingresado, 0::bigint)::integer AS ingresado,
    COALESCE(l.saldo_inicial, 0::bigint)::integer AS saldo_inicial,
    COALESCE(l.ajustes, 0::bigint)::integer AS ajustes,
    COALESCE(l.mermas, 0::bigint)::integer AS mermas,
    COALESCE(k.consumo, 0::bigint)::integer AS consumo,
    (COALESCE(l.ingresado, 0::bigint) + COALESCE(l.saldo_inicial, 0::bigint) + COALESCE(l.ajustes, 0::bigint) - COALESCE(l.mermas, 0::bigint) - COALESCE(k.consumo, 0::bigint))::integer AS esperado,
    COALESCE(sd.sede, 0::bigint)::integer AS sede,
    COALESCE(sd.punto, 0::bigint)::integer AS punto,
    COALESCE(sd.buffers, 0::bigint)::integer AS buffers,
    COALESCE(ch.choppers, 0::bigint)::integer AS choppers,
    (COALESCE(sd.sede, 0::bigint) + COALESCE(sd.punto, 0::bigint) + COALESCE(sd.buffers, 0::bigint) + COALESCE(ch.choppers, 0::bigint))::integer AS en_ubicaciones,
    (COALESCE(sd.sede, 0::bigint) + COALESCE(sd.punto, 0::bigint) + COALESCE(sd.buffers, 0::bigint) + COALESCE(ch.choppers, 0::bigint) - (COALESCE(l.ingresado, 0::bigint) + COALESCE(l.saldo_inicial, 0::bigint) + COALESCE(l.ajustes, 0::bigint) - COALESCE(l.mermas, 0::bigint) - COALESCE(k.consumo, 0::bigint)))::integer AS diferencia
   FROM productos p
     LEFT JOIN LATERAL ( SELECT sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.tipo = 'Ingreso de proveedor'::text) AS ingresado,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id IS NOT NULL THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) FILTER (WHERE inventario_movimientos.tipo = 'Saldo inicial'::text) AS saldo_inicial,
            sum(
                CASE
                    WHEN inventario_movimientos.destino_id IS NOT NULL THEN inventario_movimientos.cantidad
                    ELSE - inventario_movimientos.cantidad
                END) FILTER (WHERE inventario_movimientos.tipo = ANY (ARRAY['Ajuste'::text, 'Ajuste por conteo'::text])) AS ajustes,
            sum(inventario_movimientos.cantidad) FILTER (WHERE inventario_movimientos.tipo = 'Merma'::text) AS mermas
           FROM inventario_movimientos
          WHERE inventario_movimientos.producto_id = p.id) l ON true
     LEFT JOIN LATERAL ( SELECT sum(pp.cantidad) AS consumo
           FROM pedido_productos pp
             JOIN pedidos_reales o ON o.id = pp.order_id
          WHERE pp.producto_id = p.id AND NOT o.cancelado AND o.chopper_id IS NOT NULL) k ON true
     LEFT JOIN LATERAL ( SELECT sum(stock_saldos.saldo) FILTER (WHERE stock_saldos.ubicacion_tipo = 'Sede'::text) AS sede,
            sum(stock_saldos.saldo) FILTER (WHERE stock_saldos.ubicacion_tipo = 'Punto'::text) AS punto,
            sum(stock_saldos.saldo) FILTER (WHERE stock_saldos.ubicacion_tipo = 'Buffer'::text) AS buffers
           FROM stock_saldos
          WHERE stock_saldos.producto_id = p.id) sd ON true
     LEFT JOIN LATERAL ( SELECT sum(stock_choppers.disponible) AS choppers
           FROM stock_choppers
          WHERE stock_choppers.producto_id = p.id) ch ON true;

CREATE OR REPLACE VIEW public.stock_historial WITH (security_invoker = true) AS
 SELECT m.id::text AS id,
    m.id AS movimiento_id,
    NULL::uuid AS order_id,
    m.fecha,
    m.tipo,
    m.producto_id,
    p.nombre AS producto_nombre,
    p.unidad,
    m.cantidad,
    m.origen_id,
    COALESCE(co.nombre, uo.nombre) AS origen_nombre,
    uo.tipo AS origen_tipo,
    m.destino_id,
    COALESCE(cd.nombre, ud.nombre) AS destino_nombre,
    ud.tipo AS destino_tipo,
    m.chopper_id,
        CASE
            WHEN m.chopper_id IS NULL THEN NULL::integer
            WHEN ud.chopper_id = m.chopper_id THEN m.cantidad
            ELSE - m.cantidad
        END AS efecto_chopper,
    m.nota,
    m.motivo_merma,
    NULL::text AS codigo_pedido,
    false AS cancelado,
    m.saldo_origen,
    m.saldo_destino,
    m.deuda_id,
    d.codigo AS deuda_codigo,
    m.registrado_por,
    pr.email AS registrado_por_email
   FROM inventario_movimientos m
     JOIN productos p ON p.id = m.producto_id
     LEFT JOIN stock_ubicaciones uo ON uo.id = m.origen_id
     LEFT JOIN choppers co ON co.id = uo.chopper_id
     LEFT JOIN stock_ubicaciones ud ON ud.id = m.destino_id
     LEFT JOIN choppers cd ON cd.id = ud.chopper_id
     LEFT JOIN debts d ON d.id = m.deuda_id
     LEFT JOIN profiles pr ON pr.id = m.registrado_por
UNION ALL
 SELECT (('pedido-'::text || pp.order_id) || '-'::text) || pp.producto_id AS id,
    NULL::uuid AS movimiento_id,
    o.id AS order_id,
    COALESCE(o.creado_at, o.created_at) AS fecha,
    'Consumo por pedido'::text AS tipo,
    pp.producto_id,
    p.nombre AS producto_nombre,
    p.unidad,
    pp.cantidad,
    u.id AS origen_id,
    c.nombre AS origen_nombre,
    'Chopper'::text AS origen_tipo,
    NULL::uuid AS destino_id,
    NULL::text AS destino_nombre,
    NULL::text AS destino_tipo,
    o.chopper_id,
    - pp.cantidad AS efecto_chopper,
    o.comercio AS nota,
    NULL::text AS motivo_merma,
    o.codigo_pedido,
    o.cancelado,
    NULL::integer AS saldo_origen,
    NULL::integer AS saldo_destino,
    NULL::uuid AS deuda_id,
    NULL::text AS deuda_codigo,
    NULL::uuid AS registrado_por,
    NULL::text AS registrado_por_email
   FROM pedido_productos pp
     JOIN pedidos_reales o ON o.id = pp.order_id
     JOIN productos p ON p.id = pp.producto_id
     JOIN choppers c ON c.id = o.chopper_id
     LEFT JOIN stock_ubicaciones u ON u.chopper_id = o.chopper_id
  WHERE pp.cantidad > 0;

CREATE OR REPLACE VIEW public.stock_sede WITH (security_invoker = true) AS
 SELECT p.id AS producto_id,
    p.codigo AS producto_codigo,
    p.nombre AS producto_nombre,
    p.unidad,
    p.activo AS producto_activo,
    p.sede_minimo,
    p.sede_maximo,
    p.buffer_soporte,
    p.precio_venta,
    sede.saldo AS saldo_sede,
    COALESCE(punto.saldo, 0) AS saldo_punto,
    COALESCE(ch.en_choppers, 0::bigint)::integer AS en_choppers,
    COALESCE(c4.consumo, 0::bigint)::integer AS consumo_4_semanas,
    round(COALESCE(c4.consumo, 0::bigint)::numeric / 4.0, 1) AS consumo_semanal,
        CASE
            WHEN COALESCE(c4.consumo, 0::bigint) > 0 THEN round(sede.saldo::numeric / (c4.consumo::numeric / 4.0), 1)
            ELSE NULL::numeric
        END AS cobertura_semanas,
        CASE
            WHEN sede.saldo < p.sede_minimo THEN 'Bajo mínimo'::text
            WHEN sede.saldo > p.sede_maximo THEN 'Sobre máximo'::text
            ELSE 'OK'::text
        END AS estado_sede,
        CASE
            WHEN sede.saldo < p.sede_minimo THEN p.sede_maximo - sede.saldo
            ELSE 0
        END AS pedir_proveedor
   FROM productos p
     JOIN stock_saldos sede ON sede.producto_id = p.id AND sede.ubicacion_tipo = 'Sede'::text
     LEFT JOIN stock_saldos punto ON punto.producto_id = p.id AND punto.ubicacion_tipo = 'Punto'::text AND punto.ubicacion_activa
     LEFT JOIN LATERAL ( SELECT sum(GREATEST(sc.disponible, 0)) AS en_choppers
           FROM stock_choppers sc
          WHERE sc.producto_id = p.id) ch ON true
     LEFT JOIN LATERAL ( SELECT sum(pp.cantidad) AS consumo
           FROM pedido_productos pp
             JOIN pedidos_reales o ON o.id = pp.order_id
          WHERE pp.producto_id = p.id AND NOT o.cancelado AND dia_pedido(o.creado_at, o.created_at) > ((now() AT TIME ZONE 'America/Caracas'::text)::date - 28)) c4 ON true;

CREATE OR REPLACE FUNCTION public.asistencia_chopper(_chopper uuid, _desde date, _hasta date)
 RETURNS TABLE(fecha date, turno text, hora_inicio time without time zone, hora_fin time without time zone, estado text, asistencia_id uuid, nota text, compensa_fecha date, compensada_por date, pedidos integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'Solo administración puede ver la asistencia.';
  END IF;
  IF _hasta < _desde OR _hasta - _desde > 400 THEN
    RAISE EXCEPTION 'Rango de fechas no válido.';
  END IF;
  RETURN QUERY
  WITH dias AS (
    SELECT d::date AS fecha FROM generate_series(_desde, _hasta, interval '1 day') d
  ), base AS (
    SELECT dias.fecha, a.id AS asistencia_id, a.tipo, a.nota, a.compensa_falta_id,
           coalesce(a.turno, public.turno_programado(_chopper, dias.fecha)) AS turno
    FROM dias LEFT JOIN public.asistencias a ON a.chopper_id = _chopper AND a.fecha = dias.fecha
  )
  SELECT b.fecha, b.turno, t.hora_inicio, t.hora_fin,
    CASE
      WHEN b.tipo = 'Falta' AND comp.id IS NOT NULL THEN 'Falta compensada'
      WHEN b.tipo IS NOT NULL THEN b.tipo
      WHEN b.fecha < (SELECT (c.created_at AT TIME ZONE 'America/Caracas')::date FROM public.choppers c WHERE c.id = _chopper) THEN 'Antes de su ingreso'
      WHEN b.fecha > (now() AT TIME ZONE 'America/Caracas')::date THEN CASE WHEN t.hora_inicio IS NOT NULL THEN 'Programado' ELSE 'Libre' END
      WHEN t.hora_inicio IS NOT NULL THEN 'Trabajado'
      WHEN b.turno = 'NC' THEN 'Por confirmar'
      ELSE 'Libre'
    END,
    b.asistencia_id, b.nota,
    (SELECT f.fecha FROM public.asistencias f WHERE f.id = b.compensa_falta_id),
    comp.fecha,
    (SELECT count(*)::int FROM public.pedidos_reales o
      WHERE o.chopper_id = _chopper AND NOT o.cancelado AND public.dia_pedido(o.creado_at, o.created_at) = b.fecha)
  FROM base b
  LEFT JOIN public.turnos t ON t.codigo = b.turno
  LEFT JOIN public.asistencias comp ON comp.compensa_falta_id = b.asistencia_id
  ORDER BY b.fecha;
END $function$;

CREATE OR REPLACE FUNCTION public.consumo_chopper(_chopper uuid, _producto uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(sum(pp.cantidad),0)::integer
  FROM public.pedido_productos pp JOIN public.pedidos_reales o ON o.id = pp.order_id
  WHERE o.chopper_id = _chopper AND pp.producto_id = _producto AND NOT o.cancelado
$function$;

-- Importación: guarda programado_para y registra cada carga.
CREATE OR REPLACE FUNCTION public.importar_pedidos_json(_pedidos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE _nuevos int; _actualizados int; _total int; _sin_chopper int; _vias jsonb; _faltan jsonb;
BEGIN
  IF NOT public.es_staff() THEN RAISE EXCEPTION 'No tienes permiso para cargar pedidos'; END IF;
  IF jsonb_typeof(_pedidos) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato de pedidos no válido'; END IF;

  DROP TABLE IF EXISTS pg_temp._p;
  CREATE TEMP TABLE _p ON COMMIT DROP AS
  SELECT DISTINCT ON (trim(x.codigo_pedido)) trim(x.codigo_pedido) AS codigo, x.*, NULL::uuid AS chopper, NULL::text AS via, NULL::uuid AS chopper_ant
  FROM jsonb_to_recordset(_pedidos) AS x(
    codigo_pedido text, id_chopper_sistema text, cedula_chopper text, telefono_chopper text, nombre_chopper text,
    comercio text, tipo_programacion text,
    creado_at timestamptz, programado_para timestamptz, primera_asignacion_at timestamptz, asignado_at timestamptz, picking_at timestamptz, inicio_picking_at timestamptz, ultimo_producto_at timestamptz, checkout_at timestamptz, en_camino_at timestamptz, entregado_at timestamptz,
    cantidad_productos_pedidos int, cantidad_productos_surtidos int, productos_eliminados int, reemplazos_ofrecidos int, reemplazos_aceptados int, reemplazos_rechazados int,
    distancia_km numeric, calificacion_cliente int, comentario_cliente text, comentarios_predefinidos text, vehiculo_pedido text,
    cancelado boolean, motivo_cancelacion text, estado text, orden int,
    reasignaciones int, id_chopper_anterior text, cedula_chopper_anterior text, bolsas int)
  WHERE coalesce(trim(x.codigo_pedido),'') <> ''
  ORDER BY trim(x.codigo_pedido), x.orden DESC NULLS LAST;
  SELECT count(*) INTO _total FROM _p;
  UPDATE _p SET vehiculo_pedido = NULL WHERE vehiculo_pedido NOT IN ('Moto','Carro');

  -- Asignación del chopper.
  UPDATE _p SET chopper = c.id, via = 'ID del sistema' FROM public.choppers c
  WHERE _p.chopper IS NULL AND nullif(trim(_p.id_chopper_sistema),'') IS NOT NULL AND c.id_sistema = trim(_p.id_chopper_sistema);
  UPDATE _p SET chopper = c.id, via = 'Cédula' FROM public.choppers c
  WHERE _p.chopper IS NULL AND regexp_replace(coalesce(_p.cedula_chopper,''), '[^0-9]', '', 'g') <> ''
    AND c.cedula = regexp_replace(_p.cedula_chopper, '[^0-9]', '', 'g');
  UPDATE _p SET chopper = c.id, via = 'Teléfono' FROM public.choppers c
  WHERE _p.chopper IS NULL AND public.normalizar_telefono_ve(_p.telefono_chopper) <> '' AND c.whatsapp = public.normalizar_telefono_ve(_p.telefono_chopper);
  -- Por nombre solo si hay exactamente un chopper con ese nombre.
  UPDATE _p SET chopper = u.id, via = 'Nombre' FROM (
    SELECT lower(trim(nombre)) AS n, (array_agg(id))[1] AS id FROM public.choppers GROUP BY 1 HAVING count(*) = 1
  ) u
  WHERE _p.chopper IS NULL AND lower(trim(coalesce(_p.nombre_chopper,''))) <> '' AND u.n = lower(trim(_p.nombre_chopper));

  -- Chopper anterior (si el archivo lo trae): solo por ID del sistema o cédula, para no adivinar.
  UPDATE _p SET chopper_ant = c.id FROM public.choppers c
  WHERE nullif(trim(_p.id_chopper_anterior),'') IS NOT NULL AND c.id_sistema = trim(_p.id_chopper_anterior);
  UPDATE _p SET chopper_ant = c.id FROM public.choppers c
  WHERE _p.chopper_ant IS NULL AND regexp_replace(coalesce(_p.cedula_chopper_anterior,''), '[^0-9]', '', 'g') <> ''
    AND c.cedula = regexp_replace(_p.cedula_chopper_anterior, '[^0-9]', '', 'g');
  -- Un chopper anterior distinto del que entregó ya es una reasignación, aunque no venga el número.
  UPDATE _p SET reasignaciones = 1
  WHERE reasignaciones IS NULL AND chopper_ant IS NOT NULL AND chopper IS NOT NULL AND chopper_ant <> chopper;

  -- Pedidos existentes: solo se pisan los campos que vienen con valor, y solo si algo cambia
  -- (así no se llena el Historial al recargar el mismo archivo).
  UPDATE public.orders o SET
    chopper_id = coalesce(p.chopper, o.chopper_id),
    id_chopper_sistema = coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
    cedula_chopper = coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
    comercio = coalesce(nullif(trim(p.comercio),''), o.comercio),
    tipo_programacion = coalesce(p.tipo_programacion, o.tipo_programacion),
    creado_at = coalesce(p.creado_at, o.creado_at), programado_para = coalesce(p.programado_para, o.programado_para), primera_asignacion_at = coalesce(p.primera_asignacion_at, o.primera_asignacion_at),
    reasignaciones = greatest(p.reasignaciones, o.reasignaciones), asignado_at = coalesce(p.asignado_at, o.asignado_at),
    picking_at = coalesce(p.picking_at, o.picking_at), inicio_picking_at = coalesce(p.inicio_picking_at, o.inicio_picking_at),
    ultimo_producto_at = coalesce(p.ultimo_producto_at, o.ultimo_producto_at), checkout_at = coalesce(p.checkout_at, o.checkout_at),
    en_camino_at = coalesce(p.en_camino_at, o.en_camino_at), entregado_at = coalesce(p.entregado_at, o.entregado_at),
    cantidad_productos_pedidos = coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos),
    cantidad_productos_surtidos = coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
    productos_eliminados = coalesce(p.productos_eliminados, o.productos_eliminados),
    reemplazos_ofrecidos = coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
    reemplazos_aceptados = coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados),
    reemplazos_rechazados = coalesce(p.reemplazos_rechazados, o.reemplazos_rechazados),
    distancia_km = coalesce(p.distancia_km, o.distancia_km),
    calificacion_cliente = coalesce(p.calificacion_cliente, o.calificacion_cliente),
    comentario_cliente = coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
    comentarios_predefinidos = coalesce(nullif(trim(p.comentarios_predefinidos),''), o.comentarios_predefinidos),
    vehiculo_pedido = coalesce(p.vehiculo_pedido, o.vehiculo_pedido),
    cancelado = coalesce(p.cancelado, o.cancelado),
    motivo_cancelacion = coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
    estado_origen = coalesce(nullif(trim(p.estado),''), o.estado_origen)
  FROM _p p
  WHERE o.codigo_pedido = p.codigo
    AND (o.chopper_id, o.id_chopper_sistema, o.cedula_chopper, o.comercio, o.tipo_programacion, o.creado_at, o.programado_para, o.primera_asignacion_at, o.reasignaciones, o.asignado_at, o.picking_at, o.inicio_picking_at,
         o.ultimo_producto_at, o.checkout_at, o.en_camino_at, o.entregado_at, o.cantidad_productos_pedidos, o.cantidad_productos_surtidos, o.productos_eliminados,
         o.reemplazos_ofrecidos, o.reemplazos_aceptados, o.reemplazos_rechazados, o.distancia_km, o.calificacion_cliente, o.comentario_cliente,
         o.comentarios_predefinidos, o.vehiculo_pedido, o.cancelado, o.motivo_cancelacion, o.estado_origen)
    IS DISTINCT FROM
        (coalesce(p.chopper, o.chopper_id), coalesce(nullif(trim(p.id_chopper_sistema),''), o.id_chopper_sistema),
         coalesce(nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''), o.cedula_chopper),
         coalesce(nullif(trim(p.comercio),''), o.comercio), coalesce(p.tipo_programacion, o.tipo_programacion),
         coalesce(p.creado_at, o.creado_at), coalesce(p.programado_para, o.programado_para), coalesce(p.primera_asignacion_at, o.primera_asignacion_at),
         greatest(p.reasignaciones, o.reasignaciones), coalesce(p.asignado_at, o.asignado_at), coalesce(p.picking_at, o.picking_at), coalesce(p.inicio_picking_at, o.inicio_picking_at),
         coalesce(p.ultimo_producto_at, o.ultimo_producto_at), coalesce(p.checkout_at, o.checkout_at), coalesce(p.en_camino_at, o.en_camino_at), coalesce(p.entregado_at, o.entregado_at),
         coalesce(p.cantidad_productos_pedidos, o.cantidad_productos_pedidos), coalesce(p.cantidad_productos_surtidos, o.cantidad_productos_surtidos),
         coalesce(p.productos_eliminados, o.productos_eliminados), coalesce(p.reemplazos_ofrecidos, o.reemplazos_ofrecidos),
         coalesce(p.reemplazos_aceptados, o.reemplazos_aceptados), coalesce(p.reemplazos_rechazados, o.reemplazos_rechazados), coalesce(p.distancia_km, o.distancia_km),
         coalesce(p.calificacion_cliente, o.calificacion_cliente), coalesce(nullif(trim(p.comentario_cliente),''), o.comentario_cliente),
         coalesce(nullif(trim(p.comentarios_predefinidos),''), o.comentarios_predefinidos), coalesce(p.vehiculo_pedido, o.vehiculo_pedido),
         coalesce(p.cancelado, o.cancelado), coalesce(nullif(trim(p.motivo_cancelacion),''), o.motivo_cancelacion),
         coalesce(nullif(trim(p.estado),''), o.estado_origen));
  GET DIAGNOSTICS _actualizados = ROW_COUNT;

  INSERT INTO public.orders (codigo_pedido, chopper_id, id_chopper_sistema, cedula_chopper, comercio, tipo_programacion,
    creado_at, programado_para, primera_asignacion_at, reasignaciones, asignado_at, picking_at, inicio_picking_at, ultimo_producto_at, checkout_at, en_camino_at, entregado_at,
    cantidad_productos_pedidos, cantidad_productos_surtidos, productos_eliminados, reemplazos_ofrecidos, reemplazos_aceptados, reemplazos_rechazados,
    distancia_km, calificacion_cliente, comentario_cliente, comentarios_predefinidos, vehiculo_pedido, cancelado, motivo_cancelacion, estado_origen)
  SELECT p.codigo, p.chopper, nullif(trim(p.id_chopper_sistema),''), nullif(regexp_replace(coalesce(p.cedula_chopper,''), '[^0-9]', '', 'g'),''),
    coalesce(nullif(trim(p.comercio),''), 'Sin comercio'), coalesce(p.tipo_programacion, 'asap'),
    p.creado_at, p.programado_para, p.primera_asignacion_at, coalesce(p.reasignaciones, 0), p.asignado_at, p.picking_at, p.inicio_picking_at, p.ultimo_producto_at, p.checkout_at, p.en_camino_at, p.entregado_at,
    p.cantidad_productos_pedidos, p.cantidad_productos_surtidos, p.productos_eliminados, p.reemplazos_ofrecidos, p.reemplazos_aceptados, p.reemplazos_rechazados,
    p.distancia_km, p.calificacion_cliente, nullif(trim(p.comentario_cliente),''), nullif(trim(p.comentarios_predefinidos),''), p.vehiculo_pedido,
    coalesce(p.cancelado, false), nullif(trim(p.motivo_cancelacion),''), nullif(trim(p.estado),'')
  FROM _p p
  WHERE NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.codigo_pedido = p.codigo);
  GET DIAGNOSTICS _nuevos = ROW_COUNT;

  -- Bolsas informadas en el archivo: reemplazan el consumo fijo del producto bolsa (los triggers ya pusieron el fijo).
  INSERT INTO public.pedido_productos (order_id, producto_id, cantidad)
  SELECT o.id, pr.id, p.bolsas
  FROM _p p JOIN public.orders o ON o.codigo_pedido = p.codigo
  JOIN public.productos pr ON pr.bolsas_json AND pr.activo AND public.dia_pedido(o.creado_at, o.created_at) >= pr.descontar_desde
  WHERE p.bolsas IS NOT NULL
  ON CONFLICT (order_id, producto_id) DO UPDATE SET cantidad = EXCLUDED.cantidad
  WHERE public.pedido_productos.cantidad IS DISTINCT FROM EXCLUDED.cantidad;

  -- El chopper anterior queda en el historial (antes del actual) si todavía no estaba.
  INSERT INTO public.pedido_asignaciones (order_id, chopper_id, desde, hasta, actual, origen)
  SELECT o.id, p.chopper_ant, least(o.primera_asignacion_at, o.asignado_at),
    CASE WHEN o.asignado_at > o.primera_asignacion_at THEN o.asignado_at END, false, 'Archivo'
  FROM _p p JOIN public.orders o ON o.codigo_pedido = p.codigo
  WHERE p.chopper_ant IS NOT NULL AND p.chopper_ant IS DISTINCT FROM o.chopper_id
    AND NOT EXISTS (SELECT 1 FROM public.pedido_asignaciones a WHERE a.order_id = o.id AND a.chopper_id = p.chopper_ant);

  SELECT count(*) INTO _sin_chopper FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.chopper_id IS NULL;
  SELECT coalesce(jsonb_object_agg(via, n), '{}') INTO _vias FROM (SELECT via, count(*) AS n FROM _p WHERE via IS NOT NULL GROUP BY via) v;
  SELECT coalesce(jsonb_agg(o.codigo_pedido ORDER BY o.codigo_pedido), '[]') INTO _faltan
  FROM (SELECT o.codigo_pedido FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.chopper_id IS NULL ORDER BY 1 LIMIT 50) o;

  -- Registro de la carga (Estado de los datos). Una simulación (simular_importacion_pedidos) lo deshace junto con todo lo demás.
  INSERT INTO public.importaciones_pedidos (total, nuevos, actualizados, sin_chopper) VALUES (_total, _nuevos, _actualizados, _sin_chopper);

  RETURN jsonb_build_object('total', _total, 'nuevos', _nuevos, 'actualizados', _actualizados, 'sin_cambios', _total - _nuevos - _actualizados,
    'sin_chopper', _sin_chopper, 'asignados_por', _vias, 'codigos_sin_chopper', _faltan,
    'reasignados', (SELECT count(*) FROM public.orders o JOIN _p p ON p.codigo = o.codigo_pedido WHERE o.reasignaciones > 0 OR o.primera_asignacion_at < o.asignado_at));
END $function$;

-- ============ Etapas del pedido ============
-- orders_tiempos conserva sus columnas (y el orden) y suma es_prueba, programado_para y la puntualidad al final.
-- Muestra también los de prueba: cada vista que calcula los excluye con NOT es_prueba.
DO $$
DECLARE columnas text;
BEGIN
  SELECT string_agg(format('v.%I', attname), ', ' ORDER BY attnum) INTO columnas
  FROM pg_attribute WHERE attrelid = 'public.orders_tiempos'::regclass AND attnum > 0 AND NOT attisdropped;
  EXECUTE format($v$
CREATE OR REPLACE VIEW public.orders_tiempos WITH (security_invoker = true) AS
SELECT %s, v.es_prueba, v.programado_para, v.puntualidad_min, v.estado_puntualidad FROM (
SELECT t.*,
  CASE WHEN t.entrega_cliente > 0 AND t.distancia_km > 0 THEN round(t.distancia_km / (t.entrega_cliente / 60), 1) END AS velocidad_kmh,
  e.esperada AS entrega_esperada,
  CASE WHEN t.entrega_cliente IS NOT NULL THEN round(t.entrega_cliente - e.esperada, 1) END AS entrega_desvio,
  CASE WHEN t.entrega_cliente IS NULL OR e.esperada IS NULL THEN NULL
       WHEN t.entrega_cliente = 0 THEN 'Revisar datos'
       WHEN t.distancia_km / (t.entrega_cliente / 60) > 90 THEN 'Revisar datos'
       WHEN t.entrega_cliente <= e.esperada THEN 'A tiempo'
       WHEN t.entrega_cliente <= e.esperada * m.margen THEN 'Aceptable'
       ELSE 'Retraso' END AS estado_entrega,
  CASE WHEN t.tiempo_picking IS NOT NULL AND t.productos_recogidos > 0
       THEN round(t.tiempo_picking / t.productos_recogidos, 2) END AS min_por_producto,
  -- Máximo de la entrega según su distancia: lo mismo que separa «Aceptable» de «Retraso».
  CASE WHEN t.entrega_cliente > 0 AND t.distancia_km / (t.entrega_cliente / 60) <= 90 THEN round(e.esperada * m.margen, 1) END AS entrega_maxima,
  CASE WHEN p.minutos IS NULL THEN NULL WHEN p.minutos <= aj.a_tiempo_max_min THEN 'A tiempo'
       WHEN p.minutos <= aj.tarde_leve_max_min THEN 'Tarde leve' ELSE 'Tarde' END AS estado_puntualidad,
  p.minutos AS puntualidad_min
FROM (
  SELECT o.*, c.nombre AS chopper_nombre, c.flota, c.vehiculo,
    CASE WHEN o.cancelado OR o.tipo_programacion <> 'asap' THEN NULL ELSE public.stage_minutes(o.creado_at, r.primera) END AS espera_asignacion,
    CASE WHEN o.cancelado OR (r.reasignado AND NOT r.hora_conocida) THEN NULL ELSE public.stage_minutes(o.asignado_at, o.picking_at) END AS llegada_comercio,
    CASE WHEN o.cancelado OR r.reasignado AND r.inicio_sel < o.asignado_at THEN NULL ELSE public.stage_minutes(r.inicio_sel, r.fin_sel) END AS seleccion_productos,
    CASE WHEN o.cancelado OR r.reasignado AND r.fin_sel < o.asignado_at THEN NULL ELSE public.stage_minutes(r.fin_sel, o.en_camino_at) END AS caja_pago,
    CASE WHEN o.cancelado OR r.reasignado AND o.en_camino_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.en_camino_at, o.entregado_at) END AS entrega_cliente,
    CASE WHEN o.cancelado OR o.entregado_at IS NULL THEN NULL
         ELSE (SELECT round(extract(epoch FROM o.entregado_at - i.desde)::numeric / 60, 2)
               FROM (SELECT CASE WHEN o.tipo_programacion = 'asap' THEN o.creado_at ELSE coalesce(r.primera, o.picking_at) END AS desde) i
               WHERE i.desde IS NOT NULL AND o.entregado_at >= i.desde) END AS tiempo_total,
    CASE WHEN o.cantidad_productos_pedidos > 0 THEN round(o.cantidad_productos_surtidos::numeric / o.cantidad_productos_pedidos * 100, 1) END AS fill_rate,
    CASE WHEN o.cancelado OR r.reasignado AND o.picking_at < o.asignado_at THEN NULL ELSE public.stage_minutes(o.picking_at, o.inicio_picking_at) END AS espera_inicio_picking,
    -- El minuto por producto se mide sobre la misma selección.
    CASE WHEN o.cancelado OR r.reasignado AND r.inicio_sel < o.asignado_at THEN NULL ELSE public.stage_minutes(r.inicio_sel, r.fin_sel) END AS tiempo_picking,
    coalesce(o.cantidad_productos_surtidos, o.cantidad_productos_pedidos) AS productos_recogidos,
    r.reasignado,
    CASE WHEN o.cancelado OR NOT r.reasignado OR NOT r.hora_conocida THEN NULL ELSE public.stage_minutes(r.primera, o.asignado_at) END AS tiempo_reasignacion,
    (o.inicio_picking_at IS NULL AND o.picking_at IS NOT NULL) AS seleccion_estimada
  FROM public.orders o
  LEFT JOIN public.choppers c ON c.id = o.chopper_id
  CROSS JOIN LATERAL (
    SELECT least(o.primera_asignacion_at, o.asignado_at) AS primera,
      (o.reasignaciones > 0 OR coalesce(o.primera_asignacion_at < o.asignado_at, false)) AS reasignado,
      -- Se sabe cuándo lo recibió el chopper actual si su asignación es posterior a la primera.
      coalesce(o.asignado_at > o.primera_asignacion_at, false) AS hora_conocida,
      coalesce(o.inicio_picking_at, o.picking_at) AS inicio_sel,
      coalesce(o.ultimo_producto_at, o.checkout_at) AS fin_sel
  ) r
) t
LEFT JOIN public.modelo_entrega m ON m.vehiculo = CASE WHEN t.vehiculo = 'Carro' THEN 'Carro' ELSE 'Moto' END
LEFT JOIN LATERAL (
  SELECT CASE WHEN NOT t.cancelado AND t.distancia_km > 0 AND m.metodo IS NOT NULL
              THEN round(greatest(1, m.base_min + m.min_por_km * t.distancia_km), 1) END AS esperada
) e ON true
-- Programados: minutos entre la hora que pidió el cliente y la entrega (negativo = antes de tiempo).
LEFT JOIN LATERAL (
  SELECT CASE WHEN NOT t.cancelado AND t.tipo_programacion = 'programmed' AND t.programado_para IS NOT NULL AND t.entregado_at IS NOT NULL
              THEN round(extract(epoch FROM t.entregado_at - t.programado_para)::numeric / 60, 1) END AS minutos
) p ON true
LEFT JOIN public.ajustes_puntualidad aj ON true
) v$v$, columnas);
END $$;

-- ============ Etapas sobre el máximo (sin pedidos de prueba) ============
CREATE OR REPLACE VIEW public.tardanzas_pedido WITH (security_invoker = true) AS
SELECT t.id AS pedido_id, t.codigo_pedido, t.comercio, t.chopper_id, t.chopper_nombre, c.codigo AS chopper_codigo,
  CASE WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas')::date END AS dia,
  public.semana_caracas(coalesce(t.creado_at, t.created_at)) AS semana,
  s.etapa, s.orden, s.minutos, s.maximo, round(s.minutos - s.maximo, 1) AS exceso,
  (s.etapa = 'seleccion' AND t.seleccion_estimada) AS estimado,
  coalesce(j.estado, 'pendiente') AS estado,
  j.id AS justificacion_id, j.motivo_id, m.nombre AS motivo, coalesce(j.detalle, '') AS detalle, j.adjunto_path,
  j.actualizado_at, CASE WHEN j.estado <> 'pendiente' THEN p.nombre END AS actualizado_por_nombre
FROM public.orders_tiempos t
LEFT JOIN public.choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL public.etapas_sobre_maximo(public.dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos,
  t.productos_recogidos, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s
LEFT JOIN public.justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
LEFT JOIN public.profiles p ON p.id = j.actualizado_por
WHERE NOT public.pedido_cancelado(t.cancelado, t.estado_origen) AND NOT t.es_prueba;

-- ============ Pedidos para feedback ============
-- Incluye los de prueba (se ven tachados) con es_prueba; para ellos no hay alertas, avisos ni tardanzas.
CREATE OR REPLACE VIEW public.pedidos_feedback WITH (security_invoker = true) AS
SELECT
  t.id, t.codigo_pedido, t.comercio, t.tipo_programacion, x.cancelado, t.motivo_cancelacion, t.estado_origen,
  t.chopper_id, t.chopper_nombre, c.codigo AS chopper_codigo, t.flota,
  coalesce(o.vehiculo_pedido, CASE WHEN t.vehiculo IN ('Moto','Carro') THEN t.vehiculo END) AS vehiculo_pedido, c.tipo AS tipo_chopper,
  t.reasignado, t.reasignaciones,
  t.creado_at, t.asignado_at, t.picking_at AS llegada_comercio_at, t.inicio_picking_at, o.ultimo_producto_at, t.checkout_at, t.en_camino_at, t.entregado_at,
  t.espera_asignacion, t.llegada_comercio, t.espera_inicio_picking AS espera_inicio, t.seleccion_productos AS seleccion, t.caja_pago AS caja,
  t.entrega_cliente AS entrega, t.tiempo_total AS total,
  CASE WHEN o.ultimo_producto_at IS NOT NULL THEN 'ultimo_producto' WHEN t.checkout_at IS NOT NULL THEN 'checkout' END AS fin_seleccion_origen,
  t.cantidad_productos_pedidos AS productos_pedidos, t.cantidad_productos_surtidos AS productos_surtidos, t.productos_eliminados,
  t.reemplazos_ofrecidos, t.reemplazos_aceptados, o.reemplazos_rechazados,
  t.fill_rate, t.productos_recogidos AS productos_seleccion, t.min_por_producto,
  t.distancia_km, t.entrega_esperada AS entrega_esperada_min, t.entrega_desvio AS entrega_desvio_min,
  t.calificacion_cliente, t.comentario_cliente, o.comentarios_predefinidos,
  CASE WHEN x.cancelado OR t.es_prueba THEN '' ELSE array_to_string(array_remove(ARRAY[
    -- Marcas que existen, en orden. En un pedido reasignado, la asignación final puede ser posterior a etapas del chopper anterior.
    CASE WHEN EXISTS (
      SELECT 1 FROM (
        SELECT u.m, lag(u.m) OVER (ORDER BY u.i) AS previa
        FROM unnest(ARRAY[t.creado_at, CASE WHEN NOT t.reasignado THEN t.asignado_at END, t.picking_at, t.inicio_picking_at, t.checkout_at, t.en_camino_at, t.entregado_at]) WITH ORDINALITY AS u(m, i)
        WHERE u.m IS NOT NULL
      ) s WHERE s.m < s.previa) THEN 'marcas fuera de orden' END,
    CASE WHEN o.ultimo_producto_at > t.checkout_at THEN 'último producto después del checkout' END,
    CASE WHEN t.cantidad_productos_surtidos > t.cantidad_productos_pedidos THEN 'surtidos > pedidos' END,
    CASE WHEN t.calificacion_cliente <= 3 THEN 'calificación ' || t.calificacion_cliente END,
    tz.pendientes
  ], NULL), ' | ') END AS revisar,
  CASE WHEN x.cancelado THEN public.dia_pedido(t.creado_at, t.created_at)
       WHEN t.entregado_at IS NOT NULL THEN (t.entregado_at AT TIME ZONE 'America/Caracas')::date END AS dia,
  CASE WHEN x.cancelado OR t.es_prueba THEN '' ELSE array_to_string(array_remove(ARRAY[
    CASE WHEN t.creado_at IS NULL THEN 'falta marca de tiempo creado_at' END,
    CASE WHEN t.asignado_at IS NULL THEN 'falta marca de tiempo asignado_at' END,
    CASE WHEN t.picking_at IS NULL THEN 'falta marca de tiempo llegada_comercio_at' END,
    CASE WHEN t.seleccion_estimada THEN 'selección estimada (sin inicio del picking)' END,
    CASE WHEN t.checkout_at IS NULL AND o.ultimo_producto_at IS NULL THEN 'falta marca de tiempo checkout_at' END,
    CASE WHEN t.en_camino_at IS NULL THEN 'falta marca de tiempo en_camino_at' END,
    CASE WHEN t.entregado_at IS NULL THEN 'falta marca de tiempo entregado_at' END,
    CASE WHEN t.llegada_comercio < 1 THEN 'llegada < 1 min (ya estaba en el comercio)' END,
    CASE WHEN coalesce(t.cantidad_productos_pedidos, 0) = 0 AND coalesce(t.productos_recogidos, 0) = 0 THEN 'sin productos' END,
    CASE WHEN t.calificacion_cliente IS NULL THEN 'sin calificación' END
  ], NULL), ' | ') END AS avisos,
  t.seleccion_estimada,
  CASE WHEN x.cancelado OR t.es_prueba THEN '[]'::jsonb ELSE coalesce(tz.lista, '[]'::jsonb) END AS tardanzas,
  t.es_prueba, t.programado_para, t.puntualidad_min, t.estado_puntualidad
FROM public.orders_tiempos t
JOIN public.orders o ON o.id = t.id
LEFT JOIN public.choppers c ON c.id = t.chopper_id
CROSS JOIN LATERAL (SELECT public.pedido_cancelado(t.cancelado, t.estado_origen) AS cancelado) x
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object('etapa', s.etapa, 'minutos', s.minutos, 'maximo', s.maximo, 'exceso', round(s.minutos - s.maximo, 1),
      'estado', coalesce(j.estado, 'pendiente'), 'motivo', m.nombre, 'estimado', s.etapa = 'seleccion' AND t.seleccion_estimada) ORDER BY s.orden) AS lista,
    string_agg(CASE WHEN coalesce(j.estado, 'pendiente') = 'pendiente' THEN
      CASE s.etapa WHEN 'llegada' THEN 'llegada' WHEN 'seleccion' THEN 'selección' WHEN 'caja' THEN 'caja' ELSE 'entrega' END || ' sobre el máximo' END, ' | ' ORDER BY s.orden) AS pendientes
  FROM public.etapas_sobre_maximo(public.dia_pedido(t.creado_at, t.created_at), t.llegada_comercio, t.seleccion_productos,
    t.productos_recogidos, t.caja_pago, t.entrega_cliente, t.entrega_maxima) s
  LEFT JOIN public.justificaciones j ON j.pedido_id = t.id AND j.etapa = s.etapa
  LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
) tz ON true;

-- ============ Chopper Score ============
CREATE OR REPLACE VIEW public.chopper_score_semanal WITH (security_invoker=true) AS
WITH est AS (
 SELECT vehiculo,
 max(maximo_min) FILTER(WHERE etapa='llegada_comercio') llegada,
 max(maximo_min) FILTER(WHERE etapa='caja_pago') caja,
 max(maximo_min) FILTER(WHERE etapa='entrega_cliente') entrega,
 max(maximo_min) FILTER(WHERE etapa='min_por_producto') por_producto
 FROM public.time_standards GROUP BY vehiculo
), ped AS (
 SELECT public.semana_caracas(COALESCE(t.creado_at,t.created_at)) semana, t.chopper_id, t.cancelado, t.fill_rate, t.calificacion_cliente,
 (NOT t.cancelado AND t.entregado_at IS NOT NULL AND NOT public.estado_no_completado(t.estado_origen)) entregado,
 ((COALESCE(t.llegada_comercio<=e.llegada,true) OR 'llegada'=ANY(j.etapas))
  AND (COALESCE(t.seleccion_productos<=e.por_producto*NULLIF(t.cantidad_productos_pedidos,0),true) OR 'seleccion'=ANY(j.etapas))
  AND (COALESCE(t.caja_pago<=e.caja,true) OR 'caja'=ANY(j.etapas))
  AND (COALESCE(t.entrega_cliente<=e.entrega,true) OR 'entrega'=ANY(j.etapas))) a_tiempo
 FROM public.orders_tiempos t LEFT JOIN est e ON e.vehiculo=t.vehiculo
 CROSS JOIN LATERAL (SELECT coalesce(array_agg(etapa),'{}') etapas FROM public.justificaciones WHERE pedido_id=t.id AND estado='justificado') j
 WHERE t.chopper_id IS NOT NULL AND NOT t.es_prueba
), g AS (
 SELECT semana,chopper_id,count(*)::int asignados,count(*) FILTER(WHERE entregado)::int entregados,
 count(*) FILTER(WHERE entregado AND a_tiempo)::int a_tiempo,
 avg(fill_rate) FILTER(WHERE NOT cancelado) fill, avg(calificacion_cliente) FILTER(WHERE NOT cancelado) cal
 FROM ped GROUP BY 1,2
), c AS (
 SELECT g.*, ch.codigo, ch.nombre, ch.flota,
 ((ch.lun IS NOT DISTINCT FROM 'NC')::int+(ch.mar IS NOT DISTINCT FROM 'NC')::int+(ch.mie IS NOT DISTINCT FROM 'NC')::int+(ch.jue IS NOT DISTINCT FROM 'NC')::int+(ch.vie IS NOT DISTINCT FROM 'NC')::int+(ch.sab IS NOT DISTINCT FROM 'NC')::int+(ch.dom IS NOT DISTINCT FROM 'NC')::int) sin_confirmar,
 max(g.entregados) OVER(PARTITION BY g.semana,ch.flota) max_flota
 FROM g JOIN public.choppers ch ON ch.id=g.chopper_id
), p AS (
 SELECT semana,chopper_id,codigo,nombre,flota,asignados,entregados,a_tiempo,sin_confirmar,
 round(cal,2) calificacion, round(fill,1) fill_rate,
 round(COALESCE(cal,4.5)/5*35,2) servicio,
 round(CASE WHEN entregados>0 THEN a_tiempo::numeric/entregados*25 ELSE 0 END,2) tiempos,
 round(entregados::numeric/NULLIF(asignados,0)*10 + LEAST(COALESCE(fill,100),100)/100*10,2) efectividad,
 round(GREATEST(0,10-3*sin_confirmar) + LEAST(10,COALESCE(entregados::numeric/NULLIF(max_flota,0),0)*10),2) compromiso
 FROM c
)
SELECT *, round(servicio+tiempos+efectividad+compromiso,1) score, public.chopper_score_nivel(round(servicio+tiempos+efectividad+compromiso,1)) nivel FROM p;

-- ============ Resúmenes de etapas ============
CREATE OR REPLACE VIEW public.resumen_etapas_semanal WITH (security_invoker = true) AS
SELECT public.semana_caracas(coalesce(t.creado_at, t.created_at)) AS semana,
  round(avg(t.espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(t.llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(t.seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(t.caja_pago)::numeric, 1) AS caja_pago,
  round(avg(t.entrega_cliente)::numeric, 1) AS entrega_cliente,
  round(avg(t.min_por_producto)::numeric, 2) AS min_por_producto,
  count(*) FILTER (WHERE t.reasignado)::int AS reasignados,
  round(avg(t.tiempo_reasignacion)::numeric, 1) AS tiempo_reasignacion,
  round((avg(t.llegada_comercio) FILTER (WHERE NOT 'llegada' = ANY(j.etapas)))::numeric, 1) AS llegada_comercio_sin_justificadas,
  round((avg(t.seleccion_productos) FILTER (WHERE NOT 'seleccion' = ANY(j.etapas)))::numeric, 1) AS seleccion_productos_sin_justificadas,
  round((avg(t.caja_pago) FILTER (WHERE NOT 'caja' = ANY(j.etapas)))::numeric, 1) AS caja_pago_sin_justificadas,
  round((avg(t.entrega_cliente) FILTER (WHERE NOT 'entrega' = ANY(j.etapas)))::numeric, 1) AS entrega_cliente_sin_justificadas,
  count(*) FILTER (WHERE cardinality(j.etapas) > 0)::int AS pedidos_justificados
FROM public.orders_tiempos t
CROSS JOIN LATERAL (SELECT coalesce(array_agg(etapa), '{}') AS etapas FROM public.justificaciones WHERE pedido_id = t.id AND estado = 'justificado') j
WHERE NOT t.cancelado AND NOT t.es_prueba GROUP BY 1;

CREATE OR REPLACE VIEW public.resumen_etapas_mensual WITH (security_invoker = true) AS
SELECT public.mes_caracas(coalesce(t.creado_at, t.created_at)) AS mes,
  round(avg(t.espera_asignacion)::numeric, 1) AS espera_asignacion,
  round(avg(t.llegada_comercio)::numeric, 1) AS llegada_comercio,
  round(avg(t.seleccion_productos)::numeric, 1) AS seleccion_productos,
  round(avg(t.caja_pago)::numeric, 1) AS caja_pago,
  round(avg(t.entrega_cliente)::numeric, 1) AS entrega_cliente,
  round(avg(t.min_por_producto)::numeric, 2) AS min_por_producto,
  count(*) FILTER (WHERE t.reasignado)::int AS reasignados,
  round(avg(t.tiempo_reasignacion)::numeric, 1) AS tiempo_reasignacion,
  round((avg(t.llegada_comercio) FILTER (WHERE NOT 'llegada' = ANY(j.etapas)))::numeric, 1) AS llegada_comercio_sin_justificadas,
  round((avg(t.seleccion_productos) FILTER (WHERE NOT 'seleccion' = ANY(j.etapas)))::numeric, 1) AS seleccion_productos_sin_justificadas,
  round((avg(t.caja_pago) FILTER (WHERE NOT 'caja' = ANY(j.etapas)))::numeric, 1) AS caja_pago_sin_justificadas,
  round((avg(t.entrega_cliente) FILTER (WHERE NOT 'entrega' = ANY(j.etapas)))::numeric, 1) AS entrega_cliente_sin_justificadas,
  count(*) FILTER (WHERE cardinality(j.etapas) > 0)::int AS pedidos_justificados
FROM public.orders_tiempos t
CROSS JOIN LATERAL (SELECT coalesce(array_agg(etapa), '{}') AS etapas FROM public.justificaciones WHERE pedido_id = t.id AND estado = 'justificado') j
WHERE NOT t.cancelado AND NOT t.es_prueba GROUP BY 1;

-- ============ Reunión: comparación por chopper ============
-- Sin pedidos de prueba; suma la puntualidad de sus programados al final.
CREATE OR REPLACE VIEW public.reunion_choppers_semanal WITH (security_invoker=true) AS
WITH base AS (
 SELECT t.*, public.semana_caracas(COALESCE(t.creado_at,t.created_at)) semana,
 public.pedido_cancelado(t.cancelado,t.estado_origen) es_cancelado,
 (NOT t.cancelado AND t.entregado_at IS NOT NULL AND NOT public.estado_no_completado(t.estado_origen)) es_entregado,
 extract(epoch FROM (t.entregado_at - CASE WHEN t.tipo_programacion='asap' THEN t.creado_at ELSE COALESCE(t.asignado_at,t.picking_at) END))/60 duracion
 FROM public.orders_tiempos t WHERE NOT t.es_prueba
), soltados AS (
 -- Una reasignación cuenta para el chopper que tenía el pedido y lo perdió, no para quien lo recibió.
 SELECT public.semana_caracas(COALESCE(o.creado_at,o.created_at)) semana, a.chopper_id, count(DISTINCT a.order_id)::int reasignados
 FROM public.pedido_asignaciones a JOIN public.pedidos_reales o ON o.id=a.order_id
 WHERE NOT a.actual AND a.chopper_id IS DISTINCT FROM o.chopper_id
 GROUP BY 1,2
), grupos AS (
 SELECT semana,chopper_id, count(*)::int pedidos,
 count(*) FILTER(WHERE es_entregado)::int entregados,
 count(*) FILTER(WHERE es_cancelado)::int cancelados,
 count(*) FILTER(WHERE NOT es_entregado AND NOT es_cancelado)::int otros,
 count(*) FILTER(WHERE tipo_programacion='asap')::int asap,
 count(*) FILTER(WHERE tipo_programacion='programmed')::int programados,
 count(*) FILTER(WHERE reasignado)::int reasignados,
 round(avg(duracion) FILTER(WHERE es_entregado AND tipo_programacion='asap' AND duracion BETWEEN 0 AND 1440),1) asap_min,
 round(avg(duracion) FILTER(WHERE es_entregado AND tipo_programacion='programmed' AND duracion BETWEEN 0 AND 1440),1) programados_min,
 round(avg(llegada_comercio) FILTER(WHERE NOT cancelado),1) llegada_comercio,
 round(avg(seleccion_productos) FILTER(WHERE NOT cancelado),1) seleccion_productos,
 round(avg(caja_pago) FILTER(WHERE NOT cancelado),1) caja_pago,
 round(avg(entrega_cliente) FILTER(WHERE NOT cancelado),1) entrega_cliente,
 round(avg(fill_rate) FILTER(WHERE NOT cancelado),1) fill_rate,
 round(avg(calificacion_cliente) FILTER(WHERE NOT cancelado),1) calificacion,
 count(*) FILTER(WHERE estado_puntualidad IS NOT NULL)::int programados_con_hora,
 count(*) FILTER(WHERE estado_puntualidad='A tiempo')::int programados_a_tiempo
 FROM base GROUP BY semana,chopper_id
), semanas AS (SELECT DISTINCT semana FROM grupos), filas AS (
 SELECT s.semana,c.id chopper_id,c.codigo,c.nombre,c.flota,c.vehiculo,
 COALESCE(g.pedidos,0) pedidos,COALESCE(g.entregados,0) entregados,COALESCE(g.cancelados,0) cancelados,COALESCE(g.otros,0) otros,
 COALESCE(g.asap,0) asap,COALESCE(g.programados,0) programados,COALESCE(r.reasignados,0) reasignados,
 g.asap_min,g.programados_min,g.llegada_comercio,g.seleccion_productos,g.caja_pago,g.entrega_cliente,g.fill_rate,g.calificacion,
 COALESCE(g.programados_con_hora,0) programados_con_hora,COALESCE(g.programados_a_tiempo,0) programados_a_tiempo
 FROM semanas s CROSS JOIN public.choppers c LEFT JOIN grupos g ON g.semana=s.semana AND g.chopper_id=c.id
 LEFT JOIN soltados r ON r.semana=s.semana AND r.chopper_id=c.id
 WHERE c.estado='Activo' OR g.pedidos>0 OR r.reasignados>0
 UNION ALL
 SELECT semana,NULL::uuid,'—','Sin chopper asociado',NULL::text,NULL::text,pedidos,entregados,cancelados,otros,asap,programados,0,asap_min,programados_min,llegada_comercio,seleccion_productos,caja_pago,entrega_cliente,fill_rate,calificacion,programados_con_hora,programados_a_tiempo FROM grupos WHERE chopper_id IS NULL
)
-- Columnas en el mismo orden de siempre; la puntualidad va al final.
SELECT semana,chopper_id,codigo,nombre,flota,vehiculo,pedidos,entregados,cancelados,otros,asap,programados,reasignados,
 asap_min,programados_min,llegada_comercio,seleccion_productos,caja_pago,entrega_cliente,fill_rate,calificacion,
 round(100.0*pedidos/NULLIF(sum(pedidos) OVER(PARTITION BY semana),0),1) participacion,
 programados_con_hora, programados_a_tiempo, round(100.0*programados_a_tiempo/NULLIF(programados_con_hora,0),1) puntualidad_pct
FROM filas;

-- ============ Reunión semanal ============
-- puntualidad: programados con hora pedida de la semana, por estado, y % a tiempo.
CREATE OR REPLACE FUNCTION public.reunion_semanal(_semana date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF extract(isodow FROM _semana)<>1 THEN RAISE EXCEPTION 'La semana debe comenzar un lunes'; END IF;
 RETURN jsonb_build_object('semana',_semana,'fin',_semana+6,
 'general',COALESCE((SELECT to_jsonb(r) FROM public.resumen_cancelaciones_semanal r WHERE semana=_semana AND tipo_programacion='total'),'{}'::jsonb),
 'entregas',COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM public.resumen_entregas_semanal r WHERE semana=_semana),'[]'::jsonb),
 'etapas',COALESCE((SELECT to_jsonb(r) FROM public.resumen_etapas_semanal r WHERE semana=_semana),'{}'::jsonb),
 'choppers',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'chopper_id' ORDER BY pedidos DESC,nombre) FROM public.reunion_choppers_semanal r WHERE semana=_semana),'[]'::jsonb),
 'score',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'chopper_id'-'semana' ORDER BY score DESC,nombre) FROM public.chopper_score_semanal r WHERE semana=_semana),'[]'::jsonb),
 'dias',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY dia) FROM (
 SELECT (COALESCE(creado_at,created_at) AT TIME ZONE 'America/Caracas')::date dia,count(*)::int pedidos,
 count(*) FILTER(WHERE NOT cancelado AND entregado_at IS NOT NULL AND NOT public.estado_no_completado(estado_origen))::int entregados,
 count(*) FILTER(WHERE public.pedido_cancelado(cancelado,estado_origen))::int cancelados
 FROM public.pedidos_reales WHERE public.semana_caracas(COALESCE(creado_at,created_at))=_semana GROUP BY 1) r),'[]'::jsonb),
 'comentarios',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.fecha DESC) FROM (
 SELECT COALESCE(o.creado_at,o.created_at) fecha,o.codigo_pedido,COALESCE(c.nombre,'Sin chopper asociado') nombre,COALESCE(c.codigo,'—') codigo,
 o.calificacion_cliente calificacion,NULLIF(btrim(o.comentario_cliente),'') comentario,NULLIF(btrim(o.comentarios_predefinidos),'') predefinidos
 FROM public.pedidos_reales o LEFT JOIN public.choppers c ON c.id=o.chopper_id
 WHERE public.semana_caracas(COALESCE(o.creado_at,o.created_at))=_semana
 AND (o.calificacion_cliente IS NOT NULL OR NULLIF(btrim(o.comentario_cliente),'') IS NOT NULL OR NULLIF(btrim(o.comentarios_predefinidos),'') IS NOT NULL)) r),'[]'::jsonb),
 'tardanzas',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.estado='pendiente' DESC, r.exceso DESC) FROM (
 SELECT codigo_pedido,COALESCE(chopper_nombre,'Sin chopper asociado') nombre,COALESCE(chopper_codigo,'—') codigo,
 etapa,minutos,maximo,exceso,estimado,estado,motivo
 FROM public.tardanzas_pedido WHERE semana=_semana) r),'[]'::jsonb),
 'puntualidad',(SELECT jsonb_build_object('con_hora',count(*)::int,
   'a_tiempo',count(*) FILTER(WHERE estado_puntualidad='A tiempo')::int,
   'tarde_leve',count(*) FILTER(WHERE estado_puntualidad='Tarde leve')::int,
   'tarde',count(*) FILTER(WHERE estado_puntualidad='Tarde')::int,
   'porcentaje_a_tiempo',round(100.0*count(*) FILTER(WHERE estado_puntualidad='A tiempo')/NULLIF(count(*),0),1))
 FROM public.orders_tiempos WHERE NOT es_prueba AND estado_puntualidad IS NOT NULL AND public.semana_caracas(COALESCE(creado_at,created_at))=_semana));
END $$;

-- ============ Importación ============
-- Corre la importación completa (mismas reglas, mismos conteos) y la deshace: nada queda guardado.
CREATE OR REPLACE FUNCTION public.simular_importacion_pedidos(_pedidos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  BEGIN
    r := public.importar_pedidos_json(_pedidos);
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = r::text;
  EXCEPTION WHEN SQLSTATE 'P0099' THEN
    RETURN SQLERRM::jsonb;
  END;
END $$;
REVOKE EXECUTE ON FUNCTION public.simular_importacion_pedidos(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simular_importacion_pedidos(jsonb) TO authenticated;

-- ============ Estado de los datos ============
-- Pedidos con algún problema de datos (o de prueba), con un indicador por motivo.
CREATE VIEW public.pedidos_calidad_datos WITH (security_invoker = true) AS
SELECT o.id, o.codigo_pedido, o.comercio, o.chopper_id, c.nombre AS chopper_nombre, c.codigo AS chopper_codigo,
  coalesce(o.creado_at, o.created_at) AS fecha, o.entregado_at, o.estado_origen, o.id_chopper_sistema, o.cedula_chopper,
  (o.chopper_id IS NULL AND NOT o.es_prueba) AS sin_chopper,
  (NOT o.es_prueba AND NOT x.cancelado AND o.entregado_at IS NULL AND coalesce(o.creado_at, o.created_at) < now() - interval '24 hours') AS pendiente_24h,
  (NOT o.es_prueba AND NOT x.cancelado AND o.entregado_at IS NOT NULL
    AND (o.asignado_at IS NULL OR o.picking_at IS NULL OR (o.checkout_at IS NULL AND o.ultimo_producto_at IS NULL) OR o.en_camino_at IS NULL)) AS tiempos_incompletos,
  o.es_prueba
FROM public.orders o
LEFT JOIN public.choppers c ON c.id = o.chopper_id
CROSS JOIN LATERAL (SELECT public.pedido_cancelado(o.cancelado, o.estado_origen) AS cancelado) x
WHERE o.es_prueba OR o.chopper_id IS NULL OR o.entregado_at IS NULL
  OR o.asignado_at IS NULL OR o.picking_at IS NULL OR (o.checkout_at IS NULL AND o.ultimo_producto_at IS NULL) OR o.en_camino_at IS NULL;
GRANT SELECT ON public.pedidos_calidad_datos TO authenticated;

CREATE VIEW public.ultima_importacion_pedidos WITH (security_invoker = true) AS
SELECT i.*, p.nombre AS usuario_nombre, p.email AS usuario_email
FROM public.importaciones_pedidos i LEFT JOIN public.profiles p ON p.id = i.usuario
ORDER BY i.created_at DESC LIMIT 1;
GRANT SELECT ON public.ultima_importacion_pedidos TO authenticated;
