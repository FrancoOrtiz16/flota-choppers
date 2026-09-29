-- Las políticas de lectura usan is_active_staff(); quien consulta necesita permiso para ejecutarla.
-- Sin este permiso toda lectura de choppers, turnos, deudas, pedidos, etc. falla con "permission denied".
-- Es seguro: la función solo informa si el propio usuario (auth.uid()) es personal activo.
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;
