-- Fase 1 de mensagens, retorno e fidelidade (20/12/2026)
-- Aplicada no Projeto_Agenda como migração "retorno_fidelidade_modelos".

-- 1. Prazo de retorno por serviço (ex.: manutenção do gel volta em 21 dias). Vazio = não pede retorno.
alter table public.servicos
  add column if not exists retorno_dias int check (retorno_dias between 1 and 365);

-- 2. Cartão fidelidade e modelos de mensagem do negócio
alter table public.negocios
  add column if not exists fidelidade_ativa boolean not null default false,
  add column if not exists fidelidade_meta int not null default 10 check (fidelidade_meta between 2 and 50),
  add column if not exists fidelidade_premio text not null default '',
  add column if not exists fidelidade_servicos uuid[] not null default '{}',   -- vazio = todos os serviços contam
  add column if not exists fidelidade_desde date,                               -- só conta atendimentos a partir desta data
  add column if not exists modelos jsonb not null default '{}'::jsonb;         -- {confirmacao, lembrete, retorno, aniversario}

-- 3. Cliente: prêmios já usados e link secreto do cartão digital
alter table public.clientes
  add column if not exists fidelidade_resgates int not null default 0 check (fidelidade_resgates >= 0),
  add column if not exists cartao_token uuid not null default gen_random_uuid();
create unique index if not exists clientes_cartao_token_key on public.clientes (cartao_token);

-- 4. Página pública do cartão (?cartao=token): só o primeiro nome, os selos e o próximo horário.
create or replace function public.cartao_fidelidade(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (
    select c.*, n.nome as n_nome, n.tipo, n.whatsapp, n.slug, n.fuso, n.fidelidade_meta as meta,
           n.fidelidade_premio as premio, n.fidelidade_servicos as srvs, n.fidelidade_desde as desde
    from public.clientes c join public.negocios n on n.id = c.negocio_id
    where c.cartao_token = p_token and n.fidelidade_ativa and n.status_assinatura in ('teste', 'ativa')
  ), t as (
    select count(*)::int as total from public.agendamentos a, c
    where a.cliente_id = c.id and a.status = 'concluido'
      and (cardinality(c.srvs) = 0 or a.servico_id = any (c.srvs))
      and (c.desde is null or (a.inicio at time zone c.fuso)::date >= c.desde)
  )
  select jsonb_build_object(
    'negocio', jsonb_build_object('nome', c.n_nome, 'tipo', c.tipo, 'whatsapp', c.whatsapp, 'slug', c.slug),
    'cliente', split_part(c.nome, ' ', 1),
    'meta', c.meta, 'premio', c.premio, 'total', t.total,
    'selos', t.total % c.meta,
    'disponiveis', greatest(0, t.total / c.meta - c.fidelidade_resgates),
    'servicos', coalesce((select jsonb_agg(s.nome order by s.nome) from public.servicos s
                  where s.id = any (c.srvs) and s.ativo), '[]'::jsonb),
    'proximo', (select to_char(a.inicio at time zone c.fuso, 'YYYY-MM-DD HH24:MI') from public.agendamentos a
                  where a.cliente_id = c.id and a.status = 'marcado' and a.inicio > now() order by a.inicio limit 1))
  from c, t;
$$;
revoke execute on function public.cartao_fidelidade(uuid) from public;
grant execute on function public.cartao_fidelidade(uuid) to anon, authenticated;
