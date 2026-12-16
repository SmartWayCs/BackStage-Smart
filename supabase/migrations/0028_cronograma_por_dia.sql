alter table public.cronograma_itens rename column semana_inicio to data_inicio;
alter table public.cronograma_itens rename column semana_fim to data_fim;
update public.cronograma_itens set data_fim = data_fim + 4;
