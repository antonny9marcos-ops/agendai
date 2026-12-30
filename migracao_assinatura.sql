-- Assinatura do Agendaí: 14 dias com tudo liberado e, depois, só continua quem paga.
-- Aplicar depois de migracao_fechar_horarios.sql. NASCE DESLIGADA (assinatura_config.ligada = false):
-- enquanto estiver assim nada muda para ninguém. Para ligar: migracao_assinatura_ligar.sql.
-- Plano completo: docs/planos/assinatura.md
-- Como funciona:
--   acesso_liberado(negocio) é a regra única. Gravar passa por ela (gatilho tg_assinatura nas tabelas).
--   O link da cliente já para sozinho: as funções públicas só atendem status 'teste' ou 'ativa', e
--   atualiza_assinaturas() (relógio de hora em hora) passa o negócio para 'atrasada' quando o prazo acaba.
--   Quem fala com o Asaas é a função "assinatura" (supabase/functions/assinatura); ela usa só as funções service_role daqui.

-- ---------- configuração ----------
create table if not exists public.assinatura_config (
  id boolean primary key default true check (id),
  ligada boolean not null default false,
  tolerancia_dias int not null default 5 check (tolerancia_dias between 0 and 30),
  -- para testar no ambiente de testes do Asaas sem ligar para mais ninguém: vale só para este negócio
  negocio_teste uuid references public.negocios(id) on delete set null
);
insert into public.assinatura_config default values on conflict do nothing;
alter table public.assinatura_config enable row level security;
revoke all on public.assinatura_config from anon, authenticated;

alter table public.planos add column if not exists a_venda boolean not null default true;

-- cortesia = usa sem pagar. Quem já estava no app quando isto foi aplicado entra como cortesia:
-- ninguém é bloqueado sem o dono do Agendaí decidir.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'negocios' and column_name = 'cortesia') then
    alter table public.negocios add column cortesia boolean not null default false;
    update public.negocios set cortesia = true;
  end if;
end $$;

-- ---------- assinatura de cada negócio ----------
create table if not exists public.assinaturas (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  plano_id text not null references public.planos(id),
  forma text not null check (forma in ('pix', 'cartao')),
  cliente_ref text unique,          -- cliente no Asaas (cus_...)
  assinatura_ref text unique,       -- assinatura no Asaas (sub_...); no cartão só chega depois que a pessoa paga
  checkout_ref text,                -- página de cartão aberta por último
  pago_ate date,                    -- até quando está pago (vazio = nunca pagou)
  cancelada_em timestamptz,
  reservado_em timestamptz,         -- dois toques em "Continuar" não criam duas cobranças
  criado_em timestamptz not null default now()
);
alter table public.assinaturas enable row level security;
revoke all on public.assinaturas from anon, authenticated;   -- o app lê por minha_assinatura()

alter table public.pagamentos_assinatura add column if not exists vence date;
alter table public.pagamentos_assinatura add column if not exists fatura_url text;
alter table public.pagamentos_assinatura add column if not exists assinatura_ref text;
create unique index if not exists pagamentos_assinatura_ref_key on public.pagamentos_assinatura (gateway, gateway_ref);
alter table public.pagamentos_assinatura drop constraint if exists pagamentos_assinatura_status_check;
alter table public.pagamentos_assinatura add constraint pagamentos_assinatura_status_check
  check (status in ('pendente', 'pago', 'falhou', 'estornado', 'cancelado'));

-- avisos do Asaas já tratados (o mesmo aviso pode chegar mais de uma vez)
create table if not exists public.assinatura_eventos (
  id text primary key, tipo text not null, resultado text, em timestamptz not null default now()
);
alter table public.assinatura_eventos enable row level security;
revoke all on public.assinatura_eventos from anon, authenticated;

-- ---------- a regra ----------
create or replace function public.assinatura_ligada(p_negocio uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select c.ligada or coalesce(c.negocio_teste = p_negocio, false) from public.assinatura_config c;
$$;
revoke all on function public.assinatura_ligada(uuid) from public, anon, authenticated;

create or replace function public.acesso_liberado(p_negocio uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select not public.assinatura_ligada(n.id) or n.cortesia
        or n.teste_ate >= (now() at time zone n.fuso)::date
        -- quem cancelou usa até o fim do que pagou; quem só atrasou tem os dias de tolerância
        or coalesce(a.pago_ate + case when a.cancelada_em is null then c.tolerancia_dias else 0 end >= (now() at time zone n.fuso)::date, false)
    from public.negocios n cross join public.assinatura_config c
    left join public.assinaturas a on a.negocio_id = n.id
    where n.id = p_negocio), true);   -- negócio que não existe (está sendo apagado) não trava nada
$$;
revoke all on function public.acesso_liberado(uuid) from public, anon, authenticated;

-- Sem acesso, nada novo é gravado, nem pelas telas nem pelas funções do app.
-- Apagar continua permitido (excluir a conta), e o servidor (relógio, avisos do Asaas) não passa por aqui.
create or replace function public.exige_assinatura()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') in ('authenticated', 'anon')
     and coalesce(current_setting('agendai.convite', true), '') <> 'sim'   -- aceitar convite e excluir conta
     -- tirar alguém da equipe continua permitido: quem quer o plano menor precisa caber nele
     and not (tg_table_name = 'profissionais' and tg_op = 'UPDATE' and to_jsonb(new) ->> 'ativo' = 'false' and to_jsonb(new) - 'ativo' = to_jsonb(old) - 'ativo')
     and not public.acesso_liberado(new.negocio_id) then
    raise exception 'O acesso deste negócio está pausado. Para continuar, o administrador precisa assinar um plano.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.exige_assinatura() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['agendamentos', 'clientes', 'servicos', 'profissionais', 'produtos', 'despesas', 'bloqueios',
                           'cursos', 'curso_dias', 'curso_alunos', 'curso_pagamentos', 'curso_despesas', 'convites'] loop
    execute format('drop trigger if exists tg_assinatura on public.%I', t);
    execute format('create trigger tg_assinatura before insert or update on public.%I for each row execute function public.exige_assinatura()', t);
  end loop;
end $$;

-- Plano, teste e cortesia só mudam pelo servidor. Vale também ao criar o negócio:
-- antes dava para criar já com o teste até 2099 chamando o banco direto.
create or replace function public.protege_assinatura()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', 'service_role') = 'service_role' then return new; end if;
  if tg_op = 'INSERT' then
    new.plano_id := 'profissional'; new.status_assinatura := 'teste';
    new.teste_ate := (now() at time zone coalesce(new.fuso, 'America/Sao_Paulo'))::date + 14; new.cortesia := false;
    return new;
  end if;
  if new.plano_id is distinct from old.plano_id
     or new.status_assinatura is distinct from old.status_assinatura
     or new.teste_ate is distinct from old.teste_ate
     or new.cortesia is distinct from old.cortesia
     or new.criado_por is distinct from old.criado_por then
    raise exception 'Plano e assinatura só podem ser alterados pelo pagamento';
  end if;
  return new;
end $$;
drop trigger if exists tg_protege_assinatura on public.negocios;
create trigger tg_protege_assinatura before insert or update on public.negocios
  for each row execute function public.protege_assinatura();

-- Durante o teste tudo é liberado, inclusive a equipe do plano maior
create or replace function public.limite_equipe(p_negocio uuid)
returns int language sql stable security definer set search_path = '' as $$
  select case when public.assinatura_ligada(n.id) and (n.cortesia or n.status_assinatura = 'teste')
    then (select max(x.max_profissionais) from public.planos x where x.a_venda) else p.max_profissionais end
  from public.negocios n join public.planos p on p.id = n.plano_id where n.id = p_negocio;
$$;
revoke all on function public.limite_equipe(uuid) from public, anon, authenticated;
create or replace function public.checa_limite_profissionais()
returns trigger language plpgsql security definer set search_path = '' as $$
declare lim int; atual int;
begin
  if not new.ativo then return new; end if;
  if tg_op = 'UPDATE' and old.ativo then return new; end if;
  lim := public.limite_equipe(new.negocio_id);
  select count(*) into atual from public.profissionais where negocio_id = new.negocio_id and ativo and id <> new.id;
  if atual >= lim then raise exception 'O plano atual permite até % profissional(is)', lim; end if;
  return new;
end $$;

-- ---------- relógio ----------
create or replace function public.atualiza_assinaturas(p_negocio uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.negocios n set status_assinatura = x.novo
  from (select g.id, case when not public.acesso_liberado(g.id) then 'atrasada'
                          when a.pago_ate is not null then 'ativa' else 'teste' end as novo
        from public.negocios g left join public.assinaturas a on a.negocio_id = g.id
        where (p_negocio is null or g.id = p_negocio) and public.assinatura_ligada(g.id)) x
  where n.id = x.id and n.status_assinatura is distinct from x.novo;
end $$;
revoke all on function public.atualiza_assinaturas(uuid) from public, anon, authenticated;
grant execute on function public.atualiza_assinaturas(uuid) to service_role;
select cron.schedule('agendai-assinaturas', '7 * * * *', 'select public.atualiza_assinaturas()');

-- ---------- o que o app mostra ----------
create or replace function public.minha_assinatura(p_negocio uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare n public.negocios; a public.assinaturas; c public.assinatura_config; v_hoje date;
begin
  if not public.is_membro(p_negocio) then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
  select * into c from public.assinatura_config;
  -- a equipe só sabe se está liberado; valores e datas são do administrador
  if not public.is_membro(p_negocio, '{dono}') then
    return jsonb_build_object('ligada', public.assinatura_ligada(p_negocio), 'liberado', public.acesso_liberado(p_negocio));
  end if;
  select * into n from public.negocios where id = p_negocio;
  select * into a from public.assinaturas where negocio_id = p_negocio;
  v_hoje := (now() at time zone n.fuso)::date;
  return jsonb_build_object('ligada', public.assinatura_ligada(p_negocio), 'liberado', public.acesso_liberado(p_negocio), 'cortesia', n.cortesia, 'hoje', v_hoje,
    'plano', n.plano_id, 'teste_ate', n.teste_ate, 'limite', public.limite_equipe(p_negocio), 'tolerancia', c.tolerancia_dias,
    'assinatura', case when a.negocio_id is not null and (a.assinatura_ref is not null or a.pago_ate is not null) then jsonb_build_object(
      'plano', a.plano_id, 'forma', a.forma, 'pago_ate', a.pago_ate, 'cancelada', a.cancelada_em is not null, 'ligada', a.assinatura_ref is not null,
      'fatura', (select jsonb_build_object('valor', p.valor, 'vence', p.vence, 'url', p.fatura_url) from public.pagamentos_assinatura p
                 where p.negocio_id = p_negocio and p.assinatura_ref = a.assinatura_ref and p.status in ('pendente', 'falhou') order by p.vence limit 1)) end,
    'pagamentos', (select coalesce(jsonb_agg(jsonb_build_object('valor', t.valor, 'status', t.status, 'vence', t.vence, 'ate', t.periodo_fim) order by t.vence desc), '[]'::jsonb)
                   from (select * from public.pagamentos_assinatura p where p.negocio_id = p_negocio and p.status in ('pago', 'estornado') order by p.vence desc limit 12) t));
end $$;
revoke all on function public.minha_assinatura(uuid) from public, anon;
grant execute on function public.minha_assinatura(uuid) to authenticated, service_role;

-- ---------- usadas só pela função "assinatura" (service_role) ----------
create or replace function public.assinatura_contexto(p_user uuid, p_negocio uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ligada', public.assinatura_ligada(n.id), 'negocio', n.nome, 'cortesia', n.cortesia, 'plano', n.plano_id, 'liberado', public.acesso_liberado(n.id),
    'hoje', (now() at time zone n.fuso)::date, 'teste_ate', n.teste_ate, 'whatsapp', n.whatsapp,
    'email', (select u.email from auth.users u where u.id = p_user),
    'equipe', (select count(*) from public.profissionais p where p.negocio_id = n.id and p.ativo),
    'planos', (select jsonb_object_agg(p.id, jsonb_build_object('nome', p.nome, 'preco', p.preco_mensal, 'pros', p.max_profissionais)) from public.planos p where p.a_venda and p.preco_mensal > 0),
    'assinatura', (select to_jsonb(a) from public.assinaturas a where a.negocio_id = n.id),
    'fatura', (select p.fatura_url from public.pagamentos_assinatura p join public.assinaturas a on a.negocio_id = p.negocio_id and a.assinatura_ref = p.assinatura_ref
               where p.negocio_id = n.id and p.status in ('pendente', 'falhou') order by p.vence limit 1))
  from public.negocios n
  where n.id = p_negocio and exists (select 1 from public.membros m where m.negocio_id = n.id and m.user_id = p_user and m.papel = 'dono');
$$;

-- grava só os campos mandados; vazio apaga
create or replace function public.assinatura_grava(p_negocio uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.assinaturas (negocio_id, plano_id, forma)
    values (p_negocio, coalesce(p ->> 'plano_id', 'profissional'), coalesce(p ->> 'forma', 'pix')) on conflict (negocio_id) do nothing;
  update public.assinaturas a set
    plano_id = coalesce(p ->> 'plano_id', a.plano_id), forma = coalesce(p ->> 'forma', a.forma),
    cliente_ref = case when p ? 'cliente_ref' then p ->> 'cliente_ref' else a.cliente_ref end,
    assinatura_ref = case when p ? 'assinatura_ref' then p ->> 'assinatura_ref' else a.assinatura_ref end,
    checkout_ref = case when p ? 'checkout_ref' then p ->> 'checkout_ref' else a.checkout_ref end,
    cancelada_em = case when p ? 'cancelada' then case when (p ->> 'cancelada')::boolean then coalesce(a.cancelada_em, now()) end else a.cancelada_em end
    , reservado_em = case when coalesce((p ->> 'solta')::boolean, false) then null else a.reservado_em end
  where a.negocio_id = p_negocio;
  -- troca de plano de quem já paga vale na hora; quem ainda não pagou só muda quando o pagamento entrar
  if coalesce((p ->> 'troca')::boolean, false) then
    update public.negocios n set plano_id = a.plano_id from public.assinaturas a
      where n.id = p_negocio and a.negocio_id = n.id and a.pago_ate is not null;
  end if;
  perform public.atualiza_assinaturas(p_negocio);
end $$;

create or replace function public.assinatura_reserva(p_negocio uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.assinaturas (negocio_id, plano_id, forma) values (p_negocio, 'profissional', 'pix') on conflict (negocio_id) do nothing;
  update public.assinaturas set reservado_em = now() where negocio_id = p_negocio and (reservado_em is null or reservado_em < now() - interval '90 seconds');
  return found;
end $$;

-- Aviso do Asaas. Devolve o que foi feito, só para o registro.
create or replace function public.assinatura_evento(p_id text, p_tipo text, p jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare a public.assinaturas; v_sub text; v_st text; v_vence date; v_ant text; v_res text := 'ok'; v_nova boolean;
begin
  insert into public.assinatura_eventos (id, tipo) values (p_id, p_tipo) on conflict do nothing;
  if not found then return 'repetido'; end if;

  select * into a from public.assinaturas where cliente_ref = p ->> 'customer' for update;
  -- no cartão, a assinatura nasce no Asaas depois que a pessoa paga: o primeiro aviso dela é que a liga ao negócio.
  -- Aviso atrasado de uma assinatura antiga (já tem cobrança guardada aqui) não conta.
  v_sub := case when p_tipo like 'SUBSCRIPTION_%' then p ->> 'id' else p ->> 'subscription' end;
  v_nova := a.assinatura_ref is null and a.forma = 'cartao' and v_sub is not null
    and p_tipo in ('SUBSCRIPTION_CREATED', 'PAYMENT_CREATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED')
    and not exists (select 1 from public.pagamentos_assinatura x where x.negocio_id = a.negocio_id and x.assinatura_ref = v_sub);
  if a.negocio_id is null then v_res := 'cliente desconhecido';

  elsif p_tipo like 'SUBSCRIPTION_%' then
    if v_nova then
      update public.assinaturas set assinatura_ref = v_sub, cancelada_em = null where negocio_id = a.negocio_id;
    elsif p_tipo in ('SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED') and a.assinatura_ref = v_sub then
      update public.assinaturas set cancelada_em = coalesce(cancelada_em, now()) where negocio_id = a.negocio_id;
    else v_res := 'sem efeito'; end if;

  elsif p_tipo like 'PAYMENT_%' and p ->> 'subscription' is not null then
    v_vence := (p ->> 'dueDate')::date;
    v_st := case
      when p_tipo in ('PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED') then 'pago'
      when p_tipo in ('PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED') then 'estornado'
      when p_tipo = 'PAYMENT_DELETED' then 'cancelado'
      when p_tipo in ('PAYMENT_OVERDUE', 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_REPROVED_BY_RISK_ANALYSIS') then 'falhou'
      when p_tipo in ('PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_RESTORED') then 'pendente' end;
    if v_st is null then v_res := 'sem efeito';
    else
      if v_nova then
        update public.assinaturas set assinatura_ref = v_sub, cancelada_em = null where negocio_id = a.negocio_id;
      elsif a.assinatura_ref is distinct from v_sub then v_res := 'outra assinatura'; end if;
      select status into v_ant from public.pagamentos_assinatura where gateway = 'asaas' and gateway_ref = p ->> 'id';
      -- avisos fora de ordem: "criada", "alterada" ou "vencida" não desfazem um pagamento que já entrou
      if v_ant in ('pago', 'estornado') and v_st in ('pendente', 'falhou', 'cancelado') then v_st := v_ant; end if;
      if v_ant = 'estornado' then v_st := v_ant; end if;
      insert into public.pagamentos_assinatura (negocio_id, plano_id, valor, status, gateway, gateway_ref, assinatura_ref, vence, fatura_url, periodo_inicio, periodo_fim)
      values (a.negocio_id, a.plano_id, coalesce((p ->> 'value')::numeric, 0), v_st, 'asaas', p ->> 'id', v_sub, v_vence, p ->> 'invoiceUrl', v_vence, (v_vence + interval '1 month')::date)
      on conflict (gateway, gateway_ref) do update set status = excluded.status, valor = excluded.valor, vence = excluded.vence,
        fatura_url = coalesce(excluded.fatura_url, public.pagamentos_assinatura.fatura_url), periodo_inicio = excluded.periodo_inicio, periodo_fim = excluded.periodo_fim;
      update public.assinaturas set pago_ate = (select max(periodo_fim) from public.pagamentos_assinatura where negocio_id = a.negocio_id and status = 'pago')
        where negocio_id = a.negocio_id;
      if v_st = 'pago' and v_ant is distinct from 'pago' then
        update public.negocios set plano_id = a.plano_id where id = a.negocio_id;
      end if;
    end if;
  else v_res := 'sem efeito'; end if;

  if a.negocio_id is not null then perform public.atualiza_assinaturas(a.negocio_id); end if;
  update public.assinatura_eventos set resultado = v_res where id = p_id;
  return v_res;
end $$;

do $$ declare f text; begin
  foreach f in array array['assinatura_contexto(uuid, uuid)', 'assinatura_grava(uuid, jsonb)', 'assinatura_reserva(uuid)', 'assinatura_evento(text, text, jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

-- Excluir a conta com a assinatura valendo deixaria a cobrança rodando no Asaas: o app cancela antes,
-- e o banco confere se isso aconteceu.
create or replace function public.excluir_minha_conta()
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_negs uuid[]; v_pros uuid[];
begin
  if v_uid is null then raise exception 'Você não está conectado' using errcode = '42501'; end if;

  -- a senha precisa ter sido digitada nos últimos 10 minutos (o app pede de novo na janela)
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) x
    where x ->> 'method' = 'password'
      and to_timestamp((x ->> 'timestamp')::double precision) > now() - interval '10 minutes'
  ) then
    raise exception 'Por segurança, digite a sua senha de novo para excluir a conta';
  end if;

  select array_agg(negocio_id) into v_negs from public.membros where user_id = v_uid and papel = 'dono';
  if v_negs is not null then
    if exists (select 1 from public.assinaturas where negocio_id = any (v_negs) and assinatura_ref is not null and cancelada_em is null) then
      raise exception 'Cancele a assinatura antes de excluir a conta';
    end if;
    -- os agendamentos saem primeiro porque seguram serviços e profissionais
    delete from public.agendamentos where negocio_id = any (v_negs);
    delete from public.negocios where id = any (v_negs);
  end if;

  -- negócios de outras pessoas: solta o login e apaga o convite, sem mexer no histórico
  select array_agg(id) into v_pros from public.profissionais where user_id = v_uid;
  if v_pros is not null then
    delete from public.convites where profissional_id = any (v_pros);
    perform set_config('agendai.convite', 'sim', true);
    update public.profissionais set user_id = null where id = any (v_pros);
    perform set_config('agendai.convite', '', true);
  end if;

  delete from auth.users where id = v_uid;
end $$;
