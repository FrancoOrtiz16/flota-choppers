-- Comercios y capacidad frente a demanda.
--   · comercios: una ficha por comercio que aparece en los pedidos (la crea la base), con dirección, horario, zona,
--     contacto y notas operativas. Se une a los pedidos por el nombre (orders.comercio).
--   · ajustes_operacion: umbral de fill rate para la alerta del Resumen y capacidad de pedidos por chopper y hora.
--   · metricas_comercios: tiempos, fill rate, faltantes y tardanzas por comercio en un rango.
--   · demanda_por_hora: pedidos creados promedio por zona, día y hora en las 4 semanas anteriores a una semana.
--   · pedidos_por_zona_semanal: pedidos por zona y semana.
-- Nada de esto incluye pedidos de prueba (pedidos_reales / NOT es_prueba).

-- ============ Comercios ============
CREATE TABLE public.comercios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL UNIQUE CHECK (length(trim(nombre)) > 0),
  direccion text NOT NULL DEFAULT '' CHECK (length(direccion) <= 300),
  horario text NOT NULL DEFAULT '' CHECK (length(horario) <= 200),
  zona text CHECK (zona IN ('Caracas', 'Guarenas-Guatire')),
  contacto text NOT NULL DEFAULT '' CHECK (length(contacto) <= 300),
  notas text NOT NULL DEFAULT '' CHECK (length(notas) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.comercios IS 'Ficha de cada comercio de los pedidos (orders.comercio = nombre). Las notas operativas se ven en el diálogo del pedido.';
GRANT SELECT, UPDATE ON public.comercios TO authenticated;
GRANT ALL ON public.comercios TO service_role;
ALTER TABLE public.comercios ENABLE ROW LEVEL SECURITY;
CREATE POLICY comercios_read ON public.comercios FOR SELECT TO authenticated USING ((SELECT public.es_staff()));
CREATE POLICY comercios_edit ON public.comercios FOR UPDATE TO authenticated USING ((SELECT public.es_staff())) WITH CHECK ((SELECT public.es_staff()));
CREATE TRIGGER comercios_updated BEFORE UPDATE ON public.comercios FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER comercios_audit AFTER UPDATE ON public.comercios FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('comercios');

-- Cada comercio nuevo de los pedidos (a mano o por importación) recibe su ficha vacía.
CREATE OR REPLACE FUNCTION public.registrar_comercios() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.comercios (nombre)
  SELECT DISTINCT trim(comercio) FROM nuevos WHERE trim(comercio) NOT IN ('', 'Sin comercio')
  ON CONFLICT (nombre) DO NOTHING;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_comercios() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_comercios_insert AFTER INSERT ON public.orders REFERENCING NEW TABLE AS nuevos FOR EACH STATEMENT EXECUTE FUNCTION public.registrar_comercios();
CREATE TRIGGER orders_comercios_update AFTER UPDATE ON public.orders REFERENCING NEW TABLE AS nuevos FOR EACH STATEMENT EXECUTE FUNCTION public.registrar_comercios();
INSERT INTO public.comercios (nombre)
SELECT DISTINCT trim(comercio) FROM public.orders WHERE trim(comercio) NOT IN ('', 'Sin comercio')
ON CONFLICT (nombre) DO NOTHING;

-- ============ Ajustes ============
CREATE TABLE public.ajustes_operacion (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  fill_rate_minimo numeric NOT NULL DEFAULT 90 CHECK (fill_rate_minimo BETWEEN 0 AND 100),
  capacidad_pedidos_hora numeric NOT NULL DEFAULT 1 CHECK (capacidad_pedidos_hora > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.ajustes_operacion IS 'fill_rate_minimo: bajo este % semanal un comercio sale en las alertas del Resumen. capacidad_pedidos_hora: pedidos que atiende un chopper por hora (sugerencia de turnos).';
INSERT INTO public.ajustes_operacion DEFAULT VALUES;
GRANT SELECT, UPDATE ON public.ajustes_operacion TO authenticated;
GRANT ALL ON public.ajustes_operacion TO service_role;
ALTER TABLE public.ajustes_operacion ENABLE ROW LEVEL SECURITY;
CREATE POLICY ajustes_operacion_read ON public.ajustes_operacion FOR SELECT TO authenticated USING ((SELECT public.is_active_staff()));
CREATE POLICY ajustes_operacion_edit ON public.ajustes_operacion FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER ajustes_operacion_updated BEFORE UPDATE ON public.ajustes_operacion FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER ajustes_operacion_audit AFTER UPDATE ON public.ajustes_operacion FOR EACH ROW EXECUTE FUNCTION public.audit_trigger('ajustes_operacion');

-- ============ Métricas por comercio ============
-- Pedidos creados entre _desde y _hasta (días de Caracas). Tiempos y fill rate: promedio de los no cancelados, como en Feedback.
-- Tardanzas: etapas sobre el máximo vigente; justificadas_cola / justificadas_stock: las justificadas con esos motivos.
CREATE OR REPLACE FUNCTION public.metricas_comercios(_desde date, _hasta date)
RETURNS TABLE (comercio_id uuid, comercio text, zona text, pedidos integer, entregados integer, cancelados integer,
  llegada numeric, seleccion numeric, min_por_producto numeric, caja numeric, fill_rate numeric, con_fill_rate integer,
  productos_pedidos integer, productos_surtidos integer, productos_eliminados integer,
  reemplazos_ofrecidos integer, reemplazos_aceptados integer, reemplazos_rechazados integer,
  tardanzas integer, justificadas_cola integer, justificadas_stock integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH p AS (
    SELECT t.*, o.reemplazos_rechazados AS rechazados, public.pedido_cancelado(t.cancelado, t.estado_origen) AS es_cancelado
    FROM public.orders_tiempos t JOIN public.orders o ON o.id = t.id
    WHERE NOT t.es_prueba AND trim(t.comercio) NOT IN ('', 'Sin comercio')
      AND public.dia_pedido(t.creado_at, t.created_at) BETWEEN _desde AND _hasta
  ), tz AS (
    SELECT p.id, count(*)::int AS tardanzas,
      count(*) FILTER (WHERE j.estado = 'justificado' AND m.nombre ILIKE '%cola%')::int AS cola,
      count(*) FILTER (WHERE j.estado = 'justificado' AND m.nombre ILIKE '%stock%')::int AS stock
    FROM p
    CROSS JOIN LATERAL public.etapas_sobre_maximo(public.dia_pedido(p.creado_at, p.created_at), p.llegada_comercio, p.seleccion_productos,
      p.productos_recogidos, p.caja_pago, p.entrega_cliente, p.entrega_maxima) s
    LEFT JOIN public.justificaciones j ON j.pedido_id = p.id AND j.etapa = s.etapa
    LEFT JOIN public.motivos_demora m ON m.id = j.motivo_id
    WHERE NOT p.es_cancelado
    GROUP BY p.id
  )
  SELECT c.id, trim(p.comercio), c.zona, count(*)::int,
    count(*) FILTER (WHERE NOT p.es_cancelado AND p.entregado_at IS NOT NULL)::int,
    count(*) FILTER (WHERE p.es_cancelado)::int,
    round(avg(p.llegada_comercio) FILTER (WHERE NOT p.cancelado), 1),
    round(avg(p.seleccion_productos) FILTER (WHERE NOT p.cancelado), 1),
    round(avg(p.min_por_producto) FILTER (WHERE NOT p.cancelado), 2),
    round(avg(p.caja_pago) FILTER (WHERE NOT p.cancelado), 1),
    round(avg(p.fill_rate) FILTER (WHERE NOT p.cancelado), 1),
    count(p.fill_rate) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.cantidad_productos_pedidos) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.cantidad_productos_surtidos) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.productos_eliminados) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.reemplazos_ofrecidos) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.reemplazos_aceptados) FILTER (WHERE NOT p.cancelado)::int,
    sum(p.rechazados) FILTER (WHERE NOT p.cancelado)::int,
    coalesce(sum(tz.tardanzas), 0)::int, coalesce(sum(tz.cola), 0)::int, coalesce(sum(tz.stock), 0)::int
  FROM p
  LEFT JOIN tz ON tz.id = p.id
  LEFT JOIN public.comercios c ON c.nombre = trim(p.comercio)
  GROUP BY c.id, trim(p.comercio), c.zona
$$;
GRANT EXECUTE ON FUNCTION public.metricas_comercios(date, date) TO authenticated;

-- ============ Demanda por hora ============
-- Zona del pedido: la de la ficha del comercio; si no la tiene, la de la flota del chopper.
CREATE OR REPLACE FUNCTION public.zona_pedido(_comercio_zona text, _flota text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(_comercio_zona, CASE WHEN _flota IN ('CC','MC') THEN 'Caracas' WHEN _flota IN ('CG','MG') THEN 'Guarenas-Guatire' END, 'Sin zona')
$$;

-- Pedidos creados (también los cancelados: son demanda) por zona, día de la semana (1 = lunes) y hora,
-- promediados en las 4 semanas completas anteriores a _semana (un lunes).
CREATE OR REPLACE FUNCTION public.demanda_por_hora(_semana date)
RETURNS TABLE (zona text, dia integer, hora integer, promedio numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT public.zona_pedido(c.zona, ch.flota), extract(isodow FROM l.t)::int, extract(hour FROM l.t)::int, round(count(*) / 4.0, 2)
  FROM public.pedidos_reales o
  CROSS JOIN LATERAL (SELECT coalesce(o.creado_at, o.created_at) AT TIME ZONE 'America/Caracas' AS t) l
  LEFT JOIN public.comercios c ON c.nombre = trim(o.comercio)
  LEFT JOIN public.choppers ch ON ch.id = o.chopper_id
  WHERE l.t >= (_semana - 28)::timestamp AND l.t < _semana::timestamp
  GROUP BY 1, 2, 3
$$;
GRANT EXECUTE ON FUNCTION public.demanda_por_hora(date) TO authenticated;

-- Pedidos por zona y semana (lunes de la creación), para compararlos con las horas de turno.
CREATE VIEW public.pedidos_por_zona_semanal WITH (security_invoker = true) AS
SELECT public.semana_caracas(coalesce(o.creado_at, o.created_at)) AS semana, public.zona_pedido(c.zona, ch.flota) AS zona,
  count(*)::int AS pedidos,
  count(*) FILTER (WHERE NOT o.cancelado AND o.entregado_at IS NOT NULL AND NOT public.estado_no_completado(o.estado_origen))::int AS entregados
FROM public.pedidos_reales o
LEFT JOIN public.comercios c ON c.nombre = trim(o.comercio)
LEFT JOIN public.choppers ch ON ch.id = o.chopper_id
GROUP BY 1, 2;
GRANT SELECT ON public.pedidos_por_zona_semanal TO authenticated;
