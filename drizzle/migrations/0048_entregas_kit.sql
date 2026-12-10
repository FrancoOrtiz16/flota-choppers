CREATE TABLE IF NOT EXISTS public.entregas_kit (
  id uuid PRIMARY KEY,
  chopper_id uuid NOT NULL REFERENCES public.choppers(id),
  talla_camisa text NOT NULL CHECK (talla_camisa IN ('XS','S','M','L','XL','XXL','Única')),
  talla_chaqueta text CHECK (talla_chaqueta IN ('XS','S','M','L','XL','XXL','Única')),
  deuda_id uuid UNIQUE REFERENCES public.debts(id),
  nota text NOT NULL DEFAULT '',
  fecha timestamptz NOT NULL DEFAULT now(),
  registrado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS entregas_kit_fecha_idx ON public.entregas_kit (fecha DESC);
CREATE INDEX IF NOT EXISTS entregas_kit_chopper_idx ON public.entregas_kit (chopper_id);
ALTER TABLE public.entregas_kit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.entregas_kit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.entregas_kit TO authenticated;
DROP POLICY IF EXISTS entregas_kit_read ON public.entregas_kit;
CREATE POLICY entregas_kit_read ON public.entregas_kit FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.uniforme_movimientos ADD COLUMN IF NOT EXISTS kit_id uuid REFERENCES public.entregas_kit(id);
CREATE UNIQUE INDEX IF NOT EXISTS uniforme_movimientos_kit_prenda_idx
  ON public.uniforme_movimientos (kit_id, prenda) WHERE kit_id IS NOT NULL;
ALTER POLICY unif_mov_create ON public.uniforme_movimientos WITH CHECK (
  public.has_role(auth.uid(), 'admin') AND registrado_por = auth.uid() AND NOT anulado AND kit_id IS NULL
);
ALTER POLICY unif_mov_void ON public.uniforme_movimientos
  USING (public.has_role(auth.uid(), 'admin') AND kit_id IS NULL)
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND kit_id IS NULL);

ALTER TABLE public.debts DROP CONSTRAINT debts_concepto_check;
ALTER TABLE public.debts ADD CONSTRAINT debts_concepto_check CHECK (
  concepto IN ('Bolso','Camisa','Chaqueta','Kit de equipamiento','Adelanto','Daño a mercancía','Merma de stock','Otro')
);
ALTER POLICY debts_create ON public.debts WITH CHECK (
  (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'soporte'))
  AND concepto <> 'Kit de equipamiento'
);

CREATE OR REPLACE FUNCTION public.entregar_kit_chopper(
  _id uuid,
  _chopper_id uuid,
  _talla_camisa text,
  _talla_chaqueta text DEFAULT NULL,
  _monto numeric DEFAULT 0,
  _numero_cuotas integer DEFAULT NULL,
  _nota text DEFAULT ''
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _vehiculo text;
  _estado text;
  _deuda_id uuid;
  _detalle text;
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(), 'admin'), false) THEN
    RAISE EXCEPTION 'Solo administración puede entregar kits';
  END IF;

  IF _id IS NULL THEN RAISE EXCEPTION 'Falta el identificador de la entrega'; END IF;

  -- Un reintento de la misma entrega devuelve el registro confirmado.
  PERFORM pg_advisory_xact_lock(hashtextextended('entrega-kit:' || _id::text, 0));
  IF EXISTS (SELECT 1 FROM public.entregas_kit WHERE id = _id) THEN
    IF EXISTS (
      SELECT 1 FROM public.entregas_kit k
      LEFT JOIN public.debts d ON d.id = k.deuda_id
      WHERE k.id = _id AND k.chopper_id = _chopper_id
        AND k.talla_camisa = _talla_camisa AND k.talla_chaqueta IS NOT DISTINCT FROM _talla_chaqueta
        AND k.nota = trim(coalesce(_nota, ''))
        AND coalesce(d.monto_total, 0) = _monto AND d.numero_cuotas IS NOT DISTINCT FROM _numero_cuotas
    ) THEN
      RETURN _id;
    END IF;
    RAISE EXCEPTION 'Ya se registró una entrega con esta solicitud. Consulta el historial de kits';
  END IF;

  SELECT vehiculo, estado INTO _vehiculo, _estado
  FROM public.choppers WHERE id = _chopper_id FOR UPDATE;
  IF NOT FOUND OR _vehiculo NOT IN ('Moto', 'Ambos') OR _estado = 'Retirado' THEN
    RAISE EXCEPTION 'Selecciona un chopper no retirado que use moto';
  END IF;
  IF _talla_camisa IS NULL OR _talla_camisa NOT IN ('XS','S','M','L','XL','XXL','Única')
    OR (_talla_chaqueta IS NOT NULL AND _talla_chaqueta NOT IN ('XS','S','M','L','XL','XXL','Única')) THEN
    RAISE EXCEPTION 'Selecciona tallas válidas para las prendas del kit';
  END IF;
  IF _monto IS NULL OR _monto < 0 OR _monto > 9999999999.99 OR _monto <> round(_monto, 2) THEN
    RAISE EXCEPTION 'Ingresa un monto válido con hasta dos decimales';
  END IF;
  IF _numero_cuotas IS NOT NULL AND (_numero_cuotas < 1 OR _monto = 0) THEN
    RAISE EXCEPTION 'Ingresa cuotas válidas para una entrega con cobro';
  END IF;

  _detalle := 'Bolso y camisa talla ' || _talla_camisa
    || coalesce(' y chaqueta talla ' || _talla_chaqueta, '');

  INSERT INTO public.entregas_kit (id, chopper_id, talla_camisa, talla_chaqueta, nota)
  VALUES (_id, _chopper_id, _talla_camisa, _talla_chaqueta, trim(coalesce(_nota, '')));

  -- Los disparadores existentes descuentan y validan el stock por talla.
  INSERT INTO public.uniforme_movimientos (prenda, talla, tipo, cantidad, chopper_id, nota, kit_id)
  SELECT prenda, talla, 'Entrega', -1, _chopper_id, 'Kit de equipamiento', _id
  FROM (VALUES ('Bolso', 'Única'), ('Camisa', _talla_camisa), ('Chaqueta', _talla_chaqueta)) AS prendas(prenda, talla)
  WHERE talla IS NOT NULL
  ORDER BY prenda;

  IF _monto > 0 THEN
    INSERT INTO public.debts (codigo, chopper_id, concepto, estado_bolso, fecha_inicio, monto_total, numero_cuotas, notas)
    VALUES ('PENDIENTE', _chopper_id, 'Kit de equipamiento', 'Tiene bolso nuevo', (now() AT TIME ZONE 'America/Caracas')::date, _monto, _numero_cuotas, concat_ws(' · ', _detalle, nullif(trim(_nota), '')))
    RETURNING id INTO _deuda_id;
    UPDATE public.entregas_kit SET deuda_id = _deuda_id WHERE id = _id;
  END IF;

  UPDATE public.choppers SET tiene_camisa = true WHERE id = _chopper_id AND NOT tiene_camisa;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.entregar_kit_chopper(uuid, uuid, text, text, numeric, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_kit_chopper(uuid, uuid, text, text, numeric, integer, text) TO authenticated;
