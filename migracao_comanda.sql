-- Comanda em aberto, produtos, pagamento em partes, gorjeta e caixa do dia (22/12/2026)
-- Rodar uma vez no SQL Editor do Supabase (ou como migração "comanda").

-- 1) Comanda dentro do próprio atendimento
--    Comanda aberta = status 'concluido' e pago = false. Fechada = pago = true.
alter table public.agendamentos
  add column if not exists itens jsonb not null default '[]'::jsonb,        -- extras: [{tipo:'servico'|'produto'|'outro', ref, nome, valor, qtd}]
  add column if not exists desconto numeric(10,2) not null default 0,
  add column if not exists gorjeta numeric(10,2) not null default 0,        -- vai 100% para o profissional, fora do faturamento
  add column if not exists pagamentos jsonb not null default '[]'::jsonb,   -- [{forma:'pix'|'dinheiro'|'debito'|'credito'|'outro', valor, em}]
  add column if not exists pago_em timestamptz;

alter table public.agendamentos drop constraint if exists agendamentos_comanda_check;
alter table public.agendamentos add constraint agendamentos_comanda_check check (
  jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 60
  and jsonb_typeof(pagamentos) = 'array' and jsonb_array_length(pagamentos) <= 20
  and desconto >= 0 and gorjeta >= 0
);

-- atendimento aberto no balcão, sem horário marcado
alter table public.agendamentos drop constraint if exists agendamentos_origem_check;
alter table public.agendamentos add constraint agendamentos_origem_check check (origem = any (array['painel', 'link', 'balcao']));

-- caixa do dia procura pela data do pagamento
create index if not exists agendamentos_pago_em_idx on public.agendamentos (negocio_id, pago_em) where pago_em is not null;

-- 2) Produtos vendidos na comanda (shampoo, esmalte, ração...)
create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  preco numeric(10,2) not null default 0 check (preco >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index if not exists produtos_negocio_idx on public.produtos (negocio_id);
alter table public.produtos enable row level security;

drop policy if exists "produtos: ver" on public.produtos;
create policy "produtos: ver" on public.produtos for select to authenticated
  using ((select public.is_membro(negocio_id)));
drop policy if exists "produtos: criar" on public.produtos;
create policy "produtos: criar" on public.produtos for insert to authenticated
  with check ((select public.is_membro(negocio_id, '{dono,admin}')));
drop policy if exists "produtos: mudar" on public.produtos;
create policy "produtos: mudar" on public.produtos for update to authenticated
  using ((select public.is_membro(negocio_id, '{dono,admin}')))
  with check ((select public.is_membro(negocio_id, '{dono,admin}')));
drop policy if exists "produtos: apagar" on public.produtos;
create policy "produtos: apagar" on public.produtos for delete to authenticated
  using ((select public.is_membro(negocio_id, '{dono,admin}')));

grant select, insert, update, delete on public.produtos to authenticated;
