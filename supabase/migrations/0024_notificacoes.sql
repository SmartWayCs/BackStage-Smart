-- 0024: notificações no app
--
-- Cada linha é um aviso para uma pessoa. Só os gatilhos escrevem; cada um lê e marca como lidas as suas.
-- TI/admin recebem: pedido novo, resposta/cancelamento/reabertura/confirmação de quem pediu, mensagens de quem pediu.
-- Quem pediu recebe: cada decisão da TI (análise, pedir informação, aprovar, recusar, resolver, virar projeto),
-- mudança de prazo e mensagens da TI.

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  request_id uuid references public.requests(id) on delete cascade,
  tipo       text not null,
  titulo     text not null,
  texto      text,
  autor_id   uuid references public.profiles(id) on delete set null,
  lida_em    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Avisa toda a TI e os admins (menos quem fez a ação).
create or replace function public.notificar_ti(p_request uuid, p_tipo text, p_titulo text, p_texto text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, request_id, tipo, titulo, texto, autor_id)
  select id, p_request, p_tipo, p_titulo, p_texto, auth.uid()
  from public.profiles
  where role in ('ti', 'admin') and id is distinct from auth.uid();
$$;

-- Avisa uma pessoa (se não for quem fez a ação).
create or replace function public.notificar_pessoa(p_user uuid, p_request uuid, p_tipo text, p_titulo text, p_texto text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, request_id, tipo, titulo, texto, autor_id)
  select p_user, p_request, p_tipo, p_titulo, p_texto, auth.uid()
  where p_user is not null and p_user is distinct from auth.uid();
$$;

-- Só os gatilhos chamam: ninguém dispara notificação pela API.
revoke execute on function public.notificar_ti(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.notificar_pessoa(uuid, uuid, text, text, text) from public, anon, authenticated;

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
        when 'convertido'      then 'Pedido ' || v_num || ' virou projeto'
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

create trigger notificacoes_pedido_trg after insert or update on public.requests
  for each row execute function public.notificacoes_pedido();

create or replace function public.notificacoes_mensagem()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r public.requests;
  v_texto text := coalesce(nullif(new.conteudo, ''), 'Enviou imagens ou vídeos');
begin
  select * into r from public.requests where id = new.request_id;
  if new.autor_id = r.solicitante_id then
    perform public.notificar_ti(r.id, 'mensagem', 'Nova mensagem no pedido #' || r.numero, v_texto);
  else
    perform public.notificar_pessoa(r.solicitante_id, r.id, 'mensagem', 'A TI respondeu no pedido #' || r.numero, v_texto);
  end if;
  return null;
end $$;

create trigger notificacoes_mensagem_trg after insert on public.request_comments
  for each row execute function public.notificacoes_mensagem();

alter publication supabase_realtime add table public.notifications;
