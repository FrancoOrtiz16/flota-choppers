-- Ejecutar después de 0051 en una base de pruebas.
BEGIN;
DO $$
BEGIN
  ASSERT public.crear_justificaciones_pendientes('{}'::uuid[]) = 0;
  ASSERT public.revisar_justificaciones_lotes('{}'::text[]) = 0;
  ASSERT NOT has_function_privilege('authenticated',
    'public.guardar_justificacion(uuid,text,text,uuid,text,text)', 'EXECUTE');
  ASSERT NOT has_table_privilege('authenticated','public.justificaciones','INSERT');
  ASSERT NOT has_function_privilege('anon','public.buscar_operacion(text)','EXECUTE');
  ASSERT NOT has_function_privilege('anon','public.resumen_ultima_carga()','EXECUTE');
  ASSERT NOT EXISTS (SELECT FROM public.buscar_operacion('a'));
  ASSERT NOT EXISTS (SELECT FROM public.resumen_ultima_carga() WHERE fill_rate < 0 OR fill_rate > 100);
  ASSERT pg_get_viewdef('public.pedidos_feedback'::regclass, true) !~ 'pendientes[]]';
END $$;
ROLLBACK;
