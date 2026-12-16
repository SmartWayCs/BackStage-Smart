alter type public.etapa_status add value if not exists 'a_fazer' after 'planejamento';

create or replace function public.etapa_status_da_situacao(c public.cronograma_situacao, atual public.etapa_status)
returns public.etapa_status language sql immutable as $$
  select case c
    when 'feito' then 'concluido'
    when 'em_andamento' then 'em_andamento'
    when 'adiado' then 'em_pausa'
    else case when atual in ('ideia', 'planejamento', 'a_fazer') then atual else 'a_fazer' end
  end::public.etapa_status
$$;
