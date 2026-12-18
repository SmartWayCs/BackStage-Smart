-- 0036: áreas (TI, Comercial…) e acesso por pessoa.
--
-- Cada projeto pertence a uma área. Cada pessoa recebe acesso a áreas inteiras ou a projetos
-- avulsos, só para ver ou também para editar. A TI continua vendo e administrando tudo.
-- Quem é responsável (membro do projeto ou de uma etapa) também vê o projeto.
-- Tudo que pende de um projeto (etapas, responsáveis, comentários, anexos, ideias, histórico,
-- itens do cronograma e arquivos) segue o acesso do projeto.
-- Pedidos à TI, notificações e perfis não mudam.

create table if not exists public.areas (
  id         text primary key,
  nome       text not null,
  created_at timestamptz not null default now()
);
insert into public.areas (id, nome) values ('ti', 'TI'), ('comercial', 'Comercial') on conflict (id) do nothing;

alter table public.projects add column if not exists area_id text not null default 'ti' references public.areas(id);
create index if not exists projects_area_idx on public.projects (area_id);

create table if not exists public.acessos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  area_id     text references public.areas(id) on delete cascade,
  project_id  uuid references public.projects(id) on delete cascade,
  pode_editar boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint acessos_area_ou_projeto check ((area_id is null) <> (project_id is null))
);
create unique index if not exists acessos_user_area_unico on public.acessos (user_id, area_id) where area_id is not null;
create unique index if not exists acessos_user_projeto_unico on public.acessos (user_id, project_id) where project_id is not null;
create index if not exists acessos_user_idx on public.acessos (user_id);

-- Quem já usava o BackStage (supervisão) continua vendo os projetos da TI, como hoje.
insert into public.acessos (user_id, area_id, pode_editar)
select p.id, 'ti', false from public.profiles p where p.role <> 'ti'
on conflict do nothing;

alter table public.areas enable row level security;
alter table public.acessos enable row level security;

drop policy if exists areas_read on public.areas;
drop policy if exists areas_ti on public.areas;
create policy areas_read on public.areas for select to authenticated using (true);
create policy areas_ti on public.areas for all to authenticated
  using (public.app_role() = 'ti') with check (public.app_role() = 'ti');

drop policy if exists acessos_read on public.acessos;
drop policy if exists acessos_ti on public.acessos;
create policy acessos_read on public.acessos for select to authenticated
  using (user_id = auth.uid() or public.app_role() = 'ti');
create policy acessos_ti on public.acessos for all to authenticated
  using (public.app_role() = 'ti') with check (public.app_role() = 'ti');

-- Regra única de acesso. security definer para não depender do RLS das próprias tabelas que ela lê.
create or replace function public.tem_acesso(p_project uuid, p_area text, p_editar boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select public.app_role() = 'ti'
      or exists (
           select 1 from public.acessos a
            where a.user_id = auth.uid()
              and (a.project_id = p_project or (p_area is not null and a.area_id = p_area))
              and (a.pode_editar or not p_editar)
         )
      or (not p_editar and p_project is not null and (
           exists (select 1 from public.project_members pm where pm.project_id = p_project and pm.user_id = auth.uid())
           or exists (select 1 from public.stage_members sm join public.project_stages s on s.id = sm.stage_id
                       where s.project_id = p_project and sm.user_id = auth.uid())
         ))
$$;

create or replace function public.pode_ver_projeto(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_project is not null
     and public.tem_acesso(p_project, (select area_id from public.projects where id = p_project), false)
$$;

create or replace function public.pode_editar_projeto(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_project is not null
     and public.tem_acesso(p_project, (select area_id from public.projects where id = p_project), true)
$$;

create or replace function public.pode_editar_area(p_area text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.tem_acesso(null, p_area, true)
$$;

create or replace function public.projeto_da_etapa(p_stage uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select project_id from public.project_stages where id = p_stage
$$;

create or replace function public.uuid_ou_nulo(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

grant execute on function public.tem_acesso(uuid, text, boolean) to authenticated;
grant execute on function public.pode_ver_projeto(uuid) to authenticated;
grant execute on function public.pode_editar_projeto(uuid) to authenticated;
grant execute on function public.pode_editar_area(text) to authenticated;
grant execute on function public.projeto_da_etapa(uuid) to authenticated;

-- Projetos
drop policy if exists read_all on public.projects;
drop policy if exists ti_insert on public.projects;
drop policy if exists ti_update on public.projects;
drop policy if exists ti_delete on public.projects;
create policy proj_read on public.projects for select to authenticated
  using (public.tem_acesso(id, area_id, false));
create policy proj_insert on public.projects for insert to authenticated
  with check (public.pode_editar_area(area_id));
create policy proj_update on public.projects for update to authenticated
  using (public.tem_acesso(id, area_id, true))
  with check (public.tem_acesso(id, area_id, true));
create policy proj_delete on public.projects for delete to authenticated
  using (public.pode_editar_area(area_id));

-- Membros do projeto
drop policy if exists read_all on public.project_members;
drop policy if exists ti_insert on public.project_members;
drop policy if exists ti_delete on public.project_members;
create policy pm_read on public.project_members for select to authenticated
  using (public.pode_ver_projeto(project_id));
create policy pm_insert on public.project_members for insert to authenticated
  with check (public.pode_editar_projeto(project_id));
create policy pm_delete on public.project_members for delete to authenticated
  using (public.pode_editar_projeto(project_id));

-- Etapas
drop policy if exists read_all on public.project_stages;
drop policy if exists ti_insert on public.project_stages;
drop policy if exists ti_update on public.project_stages;
drop policy if exists ti_delete on public.project_stages;
create policy st_read on public.project_stages for select to authenticated
  using (public.pode_ver_projeto(project_id));
create policy st_insert on public.project_stages for insert to authenticated
  with check (public.pode_editar_projeto(project_id));
create policy st_update on public.project_stages for update to authenticated
  using (public.pode_editar_projeto(project_id))
  with check (public.pode_editar_projeto(project_id));
create policy st_delete on public.project_stages for delete to authenticated
  using (public.pode_editar_projeto(project_id));

-- Responsáveis das etapas
drop policy if exists read_all on public.stage_members;
drop policy if exists ti_insert on public.stage_members;
drop policy if exists ti_delete on public.stage_members;
create policy sm_read on public.stage_members for select to authenticated
  using (public.pode_ver_projeto(public.projeto_da_etapa(stage_id)));
create policy sm_insert on public.stage_members for insert to authenticated
  with check (public.pode_editar_projeto(public.projeto_da_etapa(stage_id)));
create policy sm_delete on public.stage_members for delete to authenticated
  using (public.pode_editar_projeto(public.projeto_da_etapa(stage_id)));

-- Ideias
drop policy if exists read_all on public.ideas;
drop policy if exists ti_insert on public.ideas;
drop policy if exists ti_update on public.ideas;
drop policy if exists ti_delete on public.ideas;
create policy id_read on public.ideas for select to authenticated
  using (public.pode_ver_projeto(project_id));
create policy id_insert on public.ideas for insert to authenticated
  with check (public.pode_editar_projeto(project_id));
create policy id_update on public.ideas for update to authenticated
  using (public.pode_editar_projeto(project_id))
  with check (public.pode_editar_projeto(project_id));
create policy id_delete on public.ideas for delete to authenticated
  using (public.pode_editar_projeto(project_id));

-- Comentários: quem edita o projeto comenta; cada um mexe nos seus, a TI em todos.
drop policy if exists read_all on public.comments;
drop policy if exists c_insert on public.comments;
drop policy if exists c_update on public.comments;
drop policy if exists c_delete on public.comments;
create policy c_read on public.comments for select to authenticated
  using (public.pode_ver_projeto(project_id));
create policy c_insert on public.comments for insert to authenticated
  with check (autor_id = auth.uid() and public.pode_editar_projeto(project_id));
create policy c_update on public.comments for update to authenticated
  using (public.app_role() = 'ti' or (autor_id = auth.uid() and public.pode_editar_projeto(project_id)))
  with check (public.app_role() = 'ti' or (autor_id = auth.uid() and public.pode_editar_projeto(project_id)));
create policy c_delete on public.comments for delete to authenticated
  using (public.app_role() = 'ti' or (autor_id = auth.uid() and public.pode_editar_projeto(project_id)));

-- Anexos (registro)
drop policy if exists read_all on public.attachments;
drop policy if exists ti_insert on public.attachments;
drop policy if exists ti_update on public.attachments;
drop policy if exists ti_delete on public.attachments;
create policy at_read on public.attachments for select to authenticated
  using (public.pode_ver_projeto(project_id));
create policy at_insert on public.attachments for insert to authenticated
  with check (public.pode_editar_projeto(project_id));
create policy at_update on public.attachments for update to authenticated
  using (public.pode_editar_projeto(project_id))
  with check (public.pode_editar_projeto(project_id));
create policy at_delete on public.attachments for delete to authenticated
  using (public.pode_editar_projeto(project_id));

-- Histórico (escrito só pelos gatilhos): do projeto, quem vê o projeto; sem projeto, só a TI.
drop policy if exists read_all on public.activity_log;
create policy al_read on public.activity_log for select to authenticated
  using (case when project_id is null then public.app_role() = 'ti' else public.pode_ver_projeto(project_id) end);

-- Cronograma: a TI vê tudo; cada pessoa vê os itens em que está e os dos projetos que vê.
-- Criar e mudar itens continua com a TI.
drop policy if exists read_all on public.cronograma_itens;
create policy cron_read on public.cronograma_itens for select to authenticated
  using (public.app_role() = 'ti'
         or user_id = auth.uid() or auth.uid() = any(outros)
         or (project_id is not null and public.pode_ver_projeto(project_id)));

-- Arquivos do bucket 'attachments': caminho começa pelo id do projeto (ou 'pedidos/…').
drop policy if exists attachments_read on storage.objects;
drop policy if exists attachments_insert on storage.objects;
drop policy if exists attachments_update on storage.objects;
drop policy if exists attachments_delete on storage.objects;
create policy attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (
         (storage.foldername(name))[1] = 'pedidos'
         or public.pode_ver_projeto(public.uuid_ou_nulo((storage.foldername(name))[1]))));
create policy attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (
         public.app_role() = 'ti'
         or public.pode_editar_projeto(public.uuid_ou_nulo((storage.foldername(name))[1]))));
create policy attachments_update on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and (
         public.app_role() = 'ti'
         or public.pode_editar_projeto(public.uuid_ou_nulo((storage.foldername(name))[1]))));
create policy attachments_delete on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (
         public.app_role() = 'ti'
         or public.pode_editar_projeto(public.uuid_ou_nulo((storage.foldername(name))[1]))));

do $$
begin
  alter publication supabase_realtime add table public.acessos;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.areas;
exception when duplicate_object then null;
end $$;
