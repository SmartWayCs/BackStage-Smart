-- 0026: roda os lembretes de prazo todo dia às 8h (11h UTC). Opcional: sem ela os lembretes
-- saem quando alguém abre o BackStage. Rodar separada da 0025: se o pg_cron falhar, a 0025 continua valendo.

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('lembretes-prazo', '0 11 * * *', 'select public.gerar_lembretes_prazo()');
