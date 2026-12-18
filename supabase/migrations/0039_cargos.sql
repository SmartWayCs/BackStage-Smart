-- 0039: cargos. Cada pessoa pode ter vários: TI, Supervisor TI, Comercial, Supervisor Comercial
-- (área + nível). "membro" trabalha e edita o app da área; "supervisor" só vê.
-- Administrador é à parte: gerencia todos os usuários, cargos e projetos avulsos.
-- profiles.role passa a ser calculado pelos cargos (ti > comercial > supervisao), para as regras
-- antigas que olham o perfil (pedidos, notificações) continuarem valendo.
-- Os cargos só são gravados pela função admin-users (service role).

-- Parte 1: estrutura e migração dos dados
alter table public.profiles add column if not exists administrador boolean not null default false;

create table if not exists public.cargos (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  area_id    text not null references public.areas(id) on delete cascade,
  nivel      text not null check (nivel in ('membro', 'supervisor')),
  created_at timestamptz not null default now(),
  primary key (user_id, area_id, nivel)
);
alter table public.cargos enable row level security;
drop policy if exists cargos_read on public.cargos;
create policy cargos_read on public.cargos for select to authenticated using (true);

create or replace function public.perfil_pelos_cargos(p_user uuid)
returns public.user_role language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.cargos where user_id = p_user and area_id = 'ti' and nivel = 'membro') then 'ti'::public.user_role
    when exists (select 1 from public.cargos where user_id = p_user and area_id = 'comercial' and nivel = 'membro') then 'comercial'::public.user_role
    else 'supervisao'::public.user_role
  end
$$;

create or replace function public.cargos_atualizam_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_user uuid := coalesce(new.user_id, old.user_id);
begin
  update public.profiles set role = public.perfil_pelos_cargos(v_user)
   where id = v_user and role is distinct from public.perfil_pelos_cargos(v_user);
  return null;
end $$;
drop trigger if exists cargos_atualizam_perfil on public.cargos;
create trigger cargos_atualizam_perfil after insert or delete on public.cargos
  for each row execute function public.cargos_atualizam_perfil();

create or replace function public.guard_profile_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and public.app_role() <> 'ti' then
    if new.role is distinct from old.role then
      raise exception 'Apenas a TI pode alterar o perfil de acesso';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Apenas a TI pode alterar o e-mail';
    end if;
    if new.must_change_password is distinct from old.must_change_password
       and coalesce(current_setting('app.allow_pw_flag', true), '') <> '1' then
      raise exception 'Operação não permitida';
    end if;
  end if;
  if auth.uid() is not null and new.administrador is distinct from old.administrador
     and not coalesce((select administrador from public.profiles where id = auth.uid()), false) then
    raise exception 'Apenas um administrador pode mudar quem é administrador';
  end if;
  return new;
end $$;

update public.profiles set administrador = true where role = 'ti';

insert into public.cargos (user_id, area_id, nivel)
select id, 'ti', 'membro' from public.profiles where role = 'ti'
union
select id, 'comercial', 'membro' from public.profiles where role::text = 'comercial'
union
select a.user_id, a.area_id, case when a.pode_editar then 'membro' else 'supervisor' end
  from public.acessos a where a.area_id is not null
on conflict do nothing;

delete from public.acessos where area_id is not null;

do $$
begin
  alter publication supabase_realtime add table public.cargos;
exception when duplicate_object then null;
end $$;

-- Parte 2: regras de acesso pelos cargos
create or replace function public.e_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select administrador from public.profiles where id = auth.uid()), false)
$$;
grant execute on function public.e_admin() to authenticated;

create or replace function public.tem_acesso(p_project uuid, p_area text, p_editar boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select (p_area is not null and exists (
           select 1 from public.cargos c
            where c.user_id = auth.uid() and c.area_id = p_area
              and (c.nivel = 'membro' or not p_editar)
         ))
      or (p_project is not null and exists (
           select 1 from public.acessos a
            where a.user_id = auth.uid() and a.project_id = p_project
              and (a.pode_editar or not p_editar)
         ))
      or (not p_editar and p_project is not null and (
           exists (select 1 from public.project_members pm where pm.project_id = p_project and pm.user_id = auth.uid())
           or exists (select 1 from public.stage_members sm join public.project_stages s on s.id = sm.stage_id
                       where s.project_id = p_project and sm.user_id = auth.uid())
         ))
$$;

drop policy if exists acessos_read on public.acessos;
drop policy if exists acessos_ti on public.acessos;
create policy acessos_read on public.acessos for select to authenticated
  using (user_id = auth.uid() or public.e_admin());
create policy acessos_admin on public.acessos for all to authenticated
  using (public.e_admin()) with check (public.e_admin());

drop policy if exists areas_ti on public.areas;
drop policy if exists areas_admin on public.areas;
create policy areas_admin on public.areas for all to authenticated
  using (public.e_admin()) with check (public.e_admin());

drop policy if exists req_read on public.requests;
create policy req_read on public.requests for select to authenticated
  using (solicitante_id = auth.uid() or public.tem_acesso(null, 'ti', false));
