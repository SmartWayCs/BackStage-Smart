alter table public.cronograma_itens add column outros uuid[] not null default '{}';

drop policy cron_insert on public.cronograma_itens;
drop policy cron_update on public.cronograma_itens;
drop policy cron_delete on public.cronograma_itens;

create policy cron_insert on public.cronograma_itens for insert to authenticated
  with check (public.app_role() = 'admin' or (public.app_role() = 'ti' and (user_id = auth.uid() or auth.uid() = any(outros))));
create policy cron_update on public.cronograma_itens for update to authenticated
  using (public.app_role() = 'admin' or (public.app_role() = 'ti' and (user_id = auth.uid() or auth.uid() = any(outros))))
  with check (public.app_role() = 'admin' or (public.app_role() = 'ti' and (user_id = auth.uid() or auth.uid() = any(outros))));
create policy cron_delete on public.cronograma_itens for delete to authenticated
  using (public.app_role() = 'admin' or (public.app_role() = 'ti' and (user_id = auth.uid() or auth.uid() = any(outros))));
