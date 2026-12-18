-- 0038: dois apps no BackStage, TI e Comercial.
--
-- Perfil novo "comercial": trabalha (vê e edita) no app do Comercial.
-- A TI deixa de ver o Comercial automaticamente: vê e edita a área TI e só o que receber em Acessos.
-- Supervisão vê os apps marcados em Acessos.
-- O comercial abre pedidos para a TI e vê só os próprios.
-- O Cronograma passa a ter área: cada app tem o seu.
--
-- Rodar em 2 partes: o "alter type ... add value" precisa terminar antes de o valor novo ser usado.

-- Parte 1
alter type public.user_role add value if not exists 'comercial';

-- Parte 2
create or replace function public.tem_acesso(p_project uuid, p_area text, p_editar boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select (public.app_role() = 'ti' and p_area = 'ti')
      or (public.app_role()::text = 'comercial' and p_area = 'comercial')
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

drop policy if exists c_update on public.comments;
drop policy if exists c_delete on public.comments;
create policy c_update on public.comments for update to authenticated
  using (public.pode_editar_projeto(project_id) and (autor_id = auth.uid() or public.app_role() = 'ti'))
  with check (public.pode_editar_projeto(project_id) and (autor_id = auth.uid() or public.app_role() = 'ti'));
create policy c_delete on public.comments for delete to authenticated
  using (public.pode_editar_projeto(project_id) and (autor_id = auth.uid() or public.app_role() = 'ti'));

drop policy if exists attachments_insert on storage.objects;
drop policy if exists attachments_update on storage.objects;
drop policy if exists attachments_delete on storage.objects;
create policy attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (
         (public.app_role() = 'ti' and (storage.foldername(name))[1] = 'pedidos')
         or public.pode_editar_projeto(public.uuid_ou_nulo((storage.foldername(name))[1]))));
create policy attachments_update on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and (
         (public.app_role() = 'ti' and (storage.foldername(name))[1] = 'pedidos')
         or public.pode_editar_projeto(public.uuid_ou_nulo((storage.foldername(name))[1]))));
create policy attachments_delete on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (
         (public.app_role() = 'ti' and (storage.foldername(name))[1] = 'pedidos')
         or public.pode_editar_projeto(public.uuid_ou_nulo((storage.foldername(name))[1]))));

-- Cronograma com área. Item ligado a projeto fica na área do projeto.
alter table public.cronograma_itens add column if not exists area_id text not null default 'ti' references public.areas(id);
create index if not exists cronograma_itens_area_idx on public.cronograma_itens (area_id);
update public.cronograma_itens c set area_id = p.area_id
  from public.projects p where p.id = c.project_id and c.area_id is distinct from p.area_id;

create or replace function public.cronograma_area_do_projeto()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.project_id is not null then
    select area_id into new.area_id from public.projects where id = new.project_id;
  end if;
  return new;
end $$;
drop trigger if exists cronograma_area_do_projeto on public.cronograma_itens;
create trigger cronograma_area_do_projeto before insert or update of project_id, area_id on public.cronograma_itens
  for each row execute function public.cronograma_area_do_projeto();

create or replace function public.projeto_muda_area_no_cronograma()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.cronograma_itens set area_id = new.area_id where project_id = new.id;
  return new;
end $$;
drop trigger if exists projeto_muda_area_no_cronograma on public.projects;
create trigger projeto_muda_area_no_cronograma after update of area_id on public.projects
  for each row when (old.area_id is distinct from new.area_id)
  execute function public.projeto_muda_area_no_cronograma();

drop policy if exists cron_read on public.cronograma_itens;
drop policy if exists cron_insert on public.cronograma_itens;
drop policy if exists cron_update on public.cronograma_itens;
drop policy if exists cron_delete on public.cronograma_itens;
create policy cron_read on public.cronograma_itens for select to authenticated
  using (public.tem_acesso(null, area_id, false)
         or (project_id is not null and public.pode_ver_projeto(project_id)));
create policy cron_insert on public.cronograma_itens for insert to authenticated
  with check (public.pode_editar_area(area_id));
create policy cron_update on public.cronograma_itens for update to authenticated
  using (public.pode_editar_area(area_id)) with check (public.pode_editar_area(area_id));
create policy cron_delete on public.cronograma_itens for delete to authenticated
  using (public.pode_editar_area(area_id));

-- Histórico sem projeto: só a TI.
drop policy if exists al_read on public.activity_log;
create policy al_read on public.activity_log for select to authenticated
  using (case when project_id is null then public.app_role() = 'ti' else public.pode_ver_projeto(project_id) end);

-- Pedidos à TI: o comercial abre e vê só os próprios; o resto do pedido segue o pedido.
drop policy if exists req_read on public.requests;
create policy req_read on public.requests for select to authenticated
  using (public.app_role()::text <> 'comercial' or solicitante_id = auth.uid());
drop policy if exists req_insert on public.requests;
create policy req_insert on public.requests for insert to authenticated
  with check (public.app_role()::text in ('admin', 'ti', 'supervisao', 'comercial') and solicitante_id = auth.uid() and status = 'novo');

drop policy if exists rc_read on public.request_comments;
create policy rc_read on public.request_comments for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id));
drop policy if exists ra_read on public.request_attachments;
create policy ra_read on public.request_attachments for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id));
drop policy if exists re_read on public.request_events;
create policy re_read on public.request_events for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id));
