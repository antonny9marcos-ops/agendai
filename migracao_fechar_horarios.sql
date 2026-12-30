-- Fechar a agenda: o dia todo, vários dias ou só um horário (pedido do usuário em 30/12/2026).
-- O administrador fecha para toda a equipe ou para uma profissional; a profissional fecha só a própria agenda.
-- Fechar não cancela quem já está marcado: só para de oferecer o horário. Aplicada no banco real em 30/12/2026, depois de migracao_dias_fechados.sql.
create table public.bloqueios (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  profissional_id uuid references public.profissionais(id) on delete cascade,   -- vazio = toda a equipe
  de date not null,
  ate date not null,
  ini time,   -- ini e fim vazios = o dia todo
  fim time,
  motivo text not null default '' check (length(motivo) <= 80),
  criado_por uuid references auth.users(id) on delete set null,
  criado_por_nome text not null default '',
  criado_em timestamptz not null default now(),
  check (ate >= de),
  check ((ini is null) = (fim is null)),
  check (ini is null or (fim > ini and ate = de))
);
create index bloqueios_negocio_idx on public.bloqueios (negocio_id, ate);
create index bloqueios_profissional_idx on public.bloqueios (profissional_id);
create index bloqueios_criado_por_idx on public.bloqueios (criado_por);
alter table public.bloqueios enable row level security;
revoke all on public.bloqueios from public, anon, authenticated;
grant select on public.bloqueios to authenticated;   -- gravar só pelas funções abaixo
create policy "bloqueios: administrador ve" on public.bloqueios for select to authenticated using ((select public.is_membro(negocio_id, '{dono}')));

-- p_profissional vazio: o administrador fecha para toda a equipe; a funcionária, sempre a própria agenda
create function public.fechar_agenda(p_negocio uuid, p_profissional uuid, p_de date, p_ate date, p_ini time default null, p_fim time default null, p_motivo text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_dono boolean; v_meu public.profissionais; v_pro uuid := p_profissional; v_ate date := coalesce(p_ate, p_de); v_agora timestamp; v_id uuid;
begin
  v_dono := public.is_membro(p_negocio, array['dono']::public.papel_membro[]);
  select * into v_meu from public.profissionais where negocio_id = p_negocio and user_id = auth.uid() and ativo order by criado_em limit 1;
  if not v_dono then
    if v_meu.id is null or not public.is_membro(p_negocio) or coalesce(p_profissional, v_meu.id) <> v_meu.id then
      raise exception 'Você não tem permissão para isso' using errcode = '42501';
    end if;
    v_pro := v_meu.id;
  elsif v_pro is not null and not exists (select 1 from public.profissionais where id = v_pro and negocio_id = p_negocio and ativo) then
    raise exception 'Escolha quem vai ficar com a agenda fechada';
  end if;
  select now() at time zone fuso into v_agora from public.negocios where id = p_negocio;
  if p_de is null then raise exception 'Escolha o dia'; end if;
  if p_de < v_agora::date then raise exception 'Escolha um dia a partir de hoje'; end if;
  if v_ate < p_de then raise exception 'O último dia precisa ser igual ou depois do primeiro'; end if;
  if v_ate > v_agora::date + 366 then raise exception 'Escolha um dia no próximo ano'; end if;
  if v_ate - p_de > 120 then raise exception 'Feche no máximo 120 dias de cada vez'; end if;
  if (p_ini is null) <> (p_fim is null) then raise exception 'Informe a hora do começo e a do fim'; end if;
  if p_ini is not null then
    if v_ate <> p_de then raise exception 'Para fechar só um horário, escolha um dia de cada vez'; end if;
    if p_fim <= p_ini then raise exception 'A hora do fim precisa ser depois do começo'; end if;
    if p_de + p_fim <= v_agora then raise exception 'Esse horário já passou'; end if;
  end if;
  if exists (select 1 from public.bloqueios b where b.negocio_id = p_negocio and (b.profissional_id is null or b.profissional_id = v_pro)
               and b.de <= p_de and b.ate >= v_ate and (b.ini is null or (b.ini <= p_ini and b.fim >= p_fim))) then
    raise exception 'A agenda já está fechada nesse período';
  end if;
  if (select count(*) from public.bloqueios where negocio_id = p_negocio and ate >= v_agora::date) >= 1000 then
    raise exception 'Há horários fechados demais. Abra alguns antes de fechar outros.';
  end if;
  insert into public.bloqueios (negocio_id, profissional_id, de, ate, ini, fim, motivo, criado_por, criado_por_nome)
    values (p_negocio, v_pro, p_de, v_ate, p_ini, p_fim, left(trim(coalesce(p_motivo, '')), 80), auth.uid(), coalesce(v_meu.nome, 'Administrador'))
    returning id into v_id;
  return v_id;
end $$;

-- o administrador abre qualquer um; a funcionária, só o que ela mesma fechou
create function public.abrir_agenda(p_id uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare b public.bloqueios;
begin
  select * into b from public.bloqueios where id = p_id for update;
  if b.id is null or not (public.is_membro(b.negocio_id, array['dono']::public.papel_membro[])
     or (b.criado_por = auth.uid() and public.is_membro(b.negocio_id)
         and exists (select 1 from public.profissionais p where p.id = b.profissional_id and p.user_id = auth.uid() and p.ativo))) then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  delete from public.bloqueios where id = p_id;
  return true;
end $$;
revoke execute on function public.fechar_agenda(uuid, uuid, date, date, time, time, text), public.abrir_agenda(uuid) from public, anon, authenticated;
grant execute on function public.fechar_agenda(uuid, uuid, date, date, time, time, text), public.abrir_agenda(uuid) to authenticated;

-- o que já estava fechado passa para a tabela nova
insert into public.bloqueios (negocio_id, de, ate, criado_por_nome) select negocio_id, dia, dia, 'Administrador' from public.dias_fechados;

do $m$
declare d text; n text;
begin
  -- link: o período fechado entra na conta como ocupado, e os horários recomeçam depois dele
  d := pg_get_functiondef('public.horarios_livres(text,uuid,date,uuid)'::regprocedure);
  n := replace(d, 'where p.ativo and not exists (select 1 from public.dias_fechados df where df.negocio_id = n.id and df.dia = p_dia)
      and (p_profissional is null', 'where p.ativo and (p_profissional is null');
  if n = d then raise exception 'horarios_livres mudou (1)'; end if;
  d := n;
  n := replace(d, 'select p.id, p_dia + coalesce(p.abre, n.abre) as abre', 'select p.id, p.negocio_id, p_dia + coalesce(p.abre, n.abre) as abre');
  if n = d then raise exception 'horarios_livres mudou (2)'; end if;
  d := n;
  n := replace(d, '      ) o), ''{}''::tsmultirange)) as v', '        union all
        select (p_dia + coalesce(b.ini, time ''00:00'')) at time zone pr.fuso, (p_dia + coalesce(b.fim, time ''24:00'')) at time zone pr.fuso
          from public.bloqueios b
         where b.negocio_id = pr.negocio_id and (b.profissional_id is null or b.profissional_id = pr.id) and p_dia between b.de and b.ate
      ) o), ''{}''::tsmultirange)) as v');
  if n = d then raise exception 'horarios_livres mudou (3)'; end if;
  execute n;

  -- lista de meia em meia hora, para a funcionária marcar
  d := pg_get_functiondef('public.horarios_equipe(text,uuid,date,uuid)'::regprocedure);
  n := replace(d, 'where (g.ini at time zone n.fuso) > now()', 'where (g.ini at time zone n.fuso) > now()
    and not exists (select 1 from public.bloqueios b where b.negocio_id = n.id and (b.profissional_id is null or b.profissional_id = g.id)
      and p_dia between b.de and b.ate and (b.ini is null or (g.ini < p_dia + b.fim and g.ini + make_interval(mins => g.dur) > p_dia + b.ini)))');
  if n = d then raise exception 'horarios_equipe mudou'; end if;
  execute n;

  -- a funcionária vê o que está fechado na agenda dela
  d := pg_get_functiondef('public.minha_agenda(uuid)'::regprocedure);
  n := replace(d, '    ''cursos'', (select coalesce(', '    ''bloqueios'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', b.id, ''todos'', b.profissional_id is null, ''de'', b.de, ''ate'', b.ate,
        ''ini'', b.ini, ''fim'', b.fim, ''motivo'', b.motivo, ''abre'', b.profissional_id = v_pro.id and b.criado_por is not distinct from auth.uid()) order by b.de, b.ini), ''[]''::jsonb)
      from public.bloqueios b where b.negocio_id = p_negocio and (b.profissional_id is null or b.profissional_id = v_pro.id) and b.ate >= current_date - 90),
    ''cursos'', (select coalesce(');
  if n = d then raise exception 'minha_agenda mudou'; end if;
  execute n;

  -- o link nem mostra o dia que está todo fechado (sem dizer o motivo)
  d := pg_get_functiondef('public.pagina_publica(text)'::regprocedure);
  n := replace(d, '    ''servicos'', coalesce((select jsonb_agg(jsonb_build_object(''id'', s.id', '    ''fechados'', coalesce((select jsonb_agg(jsonb_build_object(''pro'', b.profissional_id, ''de'', b.de, ''ate'', b.ate))
                from public.bloqueios b where b.negocio_id = n.id and b.ini is null and b.ate >= current_date - 1 and b.de <= current_date + 62), ''[]''::jsonb),
    ''servicos'', coalesce((select jsonb_agg(jsonb_build_object(''id'', s.id');
  if n = d then raise exception 'pagina_publica mudou'; end if;
  execute n;
end $m$;
drop table public.dias_fechados;
