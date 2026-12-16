update public.cronograma_itens c set stage_id = null
where c.stage_id is not null
  and exists (select 1 from public.cronograma_itens o where o.stage_id = c.stage_id and (o.created_at, o.id) < (c.created_at, c.id));

alter table public.cronograma_itens drop constraint cronograma_itens_stage_id_fkey;
alter table public.cronograma_itens add constraint cronograma_itens_stage_id_fkey
  foreign key (stage_id) references public.project_stages(id) on delete cascade;
create unique index cronograma_itens_stage_unico on public.cronograma_itens (stage_id) where stage_id is not null;

create or replace function public.cronograma_situacao_da_etapa(s public.etapa_status)
returns public.cronograma_situacao language sql immutable as $$
  select case s when 'concluido' then 'feito' when 'em_andamento' then 'em_andamento' when 'em_pausa' then 'adiado' else 'planejado' end::public.cronograma_situacao
$$;

create or replace function public.etapa_status_da_situacao(c public.cronograma_situacao, atual public.etapa_status)
returns public.etapa_status language sql immutable as $$
  select case c
    when 'feito' then 'concluido'
    when 'em_andamento' then 'em_andamento'
    when 'adiado' then 'em_pausa'
    else case when atual in ('ideia', 'planejamento') then atual else 'planejamento' end
  end::public.etapa_status
$$;

create or replace function public.sincronizar_etapa_no_cronograma(p_stage uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.project_stages;
  pessoas uuid[];
begin
  select * into e from public.project_stages where id = p_stage;
  if not found then return; end if;
  select array_agg(user_id order by created_at, user_id) into pessoas from public.stage_members where stage_id = p_stage;
  if e.data_inicio is null or e.prazo is null or pessoas is null then
    delete from public.cronograma_itens where stage_id = p_stage;
    return;
  end if;
  update public.cronograma_itens set
    user_id = pessoas[1], outros = pessoas[2:], titulo = e.nome, project_id = e.project_id,
    data_inicio = e.data_inicio, data_fim = greatest(e.prazo, e.data_inicio), horas_previstas = e.horas_previstas,
    situacao = public.cronograma_situacao_da_etapa(e.status)
  where stage_id = p_stage;
  if not found then
    insert into public.cronograma_itens (user_id, outros, titulo, project_id, stage_id, data_inicio, data_fim, horas_previstas, situacao)
    values (pessoas[1], pessoas[2:], e.nome, e.project_id, e.id, e.data_inicio, greatest(e.prazo, e.data_inicio), e.horas_previstas,
            public.cronograma_situacao_da_etapa(e.status));
  end if;
end $$;

create or replace function public.etapa_vai_para_cronograma()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if tg_table_name = 'stage_members' then
    perform public.sincronizar_etapa_no_cronograma(coalesce(new.stage_id, old.stage_id));
  else
    perform public.sincronizar_etapa_no_cronograma(new.id);
  end if;
  return null;
end $$;

update public.project_stages e set data_inicio = c.data_inicio, prazo = c.data_fim, horas_previstas = coalesce(e.horas_previstas, c.horas_previstas)
from public.cronograma_itens c where c.stage_id = e.id;

delete from public.stage_members m
using public.cronograma_itens c
where c.stage_id = m.stage_id and not (m.user_id = any(array_prepend(c.user_id, c.outros)));

insert into public.stage_members (stage_id, user_id)
select c.stage_id, u from public.cronograma_itens c, unnest(array_prepend(c.user_id, c.outros)) u
where c.stage_id is not null
on conflict do nothing;

select public.sincronizar_etapa_no_cronograma(e.id)
from public.project_stages e
where e.data_inicio is not null and e.prazo is not null
  and exists (select 1 from public.stage_members m where m.stage_id = e.id);

create trigger etapa_no_cronograma after insert or update of nome, project_id, status, data_inicio, prazo, horas_previstas
  on public.project_stages for each row execute function public.etapa_vai_para_cronograma();
create trigger responsaveis_no_cronograma after insert or delete on public.stage_members
  for each row execute function public.etapa_vai_para_cronograma();

create or replace function public.cronograma_item_um_por_etapa()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage_id is not null and exists (select 1 from public.cronograma_itens where stage_id = new.stage_id and id <> new.id) then
    new.stage_id := null;
  end if;
  return new;
end $$;

create trigger cronograma_um_por_etapa before insert or update of stage_id on public.cronograma_itens
  for each row execute function public.cronograma_item_um_por_etapa();

create or replace function public.cronograma_vai_para_etapa()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  pessoas uuid[];
begin
  if pg_trigger_depth() > 1 or new.stage_id is null then return null; end if;
  update public.project_stages set
    nome = new.titulo,
    data_inicio = new.data_inicio,
    prazo = new.data_fim,
    horas_previstas = new.horas_previstas,
    status = public.etapa_status_da_situacao(new.situacao, status)
  where id = new.stage_id;
  pessoas := array_prepend(new.user_id, coalesce(new.outros, '{}'));
  delete from public.stage_members where stage_id = new.stage_id and not (user_id = any(pessoas));
  insert into public.stage_members (stage_id, user_id)
  select new.stage_id, u from unnest(pessoas) u on conflict do nothing;
  return null;
end $$;

create trigger cronograma_na_etapa after insert or update of user_id, outros, titulo, data_inicio, data_fim, horas_previstas, situacao, stage_id
  on public.cronograma_itens for each row execute function public.cronograma_vai_para_etapa();

