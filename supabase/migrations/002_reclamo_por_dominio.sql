-- Ultra Build · 002
-- Solo una cuenta creada desde el panel (usuario@ultrabuild.local) puede
-- quedar como dueña. Así, aunque el registro público quedara abierto,
-- nadie de afuera puede adueñarse de la app.

create or replace function public.claim_ownership()
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  mail text;
begin
  if uid is null then
    return false;
  end if;
  select u.email into mail from auth.users u where u.id = uid;
  if mail is not null and lower(mail) like '%@ultrabuild.local' then
    insert into private.app_owner (singleton, user_id) values (true, uid)
    on conflict (singleton) do nothing;
  end if;
  return exists (select 1 from private.app_owner o where o.user_id = uid);
end;
$$;
revoke all on function public.claim_ownership() from public, anon;
grant execute on function public.claim_ownership() to authenticated;

select 'Ultra Build: dueño protegido' as resultado;
