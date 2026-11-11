-- Al encender «¿Tiene camisa?» en el formulario del chopper se entrega una camisa de la sede: en una sola transacción
-- se registra la Entrega en uniforme_movimientos (descuenta el stock de esa talla; el trigger rechaza si no hay),
-- se carga la deuda «Camisa» si el monto es mayor que cero y se marca choppers.tiene_camisa.
-- SECURITY INVOKER: rigen las mismas políticas RLS que al hacerlo a mano en Uniformes y en Deudas.
CREATE OR REPLACE FUNCTION public.entregar_camisa_chopper(
  _chopper_id uuid,
  _talla text,
  _monto numeric,
  _numero_cuotas integer DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  _codigo text;
  _nota text := 'Camisa talla ' || coalesce(_talla, '') || ' entregada desde el formulario del chopper';
BEGIN
  IF _talla IS NULL OR NOT EXISTS (SELECT 1 FROM public.uniformes_stock WHERE prenda = 'Camisa' AND talla = _talla) THEN
    RAISE EXCEPTION 'Elige la talla de la camisa';
  END IF;
  IF _monto IS NULL OR _monto < 0 THEN RAISE EXCEPTION 'El monto de la deuda no puede ser negativo'; END IF;
  IF _numero_cuotas IS NOT NULL AND _numero_cuotas < 1 THEN RAISE EXCEPTION 'El número de cuotas debe ser mayor que cero'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.choppers WHERE id = _chopper_id) THEN RAISE EXCEPTION 'Chopper no encontrado'; END IF;

  INSERT INTO public.uniforme_movimientos (prenda, talla, tipo, cantidad, chopper_id, nota, registrado_por)
  VALUES ('Camisa', _talla, 'Entrega', -1, _chopper_id, _nota, auth.uid());

  IF _monto > 0 THEN
    INSERT INTO public.debts (codigo, chopper_id, concepto, fecha_inicio, monto_total, numero_cuotas, notas)
    VALUES ('PENDIENTE', _chopper_id, 'Camisa', CURRENT_DATE, _monto, _numero_cuotas, _nota)
    RETURNING codigo INTO _codigo;
  END IF;

  UPDATE public.choppers SET tiene_camisa = true WHERE id = _chopper_id;
  RETURN _codigo;
END $$;
REVOKE EXECUTE ON FUNCTION public.entregar_camisa_chopper(uuid, text, numeric, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entregar_camisa_chopper(uuid, text, numeric, integer) TO authenticated;
