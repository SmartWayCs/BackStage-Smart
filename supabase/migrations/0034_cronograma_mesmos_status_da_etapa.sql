drop trigger cronograma_na_etapa on public.cronograma_itens;

alter table public.cronograma_itens alter column situacao drop default;
alter table public.cronograma_itens alter column situacao type public.etapa_status using (
  case situacao::text when 'feito' then 'concluido' when 'em_andamento' then 'em_andamento' when 'adiado' then 'em_pausa' else 'a_fazer' end
)::public.etapa_status;
alter table public.cronograma_itens alter column situacao set default 'a_fazer';

create or replace function public.sincronizar_etapa_no_cronograma(p_stage uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.project_stages;
  pessoas uuid[];
begin
  select * into e from public.project_stages where id = p_stage;
  if not found or not e.no_cronograma then return; end if;
  select array_agg(user_id order by created_at, user_id) into pessoas from public.stage_members where stage_id = p_stage;
  if e.data_inicio is null or e.prazo is null or pessoas is null then
    delete from public.cronograma_itens where stage_id = p_stage;
    return;
  end if;
  update public.cronograma_itens set
    user_id = pessoas[1], outros = pessoas[2:], titulo = e.nome, project_id = e.project_id,
    data_inicio = e.data_inicio, data_fim = greatest(e.prazo, e.data_inicio), horas_previstas = e.horas_previstas,
    situacao = e.status
  where stage_id = p_stage;
  if not found then
    insert into public.cronograma_itens (user_id, outros, titulo, project_id, stage_id, data_inicio, data_fim, horas_previstas, situacao)
    values (pessoas[1], pessoas[2:], e.nome, e.project_id, e.id, e.data_inicio, greatest(e.prazo, e.data_inicio), e.horas_previstas, e.status);
  end if;
end $$;

create or replace function public.cronograma_vai_para_etapa()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  pessoas uuid[];
begin
  if pg_trigger_depth() > 1 or new.stage_id is null then return null; end if;
  if not exists (select 1 from public.project_stages where id = new.stage_id and no_cronograma) then return null; end if;
  update public.project_stages set
    nome = new.titulo,
    data_inicio = new.data_inicio,
    prazo = new.data_fim,
    horas_previstas = new.horas_previstas,
    status = new.situacao
  where id = new.stage_id;
  pessoas := array_prepend(new.user_id, coalesce(new.outros, '{}'));
  delete from public.stage_members where stage_id = new.stage_id and not (user_id = any(pessoas));
  insert into public.stage_members (stage_id, user_id)
  select new.stage_id, u from unnest(pessoas) u on conflict do nothing;
  return null;
end $$;

create trigger cronograma_na_etapa after insert or update of user_id, outros, titulo, data_inicio, data_fim, horas_previstas, situacao, stage_id
  on public.cronograma_itens for each row execute function public.cronograma_vai_para_etapa();

drop function public.cronograma_situacao_da_etapa(public.etapa_status);
drop function public.etapa_status_da_situacao(public.cronograma_situacao, public.etapa_status);
drop type public.cronograma_situacao;
