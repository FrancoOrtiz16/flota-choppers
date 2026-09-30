create table if not exists public.uniforme_minimos (
  prenda text not null,
  talla text not null,
  minimo integer not null default 5 check (minimo >= 0),
  primary key (prenda, talla)
);

grant select on public.uniforme_minimos to authenticated;
grant insert, update, delete on public.uniforme_minimos to authenticated;
grant all on public.uniforme_minimos to service_role;

alter table public.uniforme_minimos enable row level security;

create policy uniforme_minimos_read on public.uniforme_minimos
  for select to authenticated using (public.is_active_staff());

create policy uniforme_minimos_write on public.uniforme_minimos
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop view public.uniformes_stock;

create view public.uniformes_stock as
select
  pr.prenda,
  t.talla,
  t.orden,
  coalesce(m.ingresado, 0)::integer as ingresado,
  coalesce(m.entregado, 0)::integer as entregado,
  coalesce(m.ajustes, 0)::integer as ajustes,
  coalesce(m.neto, 0)::integer as disponible,
  coalesce(um.minimo, 5) as minimo,
  case
    when coalesce(m.neto, 0) <= 0 then 'Agotado'
    when coalesce(m.neto, 0) < coalesce(um.minimo, 5) then 'Bajo'
    else 'OK'
  end as estado_stock,
  m.ultimo_movimiento
from (values ('Camisa'::text), ('Chaqueta'::text)) pr(prenda)
cross join (values ('S'::text,1), ('M'::text,2), ('L'::text,3), ('XXL'::text,4), ('Única'::text,5)) t(talla, orden)
left join lateral (
  select
    sum(cantidad) filter (where tipo = 'Ingreso') as ingresado,
    -sum(cantidad) filter (where tipo = 'Entrega') as entregado,
    sum(cantidad) filter (where tipo = 'Ajuste') as ajustes,
    sum(cantidad) as neto,
    max(fecha) as ultimo_movimiento
  from uniforme_movimientos
  where prenda = pr.prenda and talla = t.talla and not anulado
) m on true
left join public.uniforme_minimos um on um.prenda = pr.prenda and um.talla = t.talla;

grant select on public.uniformes_stock to authenticated;
grant select on public.uniformes_stock to service_role;