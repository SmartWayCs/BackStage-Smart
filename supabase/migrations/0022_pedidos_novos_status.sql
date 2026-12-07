-- 0022: novos status do pedido. Rodar sozinha, antes da 0023
-- (o Postgres não deixa usar um valor novo de enum na mesma transação em que ele foi criado).

alter type public.pedido_status add value if not exists 'aguardando_info';
alter type public.pedido_status add value if not exists 'resolvido';
alter type public.pedido_status add value if not exists 'cancelado';
