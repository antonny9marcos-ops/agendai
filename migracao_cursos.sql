-- Cursos (29/12/2026, pedido da usuária do salão). Aplicar depois de migracao_atendimento_sem_marcar.sql.
-- O curso fecha a agenda de atendimento de quem ministra, e o dinheiro dele fica em tabelas próprias:
-- nada daqui entra no Financeiro nem no Painel dos atendimentos.
-- Só o administrador vê os cursos. O funcionário que ministra vê na agenda só o nome e o horário.
create table public.cursos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  profissional_id uuid not null references public.profissionais(id) on delete cascade,   -- quem ministra
  nome text not null check (length(trim(nome)) between 2 and 80),
  valor numeric(12,2) not null default 0 check (valor between 0 and 999999),              -- preço por aluno
  vagas int check (vagas between 1 and 999),                                              -- vazio = sem limite
  lugar text not null default '' check (length(lugar) <= 120),
  status text not null default 'ativo' check (status in ('ativo', 'cancelado')),
  criado_em timestamptz not null default now(),
  unique (id, negocio_id)
);
create index cursos_negocio_idx on public.cursos (negocio_id);
create index cursos_profissional_idx on public.cursos (profissional_id);

create table public.curso_dias (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null,
  negocio_id uuid not null,
  profissional_id uuid not null references public.profissionais(id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz not null,
  ativo boolean not null default true,   -- falso quando o curso é cancelado: a agenda abre de novo
  check (fim > inicio),
  foreign key (curso_id, negocio_id) references public.cursos (id, negocio_id) on delete cascade,
  constraint curso_dias_sem_conflito exclude using gist (profissional_id with =, tstzrange(inicio, fim) with &&) where (ativo)
);
create index curso_dias_curso_idx on public.curso_dias (curso_id, negocio_id);

create table public.curso_alunos (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null,
  negocio_id uuid not null,
  nome text not null check (length(trim(nome)) between 2 and 120),
  telefone text check (telefone ~ '^\d{8,15}$'),
  valor numeric(12,2) not null default 0 check (valor between 0 and 999999),   -- o combinado com este aluno
  criado_em timestamptz not null default now(),
  unique (id, curso_id, negocio_id),
  foreign key (curso_id, negocio_id) references public.cursos (id, negocio_id) on delete cascade
);
create index curso_alunos_curso_idx on public.curso_alunos (curso_id, negocio_id);

create table public.curso_pagamentos (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null,
  curso_id uuid not null,
  negocio_id uuid not null,
  valor numeric(12,2) not null check (valor > 0 and valor <= 999999),
  forma text not null default 'pix' check (forma in ('pix', 'dinheiro', 'debito', 'credito', 'outro')),
  data date not null default current_date,
  criado_em timestamptz not null default now(),
  foreign key (negocio_id) references public.negocios (id) on delete cascade,
  -- sem "on delete cascade": aluno com pagamento não some do financeiro sem querer.
  -- conferido só no fim, para excluir a conta inteira continuar funcionando
  foreign key (aluno_id, curso_id, negocio_id) references public.curso_alunos (id, curso_id, negocio_id) deferrable initially deferred
);
create index curso_pagamentos_aluno_idx on public.curso_pagamentos (aluno_id, curso_id, negocio_id);
create index curso_pagamentos_negocio_idx on public.curso_pagamentos (negocio_id, data);

create table public.curso_despesas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  curso_id uuid,   -- vazio = despesa dos cursos em geral (divulgação, por exemplo)
  descricao text not null check (length(trim(descricao)) between 1 and 120),
  valor numeric(12,2) not null check (valor > 0 and valor <= 999999),
  data date not null default current_date,
  criado_em timestamptz not null default now(),
  foreign key (curso_id, negocio_id) references public.cursos (id, negocio_id) deferrable initially deferred
);
create index curso_despesas_negocio_idx on public.curso_despesas (negocio_id, data);
create index curso_despesas_curso_idx on public.curso_despesas (curso_id, negocio_id);

-- ---------- quem vê ----------
alter table public.cursos enable row level security;
alter table public.curso_dias enable row level security;
alter table public.curso_alunos enable row level security;
alter table public.curso_pagamentos enable row level security;
alter table public.curso_despesas enable row level security;
revoke all on public.cursos, public.curso_dias, public.curso_alunos, public.curso_pagamentos, public.curso_despesas from anon, authenticated;
grant select on public.cursos, public.curso_dias to authenticated;   -- gravar só pelas funções abaixo, que conferem a agenda
grant select, insert, update, delete on public.curso_alunos to authenticated;
grant select, insert, delete on public.curso_pagamentos, public.curso_despesas to authenticated;
create policy "cursos: ver" on public.cursos for select to authenticated using ((select public.is_membro(negocio_id, '{dono}')));
create policy "curso_dias: ver" on public.curso_dias for select to authenticated using ((select public.is_membro(negocio_id, '{dono}')));
create policy "curso_alunos: administrador" on public.curso_alunos for all to authenticated
  using ((select public.is_membro(negocio_id, '{dono}'))) with check ((select public.is_membro(negocio_id, '{dono}')));
create policy "curso_pagamentos: administrador" on public.curso_pagamentos for all to authenticated
  using ((select public.is_membro(negocio_id, '{dono}'))) with check ((select public.is_membro(negocio_id, '{dono}')));
create policy "curso_despesas: administrador" on public.curso_despesas for all to authenticated
  using ((select public.is_membro(negocio_id, '{dono}'))) with check ((select public.is_membro(negocio_id, '{dono}')));

-- ---------- agenda fechada ----------
-- As duas pontas pegam a mesma trava por profissional: curso e atendimento marcados no mesmo instante não se cruzam.
create function public.respeita_curso() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'marcado' then return new; end if;   -- o que já aconteceu pode ser registrado
  if tg_op = 'UPDATE' and old.status = 'marcado' and new.inicio = old.inicio and new.fim = old.fim and new.profissional_id = old.profissional_id then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.profissional_id::text, 42));
  if exists (select 1 from public.curso_dias d where d.profissional_id = new.profissional_id and d.ativo
               and tstzrange(d.inicio, d.fim) && tstzrange(new.inicio, new.fim)) then
    raise exception 'A agenda está fechada nesse horário por causa de um curso. Escolha outro horário.';
  end if;
  return new;
end $$;
-- o nome vem depois de tg_prepara e tg_sinal na ordem alfabética: o fim do horário já está calculado
create trigger tg_vago_agendamento before insert or update on public.agendamentos for each row execute function public.respeita_curso();

create function public.confere_curso_dia() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_quem text;
begin
  if not new.ativo then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.profissional_id::text, 42));
  select to_char(a.inicio at time zone n.fuso, 'DD/MM "às" HH24:MI') || ' (' || c.nome || ')' into v_quem
    from public.agendamentos a join public.negocios n on n.id = a.negocio_id join public.clientes c on c.id = a.cliente_id
   where a.profissional_id = new.profissional_id and a.status = 'marcado' and tstzrange(a.inicio, a.fim) && tstzrange(new.inicio, new.fim)
   order by a.inicio limit 1;
  if v_quem is not null then
    raise exception 'Já existe um atendimento marcado no horário do curso: %. Mude ou cancele o atendimento antes.', v_quem;
  end if;
  return new;
end $$;
create trigger tg_confere_curso_dia before insert or update on public.curso_dias for each row execute function public.confere_curso_dia();

-- ---------- gravar ----------
-- p_dias: [{"data": "2027-01-10", "ini": "09:00", "fim": "17:00"}]
create function public.salvar_curso(p_negocio uuid, p_id uuid, p_nome text, p_profissional uuid, p_valor numeric, p_vagas int, p_lugar text, p_dias jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_id; v_fuso text; v_status text := 'ativo'; v_alunos int;
begin
  if not public.is_membro(p_negocio, array['dono']::public.papel_membro[]) then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
  select fuso into v_fuso from public.negocios where id = p_negocio;
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome do curso'; end if;
  if not exists (select 1 from public.profissionais where id = p_profissional and negocio_id = p_negocio and ativo) then raise exception 'Escolha quem ministra o curso'; end if;
  if coalesce(p_valor, 0) not between 0 and 999999 or p_vagas not between 1 and 999 then raise exception 'Confira o valor e as vagas: não podem ser negativos'; end if;
  if jsonb_typeof(p_dias) is distinct from 'array' or jsonb_array_length(p_dias) not between 1 and 60 then raise exception 'Informe os dias do curso (de 1 a 60)'; end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d where (d ->> 'data') is null or (d ->> 'ini') is null or (d ->> 'fim') is null
               or (d ->> 'fim')::time <= (d ->> 'ini')::time) then
    raise exception 'Em cada dia, a hora do fim precisa ser depois do começo. Informe os horários.';
  end if;
  perform public.libera_sinais(p_negocio);
  if v_id is null then
    insert into public.cursos (negocio_id, profissional_id, nome, valor, vagas, lugar)
      values (p_negocio, p_profissional, trim(p_nome), round(coalesce(p_valor, 0), 2), p_vagas, left(trim(coalesce(p_lugar, '')), 120)) returning id into v_id;
  else
    select count(*) into v_alunos from public.curso_alunos where curso_id = v_id and negocio_id = p_negocio;
    if p_vagas < v_alunos then raise exception 'Este curso já tem % alunos. Informe pelo menos esse número de vagas.', v_alunos; end if;
    update public.cursos set profissional_id = p_profissional, nome = trim(p_nome), valor = round(coalesce(p_valor, 0), 2), vagas = p_vagas,
           lugar = left(trim(coalesce(p_lugar, '')), 120) where id = v_id and negocio_id = p_negocio returning status into v_status;
    if not found then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
    delete from public.curso_dias where curso_id = v_id;
  end if;
  begin
    insert into public.curso_dias (curso_id, negocio_id, profissional_id, inicio, fim, ativo)
      select v_id, p_negocio, p_profissional, ((d ->> 'data')::date + (d ->> 'ini')::time) at time zone v_fuso,
             ((d ->> 'data')::date + (d ->> 'fim')::time) at time zone v_fuso, v_status = 'ativo' from jsonb_array_elements(p_dias) d;
  exception when exclusion_violation then
    raise exception 'Já existe um curso nesse horário, ou dois dias deste curso se cruzam. Escolha outro horário.';
  end;
  return v_id;
end $$;

-- cancelar abre a agenda de novo; reativar fecha (se ninguém tiver marcado no lugar)
create function public.situacao_curso(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_neg uuid;
begin
  select negocio_id into v_neg from public.cursos where id = p_id for update;
  if v_neg is null or not public.is_membro(v_neg, array['dono']::public.papel_membro[]) then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
  perform public.libera_sinais(v_neg);
  update public.cursos set status = p_status where id = p_id;
  begin
    update public.curso_dias set ativo = (p_status = 'ativo') where curso_id = p_id;
  exception when exclusion_violation then
    raise exception 'Já existe outro curso nesse horário. Escolha outro horário.';
  end;
end $$;

-- apagar de vez só quando não há dinheiro registrado
create function public.excluir_curso(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_neg uuid;
begin
  select negocio_id into v_neg from public.cursos where id = p_id for update;
  if v_neg is null or not public.is_membro(v_neg, array['dono']::public.papel_membro[]) then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
  if exists (select 1 from public.curso_pagamentos where curso_id = p_id) or exists (select 1 from public.curso_despesas where curso_id = p_id) then
    raise exception 'Este curso já tem pagamentos ou despesas. Cancele o curso para não perder o financeiro.';
  end if;
  delete from public.cursos where id = p_id;
end $$;

-- não deixa passar do número de vagas
create function public.confere_vaga() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_vagas int;
begin
  -- quem não é o administrador segue para a regra de acesso, que barra sem contar nada do curso
  if not public.is_membro(new.negocio_id, array['dono']::public.papel_membro[]) then return new; end if;
  select vagas into v_vagas from public.cursos where id = new.curso_id and negocio_id = new.negocio_id for update;
  if v_vagas is not null and (select count(*) from public.curso_alunos where curso_id = new.curso_id) >= v_vagas then
    raise exception 'As % vagas deste curso já estão preenchidas. Você pode aumentar as vagas em Editar.', v_vagas;
  end if;
  return new;
end $$;
create trigger tg_confere_vaga before insert on public.curso_alunos for each row execute function public.confere_vaga();

revoke execute on function public.respeita_curso(), public.confere_curso_dia(), public.confere_vaga(),
  public.salvar_curso(uuid, uuid, text, uuid, numeric, int, text, jsonb), public.situacao_curso(uuid, text), public.excluir_curso(uuid) from public, anon, authenticated;
grant execute on function public.salvar_curso(uuid, uuid, text, uuid, numeric, int, text, jsonb), public.situacao_curso(uuid, text), public.excluir_curso(uuid) to authenticated;

-- ---------- funções que já existiam ----------
do $m$
declare d text; n text;
begin
  -- o link de agendamento não oferece horário de curso
  d := pg_get_functiondef('public.horarios_livres'::regproc);
  n := replace(d, 'where (g.ini at time zone n.fuso) > now()', 'where (g.ini at time zone n.fuso) > now()
    and not exists (select 1 from public.curso_dias cd where cd.profissional_id = g.id and cd.ativo
      and tstzrange(cd.inicio, cd.fim) && tstzrange(g.ini at time zone n.fuso, (g.ini + make_interval(mins => g.dur)) at time zone n.fuso))');
  if n = d then raise exception 'horarios_livres mudou'; end if;
  execute n;

  -- o funcionário que ministra vê o curso na agenda: só nome e horário
  d := pg_get_functiondef('public.minha_agenda'::regproc);
  n := replace(d, '    ''agendamentos'', (select coalesce(', '    ''cursos'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', cd.id, ''nome'', cu.nome, ''inicio'', cd.inicio, ''fim'', cd.fim) order by cd.inicio), ''[]''::jsonb)
      from public.curso_dias cd join public.cursos cu on cu.id = cd.curso_id
      where cd.profissional_id = v_pro.id and cd.ativo and cd.inicio between now() - interval ''90 days'' and now() + interval ''180 days''),
    ''agendamentos'', (select coalesce(');
  if n = d then raise exception 'minha_agenda mudou'; end if;
  execute n;
end $m$;
