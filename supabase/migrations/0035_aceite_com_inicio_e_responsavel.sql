-- 0035: ao aceitar o pedido, a TI define início e responsável, além do prazo.
-- Quando o pedido vira etapa, ela já nasce com início, prazo e responsável e entra no Cronograma.

alter table public.requests add column if not exists inicio date;
alter table public.requests add column if not exists responsavel_id uuid references public.profiles(id) on delete set null;

create or replace function public.convert_request_to_stage(p_request_id uuid, p_project_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_req   public.requests;
  v_stage uuid;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_resp  uuid;
begin
  select * into v_req from public.requests where id = p_request_id for update;
  if not found then raise exception 'Pedido não encontrado ou sem permissão'; end if;
  if v_req.status = 'convertido' then raise exception 'Este pedido já virou projeto ou etapa'; end if;
  if v_req.status <> 'aprovado' or v_req.prazo is null then
    raise exception 'Aprove o pedido com um prazo antes de transformá-lo em etapa';
  end if;

  insert into public.project_stages (project_id, nome, descricao, data_inicio, prazo, status, posicao)
  values (p_project_id, v_req.titulo,
          concat_ws(E'\n\n', v_req.descricao, 'Veio do pedido #' || v_req.numero || '.'),
          least(coalesce(v_req.inicio, v_hoje), v_req.prazo), v_req.prazo, 'planejamento',
          coalesce((select max(posicao) from public.project_stages where project_id = p_project_id), 0) + 1000)
  returning id into v_stage;

  v_resp := coalesce(v_req.responsavel_id, v_req.decidido_por, auth.uid());
  if v_resp is not null then
    insert into public.stage_members (stage_id, user_id) values (v_stage, v_resp) on conflict do nothing;
  end if;

  update public.requests set status = 'convertido', project_id = p_project_id, stage_id = v_stage where id = p_request_id;
  return v_stage;
end $$;
grant execute on function public.convert_request_to_stage(uuid, uuid) to authenticated;

create or replace function public.convert_request_to_project(p_request_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_req     public.requests;
  v_project uuid;
  v_resp    uuid;
begin
  select * into v_req from public.requests where id = p_request_id for update;
  if not found then raise exception 'Pedido não encontrado ou sem permissão'; end if;
  if v_req.status = 'convertido' then raise exception 'Este pedido já virou projeto'; end if;
  if v_req.status <> 'aprovado' or v_req.prazo is null then
    raise exception 'Aprove o pedido com um prazo antes de transformá-lo em projeto';
  end if;

  insert into public.projects (nome, descricao, prioridade, prazo)
  values (v_req.titulo, v_req.descricao, v_req.urgencia::text::public.priority, v_req.prazo)
  returning id into v_project;

  v_resp := coalesce(v_req.responsavel_id, v_req.decidido_por, auth.uid());
  if v_resp is not null then
    insert into public.project_members (project_id, user_id) values (v_project, v_resp) on conflict do nothing;
  end if;

  update public.requests set status = 'convertido', project_id = v_project where id = p_request_id;
  return v_project;
end $$;
grant execute on function public.convert_request_to_project(uuid) to authenticated;
