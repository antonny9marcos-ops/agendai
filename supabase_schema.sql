-- =====================================================================
-- Agendaí: estrutura do banco de dados (Supabase / Postgres)
-- Como usar: Supabase > seu projeto > SQL Editor > New query > cole tudo > Run
-- Multi-negócio: cada negócio só enxerga os próprios dados (Row Level Security).
-- =====================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------- Tipos ----------
create type public.papel_membro as enum ('dono', 'admin', 'profissional');
create type public.status_agendamento as enum ('marcado', 'concluido', 'falta', 'cancelado');
create type public.tipo_despesa as enum ('fixa', 'variavel');

-- ---------- Planos de assinatura ----------
create table public.planos (
  id text primary key,
  nome text not null,
  preco_mensal numeric(10,2) not null default 0,
  max_profissionais int not null,
  max_agendamentos_mes int          -- null = ilimitado
);
insert into public.planos (id, nome, preco_mensal, max_profissionais, max_agendamentos_mes) values
  ('essencial',    'Essencial',    0,     1,  50),
  ('profissional', 'Profissional', 39.90, 3,  null),
  ('equipe',       'Equipe',       89.90, 10, null);

-- ---------- Negócios (cada assinante) ----------
create table public.negocios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'outros'
    check (tipo in ('beleza','barbearia','saude','pet','fitness','aulas','auto','outros')),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),   -- usado no link público
  whatsapp text,
  abre time not null default '08:00',
  fecha time not null default '19:00',
  intervalo_min int not null default 30 check (intervalo_min between 5 and 120),
  dias_atendimento int[] not null default '{1,2,3,4,5,6}',       -- 0 = domingo
  fuso text not null default 'America/Sao_Paulo',
  meta_mensal numeric(12,2) not null default 0,
  plano_id text not null default 'profissional' references public.planos(id),
  status_assinatura text not null default 'teste'
    check (status_assinatura in ('teste','ativa','atrasada','cancelada')),
  teste_ate date not null default (current_date + 14),
  criado_por uuid not null default auth.uid() references auth.users(id),
  criado_em timestamptz not null default now(),
  check (fecha > abre)
);

-- Quem tem acesso a cada negócio (dono, admin, profissional)
create table public.membros (
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel public.papel_membro not null default 'profissional',
  primary key (negocio_id, user_id)
);
create index on public.membros (user_id);

-- ---------- Cadastros ----------
create table public.profissionais (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nome text not null,
  comissao numeric(5,2) not null default 0 check (comissao between 0 and 100),
  user_id uuid references auth.users(id) on delete set null,   -- se o profissional tiver login
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index on public.profissionais (negocio_id);

create table public.servicos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nome text not null,
  duracao_min int not null check (duracao_min >= 5),
  preco numeric(10,2) not null default 0 check (preco >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index on public.servicos (negocio_id);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nome text not null,
  telefone text,                       -- só dígitos, ex.: 11999990000
  nascimento date,
  ficha text,                          -- anamnese / ficha do pet / avaliação física...
  notas text,
  criado_em timestamptz not null default now(),
  unique (negocio_id, telefone)
);
create index on public.clientes (negocio_id, nome);

-- ---------- Agendamentos ----------
create table public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  servico_id uuid not null references public.servicos(id) on delete restrict,
  profissional_id uuid not null references public.profissionais(id) on delete restrict,
  inicio timestamptz not null,
  fim timestamptz not null,            -- preenchido automaticamente pela duração do serviço
  status public.status_agendamento not null default 'marcado',
  valor numeric(10,2) not null default 0,   -- preço no momento do agendamento
  pago boolean not null default false,
  multa numeric(10,2) not null default 0,
  multa_paga boolean not null default false,
  origem text not null default 'painel' check (origem in ('painel','link')),
  criado_em timestamptz not null default now(),
  check (fim > inicio),
  -- O banco impede dois horários sobrepostos para o mesmo profissional
  constraint sem_conflito exclude using gist (
    profissional_id with =, tstzrange(inicio, fim) with &&
  ) where (status <> 'cancelado')
);
create index on public.agendamentos (negocio_id, inicio);
create index on public.agendamentos (cliente_id);

-- ---------- Financeiro ----------
create table public.despesas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  descricao text not null,
  valor numeric(12,2) not null check (valor >= 0),
  data date not null default current_date,
  tipo public.tipo_despesa not null default 'variavel',   -- fixa = repete todo mês a partir da data
  criado_em timestamptz not null default now()
);
create index on public.despesas (negocio_id, data);

-- Pagamentos da assinatura (gravados só pelo servidor, via webhook do gateway)
create table public.pagamentos_assinatura (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  plano_id text not null references public.planos(id),
  valor numeric(10,2) not null,
  status text not null check (status in ('pendente','pago','falhou','estornado')),
  gateway text,                        -- stripe, mercadopago, asaas...
  gateway_ref text,
  periodo_inicio date,
  periodo_fim date,
  criado_em timestamptz not null default now()
);
create index on public.pagamentos_assinatura (negocio_id);

-- =====================================================================
-- Funções auxiliares e regras
-- =====================================================================

-- O usuário logado é membro deste negócio (opcionalmente com certos papéis)?
create or replace function public.is_membro(p_negocio uuid, p_papeis public.papel_membro[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membros m
    where m.negocio_id = p_negocio and m.user_id = auth.uid()
      and (p_papeis is null or m.papel = any (p_papeis))
  );
$$;

-- Quem cria o negócio vira dono automaticamente
create or replace function public.novo_negocio_dono()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.membros (negocio_id, user_id, papel) values (new.id, new.criado_por, 'dono');
  return new;
end $$;
create trigger tg_novo_negocio_dono after insert on public.negocios
  for each row execute function public.novo_negocio_dono();

-- Plano e assinatura só mudam pelo servidor (webhook de pagamento), não pelo app
create or replace function public.protege_assinatura()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', 'service_role') <> 'service_role'
     and (new.plano_id is distinct from old.plano_id
          or new.status_assinatura is distinct from old.status_assinatura
          or new.teste_ate is distinct from old.teste_ate
          or new.criado_por is distinct from old.criado_por) then
    raise exception 'Plano e assinatura só podem ser alterados pelo pagamento';
  end if;
  return new;
end $$;
create trigger tg_protege_assinatura before update on public.negocios
  for each row execute function public.protege_assinatura();

-- Limite de profissionais por plano
create or replace function public.checa_limite_profissionais()
returns trigger language plpgsql security definer set search_path = '' as $$
declare lim int; atual int;
begin
  if not new.ativo then return new; end if;
  if tg_op = 'UPDATE' and old.ativo then return new; end if;
  select p.max_profissionais into lim
    from public.negocios n join public.planos p on p.id = n.plano_id where n.id = new.negocio_id;
  select count(*) into atual from public.profissionais
    where negocio_id = new.negocio_id and ativo and id <> new.id;
  if atual >= lim then
    raise exception 'O plano atual permite até % profissional(is)', lim;
  end if;
  return new;
end $$;
create trigger tg_limite_profissionais before insert or update of ativo on public.profissionais
  for each row execute function public.checa_limite_profissionais();

-- Agendamento: confere se tudo é do mesmo negócio, calcula fim e valor, aplica limite do plano
create or replace function public.prepara_agendamento()
returns trigger language plpgsql security definer set search_path = '' as $$
declare dur int; prc numeric; lim int; qtd int; fz text;
begin
  select duracao_min, preco into dur, prc from public.servicos
    where id = new.servico_id and negocio_id = new.negocio_id;
  if dur is null then raise exception 'Serviço não pertence a este negócio'; end if;
  if not exists (select 1 from public.profissionais where id = new.profissional_id and negocio_id = new.negocio_id) then
    raise exception 'Profissional não pertence a este negócio';
  end if;
  if not exists (select 1 from public.clientes where id = new.cliente_id and negocio_id = new.negocio_id) then
    raise exception 'Cliente não pertence a este negócio';
  end if;

  if tg_op = 'INSERT' or new.servico_id is distinct from old.servico_id or new.inicio is distinct from old.inicio then
    new.fim := new.inicio + make_interval(mins => dur);
  end if;
  if tg_op = 'INSERT' and coalesce(new.valor, 0) = 0 then new.valor := prc; end if;

  if tg_op = 'INSERT' then
    select p.max_agendamentos_mes, n.fuso into lim, fz
      from public.negocios n join public.planos p on p.id = n.plano_id where n.id = new.negocio_id;
    if lim is not null then
      select count(*) into qtd from public.agendamentos
        where negocio_id = new.negocio_id
          and date_trunc('month', inicio at time zone fz) = date_trunc('month', new.inicio at time zone fz);
      if qtd >= lim then
        raise exception 'Limite de % agendamentos por mês do plano atingido', lim;
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger tg_prepara_agendamento before insert or update on public.agendamentos
  for each row execute function public.prepara_agendamento();

-- =====================================================================
-- Segurança: Row Level Security (cada negócio vê só o que é seu)
-- =====================================================================
alter table public.planos enable row level security;
alter table public.negocios enable row level security;
alter table public.membros enable row level security;
alter table public.profissionais enable row level security;
alter table public.servicos enable row level security;
alter table public.clientes enable row level security;
alter table public.agendamentos enable row level security;
alter table public.despesas enable row level security;
alter table public.pagamentos_assinatura enable row level security;

create policy "planos visíveis a todos" on public.planos for select to anon, authenticated using (true);

create policy "ver meus negócios" on public.negocios for select to authenticated
  using (public.is_membro(id));
create policy "criar negócio" on public.negocios for insert to authenticated
  with check (criado_por = auth.uid());
create policy "editar negócio" on public.negocios for update to authenticated
  using (public.is_membro(id, '{dono,admin}')) with check (public.is_membro(id, '{dono,admin}'));
create policy "apagar negócio" on public.negocios for delete to authenticated
  using (public.is_membro(id, '{dono}'));

create policy "ver equipe com acesso" on public.membros for select to authenticated
  using (public.is_membro(negocio_id));
create policy "dono gerencia acessos" on public.membros for all to authenticated
  using (public.is_membro(negocio_id, '{dono}')) with check (public.is_membro(negocio_id, '{dono}'));

create policy "membros: profissionais" on public.profissionais for all to authenticated
  using (public.is_membro(negocio_id)) with check (public.is_membro(negocio_id, '{dono,admin}'));
create policy "membros: servicos" on public.servicos for all to authenticated
  using (public.is_membro(negocio_id)) with check (public.is_membro(negocio_id, '{dono,admin}'));
create policy "membros: clientes" on public.clientes for all to authenticated
  using (public.is_membro(negocio_id)) with check (public.is_membro(negocio_id));
create policy "membros: agendamentos" on public.agendamentos for all to authenticated
  using (public.is_membro(negocio_id)) with check (public.is_membro(negocio_id));
create policy "dono e admin: despesas" on public.despesas for all to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}')) with check (public.is_membro(negocio_id, '{dono,admin}'));
create policy "dono vê pagamentos" on public.pagamentos_assinatura for select to authenticated
  using (public.is_membro(negocio_id, '{dono}'));

-- =====================================================================
-- Link público de agendamento (cliente sem login)
-- O visitante não lê as tabelas: só chama estas 3 funções.
-- =====================================================================

-- Dados da página: nome do negócio, serviços e profissionais
create or replace function public.pagina_publica(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'negocio', jsonb_build_object('nome', n.nome, 'tipo', n.tipo, 'abre', n.abre, 'fecha', n.fecha,
                                  'dias_atendimento', n.dias_atendimento),
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome,
                  'duracao_min', s.duracao_min, 'preco', s.preco) order by s.nome)
                from public.servicos s where s.negocio_id = n.id and s.ativo), '[]'::jsonb),
    'profissionais', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome) order by p.nome)
                from public.profissionais p where p.negocio_id = n.id and p.ativo), '[]'::jsonb))
  from public.negocios n
  where n.slug = p_slug and n.status_assinatura in ('teste', 'ativa');
$$;

-- Horários livres de um dia para um serviço (e, se quiser, um profissional)
create or replace function public.horarios_livres(p_slug text, p_servico uuid, p_dia date, p_profissional uuid default null)
returns table (horario time, profissional_id uuid)
language sql stable security definer set search_path = '' as $$
  with n as (
    select * from public.negocios where slug = p_slug and status_assinatura in ('teste', 'ativa')
  ), s as (
    select sv.duracao_min from public.servicos sv join n on sv.negocio_id = n.id
    where sv.id = p_servico and sv.ativo
  ), pr as (
    select p.id from public.profissionais p join n on p.negocio_id = n.id
    where p.ativo and (p_profissional is null or p.id = p_profissional)
  ), grade as (
    select g as ini from n, s,
      generate_series(p_dia + n.abre, p_dia + n.fecha - make_interval(mins => s.duracao_min),
                      make_interval(mins => n.intervalo_min)) g
    where extract(dow from p_dia)::int = any (n.dias_atendimento)
  )
  select g.ini::time, pr.id
  from grade g cross join pr cross join n cross join s
  where (g.ini at time zone n.fuso) > now()
    and not exists (
      select 1 from public.agendamentos a
      where a.profissional_id = pr.id and a.status <> 'cancelado'
        and tstzrange(a.inicio, a.fim) && tstzrange(g.ini at time zone n.fuso,
                                                    (g.ini + make_interval(mins => s.duracao_min)) at time zone n.fuso))
  order by 1, 2;
$$;

-- Confirma o agendamento feito pelo link (cria o cliente pelo telefone se for novo)
create or replace function public.agendar_publico(
  p_slug text, p_servico uuid, p_dia date, p_horario time,
  p_nome text, p_telefone text, p_profissional uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_neg public.negocios; v_tel text; v_pro uuid; v_cli uuid; v_ag uuid; v_ini timestamptz;
begin
  select * into v_neg from public.negocios where slug = p_slug and status_assinatura in ('teste', 'ativa');
  if v_neg.id is null then raise exception 'Negócio não encontrado'; end if;

  v_tel := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  if length(v_tel) < 10 or length(v_tel) > 13 then raise exception 'Telefone inválido'; end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe seu nome'; end if;

  select h.profissional_id into v_pro
    from public.horarios_livres(p_slug, p_servico, p_dia, p_profissional) h
    where h.horario = p_horario limit 1;
  if v_pro is null then raise exception 'Esse horário não está mais disponível'; end if;

  insert into public.clientes (negocio_id, nome, telefone)
    values (v_neg.id, left(trim(p_nome), 120), v_tel)
    on conflict (negocio_id, telefone) do update set telefone = excluded.telefone
    returning id into v_cli;

  v_ini := (p_dia + p_horario) at time zone v_neg.fuso;
  begin
    insert into public.agendamentos (negocio_id, cliente_id, servico_id, profissional_id, inicio, fim, origem)
      values (v_neg.id, v_cli, p_servico, v_pro, v_ini, v_ini + interval '1 minute', 'link')
      returning id into v_ag;
  exception when exclusion_violation then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.';
  end;

  return jsonb_build_object('agendamento_id', v_ag, 'inicio', v_ini,
    'profissional', (select nome from public.profissionais where id = v_pro));
end $$;

-- Permissões das funções
revoke execute on function public.pagina_publica(text) from public;
revoke execute on function public.horarios_livres(text, uuid, date, uuid) from public;
revoke execute on function public.agendar_publico(text, uuid, date, time, text, text, uuid) from public;
grant execute on function public.pagina_publica(text) to anon, authenticated;
grant execute on function public.horarios_livres(text, uuid, date, uuid) to anon, authenticated;
grant execute on function public.agendar_publico(text, uuid, date, time, text, text, uuid) to anon, authenticated;

-- Funções internas fechadas para a API (aplicado depois da checagem de segurança)
revoke execute on function public.novo_negocio_dono() from public, anon, authenticated;
revoke execute on function public.checa_limite_profissionais() from public, anon, authenticated;
revoke execute on function public.prepara_agendamento() from public, anon, authenticated;
revoke execute on function public.is_membro(uuid, public.papel_membro[]) from public, anon;
grant execute on function public.is_membro(uuid, public.papel_membro[]) to authenticated;
