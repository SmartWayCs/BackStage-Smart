alter table public.comments alter column autor_id drop not null;
alter table public.comments drop constraint if exists comments_autor_id_fkey;
alter table public.comments add constraint comments_autor_id_fkey foreign key (autor_id) references public.profiles(id) on delete set null;
