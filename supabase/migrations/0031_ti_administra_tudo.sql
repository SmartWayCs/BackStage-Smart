update public.profiles set role = 'ti' where role = 'admin';

create or replace function public.guard_profile_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and public.app_role() <> 'ti' then
    if new.role is distinct from old.role then
      raise exception 'Apenas a TI pode alterar o perfil de acesso';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Apenas a TI pode alterar o e-mail';
    end if;
    if new.must_change_password is distinct from old.must_change_password
       and coalesce(current_setting('app.allow_pw_flag', true), '') <> '1' then
      raise exception 'Operação não permitida';
    end if;
  end if;
  return new;
end $$;

drop policy p_update on public.profiles;
create policy p_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.app_role() = 'ti')
  with check (id = auth.uid() or public.app_role() = 'ti');

drop policy c_insert on public.comments;
drop policy c_update on public.comments;
drop policy c_delete on public.comments;
create policy c_insert on public.comments for insert to authenticated
  with check (autor_id = auth.uid() and public.app_role() = 'ti');
create policy c_update on public.comments for update to authenticated
  using (public.app_role() = 'ti') with check (public.app_role() = 'ti');
create policy c_delete on public.comments for delete to authenticated
  using (public.app_role() = 'ti');

drop policy rc_delete on public.request_comments;
create policy rc_delete on public.request_comments for delete to authenticated
  using (autor_id = auth.uid() or public.app_role() = 'ti');

drop policy tok_read on public.api_tokens;
drop policy tok_insert on public.api_tokens;
drop policy tok_update on public.api_tokens;
drop policy tok_delete on public.api_tokens;
create policy tok_read on public.api_tokens for select to authenticated using (public.app_role() = 'ti');
create policy tok_insert on public.api_tokens for insert to authenticated with check (public.app_role() = 'ti');
create policy tok_update on public.api_tokens for update to authenticated
  using (public.app_role() = 'ti') with check (public.app_role() = 'ti');
create policy tok_delete on public.api_tokens for delete to authenticated using (public.app_role() = 'ti');

drop policy cron_insert on public.cronograma_itens;
drop policy cron_update on public.cronograma_itens;
drop policy cron_delete on public.cronograma_itens;
create policy cron_insert on public.cronograma_itens for insert to authenticated
  with check (public.app_role() = 'ti');
create policy cron_update on public.cronograma_itens for update to authenticated
  using (public.app_role() = 'ti') with check (public.app_role() = 'ti');
create policy cron_delete on public.cronograma_itens for delete to authenticated
  using (public.app_role() = 'ti');
