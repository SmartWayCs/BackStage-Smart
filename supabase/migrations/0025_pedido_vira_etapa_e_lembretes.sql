-- 0025: pedido vira etapa de projeto existente e lembretes de prazo
--
-- convert_request_to_stage: pedido aprovado (com prazo) entra como etapa num projeto que já existe.
-- gerar_lembretes_prazo: avisa no sino 1 dia antes e no dia do prazo (pedidos aprovados e etapas abertas).
--   Sem repetir: cada aviso tem uma chave única. Roda pelo pg_cron (0026) e também quando alguém abre o app.

alter table public.requests add column stage_id uuid references public.project_stages(id) on delete set null;

alter table public.notifications
  add column link  text,
  add column chave text;
create unique index notifications_chave_idx on public.notifications (chave) where chave is not null;

-- Mesmas regras da 0023; quem abriu também não mexe na etapa ligada ao pedido.
create or replace function public.requests_guard()
returns trigger language plpgsql as $$
declare
  v_ti boolean;
begin
  if auth.uid() is null then
    return new;
  end if;
  v_ti := coalesce(public.app_role() in ('ti', 'admin'), false);

  if (new.titulo, new.descricao, new.setor, new.urgencia, new.solicitante_id, new.tipo, new.sistema_id,
      new.sistema_outro, new.para_trabalho, new.afetados, new.data_desejada, new.passos)
     is distinct from
     (old.titulo, old.descricao, old.setor, old.urgencia, old.solicitante_id, old.tipo, old.sistema_id,
      old.sistema_outro, old.para_trabalho, old.afetados, old.data_desejada, old.passos)
     and not (old.status in ('novo', 'aguardando_info') and old.solicitante_id = auth.uid()) then
    raise exception 'Os dados do pedido só podem ser alterados por quem abriu, enquanto ele estiver como Novo ou Aguardando informação';
  end if;

  if (new.prazo, new.prazo_hora) is distinct from (old.prazo, old.prazo_hora) and not v_ti then
    raise exception 'Somente a TI define o prazo do pedido';
  end if;

  if not v_ti then
    if (new.resposta, new.project_id, new.stage_id) is distinct from (old.resposta, old.project_id, old.stage_id) then
      raise exception 'Somente a TI responde o pedido';
    end if;
    if new.status is distinct from old.status and not (
         (old.status in ('novo', 'em_analise', 'aguardando_info') and new.status = 'cancelado')
      or (old.status = 'aguardando_info' and new.status = 'em_analise')
      or (old.status = 'resolvido' and new.status = 'em_analise')) then
      raise exception 'Você não pode mudar o pedido para essa situação';
    end if;
    if new.confirmado_em is distinct from old.confirmado_em and old.status <> 'resolvido' then
      raise exception 'Só dá para confirmar um pedido resolvido';
    end if;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'resolvido' then
      new.resolvido_em := now();
      new.confirmado_em := null;
    elsif old.status = 'resolvido' then
      new.resolvido_em := null;
      new.confirmado_em := null;
    end if;
  end if;
  return new;
end $$;

-- Mesmo gatilho da 0024; o aviso diz se virou projeto ou etapa.
create or replace function public.notificacoes_pedido()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_num   text := '#' || new.numero;
  v_quem  boolean := auth.uid() is not null and auth.uid() = new.solicitante_id;
  v_msg   text;
  v_titulo text;
begin
  if tg_op = 'INSERT' then
    perform public.notificar_ti(new.id, 'pedido_novo', 'Novo pedido ' || v_num, new.titulo);
    return null;
  end if;

  if new.status is distinct from old.status then
    -- A mensagem enviada junto com a mudança (ex.: pedir informação) entra no texto e não vira aviso separado.
    select conteudo into v_msg from public.request_comments
     where request_id = new.id and autor_id = auth.uid() and created_at > now() - interval '1 minute'
     order by created_at desc limit 1;
    if found then
      delete from public.notifications
       where request_id = new.id and autor_id = auth.uid() and tipo = 'mensagem' and created_at > now() - interval '1 minute';
    end if;
    v_msg := coalesce(nullif(v_msg, ''), new.titulo);

    if v_quem then
      v_titulo := case
        when new.status = 'cancelado' then 'Pedido ' || v_num || ' cancelado por quem abriu'
        when old.status = 'aguardando_info' then 'Pedido ' || v_num || ' respondido'
        when old.status = 'resolvido' then 'Pedido ' || v_num || ' reaberto: não resolveu'
      end;
      if v_titulo is not null then
        perform public.notificar_ti(new.id, 'pedido_' || new.status, v_titulo, v_msg);
      end if;
    else
      v_titulo := case new.status
        when 'em_analise'      then 'Seu pedido ' || v_num || ' está em análise'
        when 'aguardando_info' then 'A TI precisa de mais informação no pedido ' || v_num
        when 'aprovado'        then 'Pedido ' || v_num || ' aprovado, prazo ' || to_char(new.prazo, 'DD/MM/YYYY')
        when 'recusado'        then 'Pedido ' || v_num || ' recusado'
        when 'convertido'      then 'Pedido ' || v_num || case when new.stage_id is not null then ' virou etapa de um projeto' else ' virou projeto' end
        when 'resolvido'       then 'Pedido ' || v_num || ' resolvido: confirme a solução'
      end;
      if v_titulo is not null then
        perform public.notificar_pessoa(new.solicitante_id, new.id, 'pedido_' || new.status, v_titulo,
          case when new.status in ('aprovado', 'recusado') then coalesce(new.resposta, new.titulo) else v_msg end);
      end if;
    end if;
  elsif (new.prazo, new.prazo_hora) is distinct from (old.prazo, old.prazo_hora) and new.prazo is not null then
    perform public.notificar_pessoa(new.solicitante_id, new.id, 'pedido_prazo',
      'Novo prazo no pedido ' || v_num || ': ' || to_char(new.prazo, 'DD/MM/YYYY'), new.titulo);
  end if;

  if new.confirmado_em is not null and old.confirmado_em is null then
    perform public.notificar_ti(new.id, 'pedido_confirmado', 'Pedido ' || v_num || ': solução confirmada', new.titulo);
  end if;
  return null;
end $$;

create or replace function public.convert_request_to_stage(p_request_id uuid, p_project_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_req   public.requests;
  v_stage uuid;
begin
  select * into v_req from public.requests where id = p_request_id for update;
  if not found then raise exception 'Pedido não encontrado ou sem permissão'; end if;
  if v_req.status = 'convertido' then raise exception 'Este pedido já virou projeto ou etapa'; end if;
  if v_req.status <> 'aprovado' or v_req.prazo is null then
    raise exception 'Aprove o pedido com um prazo antes de transformá-lo em etapa';
  end if;

  insert into public.project_stages (project_id, nome, descricao, prazo, status, posicao)
  values (p_project_id, v_req.titulo,
          concat_ws(E'\n\n', v_req.descricao, 'Veio do pedido #' || v_req.numero || '.'),
          v_req.prazo, 'planejamento',
          coalesce((select max(posicao) from public.project_stages where project_id = p_project_id), 0) + 1000)
  returning id into v_stage;

  update public.requests set status = 'convertido', project_id = p_project_id, stage_id = v_stage where id = p_request_id;
  return v_stage;
end $$;
grant execute on function public.convert_request_to_stage(uuid, uuid) to authenticated;

create or replace function public.gerar_lembretes_prazo()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_n    integer := 0;
  v_c    integer;
begin
  insert into public.notifications (user_id, request_id, tipo, titulo, texto, chave)
  select u.id, r.id, 'lembrete_prazo',
         'Prazo do pedido #' || r.numero || case when r.prazo = v_hoje then ' vence hoje' else ' vence amanhã' end,
         r.titulo,
         'prazo:pedido:' || r.id || ':' || r.prazo || ':' || (r.prazo - v_hoje) || ':' || u.id
  from public.requests r
  join public.profiles u
    on (r.decidido_por is not null and u.id = r.decidido_por)
    or (r.decidido_por is null and u.role in ('ti', 'admin'))
  where r.status = 'aprovado' and r.prazo in (v_hoje, v_hoje + 1)
  on conflict (chave) where chave is not null do nothing;
  get diagnostics v_c = row_count;
  v_n := v_n + v_c;

  insert into public.notifications (user_id, tipo, titulo, texto, link, chave)
  select m.user_id, 'lembrete_prazo',
         'Etapa vence ' || case when s.prazo = v_hoje then 'hoje' else 'amanhã' end || ': ' || s.nome,
         p.nome,
         '/projetos/' || s.project_id || '?etapa=' || s.id,
         'prazo:etapa:' || s.id || ':' || s.prazo || ':' || (s.prazo - v_hoje) || ':' || m.user_id
  from public.project_stages s
  join public.projects p on p.id = s.project_id
  join lateral (
    select sm.user_id from public.stage_members sm where sm.stage_id = s.id
    union
    select pm.user_id from public.project_members pm
     where pm.project_id = s.project_id
       and not exists (select 1 from public.stage_members x where x.stage_id = s.id)
  ) m on true
  where s.status <> 'concluido' and s.prazo in (v_hoje, v_hoje + 1)
  on conflict (chave) where chave is not null do nothing;
  get diagnostics v_c = row_count;
  v_n := v_n + v_c;

  return v_n;
end $$;
grant execute on function public.gerar_lembretes_prazo() to authenticated;
