-- Ejecutar en una base de prueba con un chopper y sesión admin.
BEGIN;
DO $$
DECLARE d uuid; r debts_resumen; p uuid;
BEGIN
  INSERT INTO debts(codigo,chopper_id,concepto,monto_total,numero_cuotas,fecha_primera_cuota,frecuencia_cuotas)
    VALUES ('TEST-ABONOS',(SELECT id FROM choppers LIMIT 1),'Otro',100,3,current_date-30,'semanal') RETURNING id INTO d;
  INSERT INTO payments(debt_id,monto,metodo) VALUES(d,10,'Efectivo') RETURNING id INTO p;
  SELECT * INTO STRICT r FROM debts_resumen WHERE id=d;
  ASSERT r.cuotas_pagadas=0 AND r.falta_cuota=23.33 AND r.monto_vencido=90 AND r.proxima_cuota_monto=23.33;
  INSERT INTO payments(debt_id,monto,metodo) VALUES(d,23.33,'Efectivo'),(d,66.66,'Efectivo');
  SELECT * INTO STRICT r FROM debts_resumen WHERE id=d;
  ASSERT r.cuotas_pagadas=2 AND r.saldo=0.01 AND r.falta_cuota=0.01;
  INSERT INTO payments(debt_id,monto,metodo) VALUES(d,0.01,'Efectivo');
  ASSERT (SELECT estado_deuda='Pagado' AND cuotas_pagadas=3 FROM debts_resumen WHERE id=d);
  UPDATE payments SET anulado=true,motivo_anulacion='Prueba' WHERE id=p;
  ASSERT (SELECT pendiente=10 FROM debt_cuotas_estado WHERE debt_id=d AND numero=3);
  PERFORM reiniciar_abonos(d,'Prueba',3,90);
  ASSERT (SELECT saldo=100 AND cuotas_pagadas=0 FROM debts_resumen WHERE id=d);
  ASSERT (SELECT count(*)=4 FROM movimientos_abonos WHERE debt_id=d AND anulado);
  UPDATE debts SET cuotas_previas=1,fecha_primera_cuota=null WHERE id=d;
  ASSERT (SELECT saldo=66.67 AND cuotas_pagadas=1 FROM debts_resumen WHERE id=d);
  PERFORM reiniciar_abonos(d,'Previas',0,33.33);
  ASSERT (SELECT saldo=100 FROM debts_resumen WHERE id=d);
  INSERT INTO payments(debt_id,monto,metodo) VALUES(d,70,'Efectivo');
  ASSERT (SELECT completas=2 AND anteriores=0 AND saldo_posterior=30 FROM movimientos_abonos WHERE debt_id=d AND NOT anulado);
  ASSERT (SELECT falta_cuota=30 AND abono_actual=3.34 FROM debts_resumen WHERE id=d);
  BEGIN
    INSERT INTO payments(debt_id,monto,metodo) VALUES(d,30.01,'Efectivo');
    RAISE EXCEPTION 'Se aceptó un importe mayor al saldo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El abono supera%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM reiniciar_abonos(d,'Datos desactualizados',0,0);
    RAISE EXCEPTION 'Se aceptó un reinicio desactualizado';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'La deuda cambió%' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;
