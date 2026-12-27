-- Convite da equipe sem e-mail de confirmação (27/12/2026).
-- Cada convite ganha um token secreto que vai no link (?convite=<token>). A função `convite`
-- (Edge Function, chave de serviço) usa convite_info para criar a conta já confirmada.
alter table public.convites add column if not exists token uuid not null default gen_random_uuid();
create unique index if not exists convites_token_key on public.convites (token);

create or replace function public.convite_info(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'email', c.email, 'negocio', n.nome, 'aceito', c.aceito_em is not null,
    'user_id', u.id, 'confirmado', u.email_confirmed_at is not null)
  from public.convites c
  join public.negocios n on n.id = c.negocio_id
  left join auth.users u on lower(u.email) = lower(c.email)
  where c.token = p_token
  limit 1
$$;
revoke all on function public.convite_info(uuid) from public, anon, authenticated;
grant execute on function public.convite_info(uuid) to service_role;
