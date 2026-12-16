create type public.cronograma_situacao as enum ('planejado', 'em_andamento', 'feito', 'adiado');

create table public.cronograma_itens (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  titulo          text not null,
  descricao       text,
  project_id      uuid references public.projects(id) on delete set null,
  stage_id        uuid references public.project_stages(id) on delete set null,
  semana_inicio   date not null,
  semana_fim      date not null,
  horas_previstas numeric,
  situacao        public.cronograma_situacao not null default 'planejado',
  criado_por      uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (semana_fim >= semana_inicio)
);

create index cronograma_itens_periodo on public.cronograma_itens (semana_inicio, semana_fim);

create trigger cronograma_itens_touch before update on public.cronograma_itens
  for each row execute function public.touch_updated_at();

alter table public.cronograma_itens enable row level security;

create policy read_all on public.cronograma_itens for select to authenticated using (true);
create policy cron_insert on public.cronograma_itens for insert to authenticated
  with check (public.app_role() = 'admin' or (public.app_role() = 'ti' and user_id = auth.uid()));
create policy cron_update on public.cronograma_itens for update to authenticated
  using (public.app_role() = 'admin' or (public.app_role() = 'ti' and user_id = auth.uid()))
  with check (public.app_role() = 'admin' or (public.app_role() = 'ti' and user_id = auth.uid()));
create policy cron_delete on public.cronograma_itens for delete to authenticated
  using (public.app_role() = 'admin' or (public.app_role() = 'ti' and user_id = auth.uid()));

alter publication supabase_realtime add table public.cronograma_itens;
