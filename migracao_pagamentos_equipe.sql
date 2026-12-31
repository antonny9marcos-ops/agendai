-- Pagamentos da equipe (pedido do usuário por voz em 31/12/2026): ele acerta com as profissionais toda semana
-- e quer registrar "já paguei" para a conta recomeçar, sem perder o ganho geral.
-- Cada pagamento guarda os atendimentos que entraram nele: comanda fechada depois do acerto cai no próximo,
-- e o mesmo atendimento nunca é pago duas vezes. Só o administrador vê e grava.
create table public.equipe_pagamentos (
  id uuid primary key,   -- escolhido no app: repetir o pedido (internet caindo) não cria dois pagamentos
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  profissional_id uuid not null references public.profissionais(id) on delete cascade,
  valor numeric(12,2) not null check (valor > 0 and valor <= 999999),
  forma text not null default 'pix' check (forma in ('pix', 'dinheiro', 'debito', 'credito', 'outro')),
  data date not null,
  criado_em timestamptz not null default now()
);
create index equipe_pagamentos_negocio_idx on public.equipe_pagamentos (negocio_id, data);
create index equipe_pagamentos_profissional_idx on public.equipe_pagamentos (profissional_id);

create table public.equipe_pagamento_itens (
  agendamento_id uuid not null,   -- sem ligação com agendamentos: excluir a cliente não apaga o que já foi pago
  profissional_id uuid not null,
  pagamento_id uuid not null references public.equipe_pagamentos(id) on delete cascade,
  negocio_id uuid not null,
  pct numeric(5,2) not null check (pct between 0 and 100),       -- a porcentagem do dia do acerto
  ganho numeric(12,2) not null check (ganho between 0 and 999999),
  primary key (agendamento_id, profissional_id)
);
create index equipe_pagamento_itens_pagamento_idx on public.equipe_pagamento_itens (pagamento_id);
create index equipe_pagamento_itens_negocio_idx on public.equipe_pagamento_itens (negocio_id);

alter table public.equipe_pagamentos enable row level security;
alter table public.equipe_pagamento_itens enable row level security;
revoke all on public.equipe_pagamentos, public.equipe_pagamento_itens from public, anon, authenticated;
grant select, delete on public.equipe_pagamentos to authenticated;   -- gravar só pela função; excluir devolve o valor para "a pagar"
grant select on public.equipe_pagamento_itens to authenticated;
create policy "equipe_pagamentos: administrador" on public.equipe_pagamentos for all to authenticated
  using ((select public.is_membro(negocio_id, '{dono}'))) with check ((select public.is_membro(negocio_id, '{dono}')));
create policy "equipe_pagamento_itens: administrador" on public.equipe_pagamento_itens for select to authenticated
  using ((select public.is_membro(negocio_id, '{dono}')));
create trigger tg_assinatura before insert or update on public.equipe_pagamentos for each row execute function public.exige_assinatura();

-- p_itens: [{"id": agendamento, "pct": 60, "ganho": 90.00}]; vazio = só o que sobrou de antes ou um adiantamento
create function public.pagar_equipe(p_id uuid, p_profissional uuid, p_valor numeric, p_forma text, p_data date, p_itens jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_neg uuid; v_hoje date; v_n int;
begin
  select p.negocio_id, (now() at time zone n.fuso)::date into v_neg, v_hoje
    from public.profissionais p join public.negocios n on n.id = p.negocio_id where p.id = p_profissional;
  if v_neg is null or not public.is_membro(v_neg, array['dono']::public.papel_membro[]) then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_profissional::text, 43));
  if exists (select 1 from public.equipe_pagamentos where id = p_id and profissional_id = p_profissional) then return p_id; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor pago'; end if;
  if p_data is null or p_data > v_hoje then raise exception 'O dia do pagamento não pode ser depois de hoje'; end if;
  if jsonb_typeof(p_itens) is distinct from 'array' then raise exception 'Atualize o app e tente de novo'; end if;
  v_n := jsonb_array_length(p_itens);
  if exists (select 1 from public.equipe_pagamento_itens i join jsonb_array_elements(p_itens) x on i.agendamento_id = (x ->> 'id')::uuid where i.profissional_id = p_profissional) then
    raise exception 'Um destes atendimentos já entrou em outro pagamento. Atualize a tela e confira o valor.';
  end if;
  if v_n <> (select count(distinct a.id) from jsonb_array_elements(p_itens) x join public.agendamentos a on a.id = (x ->> 'id')::uuid
              where a.negocio_id = v_neg and a.profissional_id = p_profissional and a.status = 'concluido' and a.pago) then
    raise exception 'Um destes atendimentos mudou. Atualize a tela e confira o valor.';
  end if;
  insert into public.equipe_pagamentos (id, negocio_id, profissional_id, valor, forma, data) values (p_id, v_neg, p_profissional, p_valor, p_forma, p_data);
  insert into public.equipe_pagamento_itens (agendamento_id, profissional_id, pagamento_id, negocio_id, pct, ganho)
    select (x ->> 'id')::uuid, p_profissional, p_id, v_neg, (x ->> 'pct')::numeric, (x ->> 'ganho')::numeric from jsonb_array_elements(p_itens) x;
  return p_id;
end $$;
revoke all on function public.pagar_equipe(uuid, uuid, numeric, text, date, jsonb) from public, anon;
grant execute on function public.pagar_equipe(uuid, uuid, numeric, text, date, jsonb) to authenticated;
