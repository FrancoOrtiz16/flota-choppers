create or replace function public.cron_token_valido(_token text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from vault.decrypted_secrets
    where name = 'cron_sincronizar_candidatos'
      and decrypted_secret = _token
  )
$$;

revoke all on function public.cron_token_valido(text) from public, anon, authenticated;
grant execute on function public.cron_token_valido(text) to service_role;