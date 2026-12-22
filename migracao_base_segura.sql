-- =====================================================================
-- Agendaí: base segura (link público com limite + ajustes de desempenho)
-- Como usar: Supabase > SQL Editor > New query > cole tudo > Run
-- Pode rodar de novo sem problema (tudo é "if not exists" / "or replace").
-- =====================================================================

-- ---------- 1. Limites do link público de agendamento ----------
-- Registro mínimo de quem agendou pelo link, para frear robôs.
-- Guarda só um resumo (hash) do endereço de internet, nunca o endereço em si,
-- e apaga sozinho os registros com mais de 1 dia.
create table if not exists public.link_tentativas (
  id bigint generated always as identity primary key,
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  origem_hash text,                    -- sha256 do IP; null quando não dá para saber
  criado_em timestamptz not null default now()
);
create index if not exists link_tentativas_origem_idx on public.link_tentativas (origem_hash, criado_em);
create index if not exists link_tentativas_negocio_idx on public.link_tentativas (negocio_id, criado_em);
alter table public.link_tentativas enable row level security;   -- sem políticas: ninguém lê pela API
revoke all on public.link_tentativas from anon, authenticated;

create or replace function public.agendar_publico(
  p_slug text, p_servico uuid, p_dia date, p_horario time,
  p_nome text, p_telefone text, p_profissional uuid default null, p_aceite boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_neg public.negocios; v_tel text; v_pro uuid; v_cli uuid; v_ag uuid; v_ini timestamptz;
  v_hoje date; v_ip text; v_hash text; v_qtd int;
  -- limites (ajuste aqui se precisar)
  c_dias_frente constant int := 60;    -- agenda no máximo 60 dias à frente
  c_por_telefone constant int := 3;    -- horários futuros marcados por telefone, por negócio
  c_por_origem constant int := 10;     -- agendamentos por hora vindos do mesmo endereço de internet
  c_por_negocio constant int := 40;    -- agendamentos por hora pelo link, por negócio
begin
  select * into v_neg from public.negocios where slug = p_slug and status_assinatura in ('teste', 'ativa');
  if v_neg.id is null then raise exception 'Negócio não encontrado'; end if;

  v_tel := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  if length(v_tel) < 10 or length(v_tel) > 13 then raise exception 'Telefone inválido'; end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe seu nome'; end if;

  v_hoje := (now() at time zone v_neg.fuso)::date;
  if p_dia is null or p_dia < v_hoje or p_dia > v_hoje + c_dias_frente then
    raise exception 'Escolha um dia entre hoje e os próximos % dias', c_dias_frente;
  end if;

  -- mesmo telefone com muitos horários futuros neste negócio
  select count(*) into v_qtd
    from public.agendamentos a join public.clientes c on c.id = a.cliente_id
   where a.negocio_id = v_neg.id and c.telefone = v_tel
     and a.status = 'marcado' and a.inicio > now();
  if v_qtd >= c_por_telefone then
    raise exception 'Você já tem % horários marcados aqui. Para marcar mais, fale com o estabelecimento.', v_qtd;
  end if;

  -- muitos agendamentos seguidos do mesmo endereço de internet (qualquer negócio)
  begin
    v_ip := nullif(trim(split_part(coalesce(
              current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
              current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  exception when others then v_ip := null;
  end;
  if v_ip is not null then
    v_hash := encode(extensions.digest(v_ip, 'sha256'), 'hex');
    select count(*) into v_qtd from public.link_tentativas
     where origem_hash = v_hash and criado_em > now() - interval '1 hour';
    if v_qtd >= c_por_origem then
      raise exception 'Muitos agendamentos seguidos. Tente de novo daqui a pouco.';
    end if;
  end if;

  -- enxurrada de agendamentos num mesmo negócio
  select count(*) into v_qtd from public.link_tentativas
   where negocio_id = v_neg.id and criado_em > now() - interval '1 hour';
  if v_qtd >= c_por_negocio then
    raise exception 'Muitos agendamentos seguidos. Tente de novo daqui a pouco.';
  end if;

  select h.profissional_id into v_pro
    from public.horarios_livres(p_slug, p_servico, p_dia, p_profissional) h
    where h.horario = p_horario limit 1;
  if v_pro is null then raise exception 'Esse horário não está mais disponível'; end if;

  insert into public.clientes (negocio_id, nome, telefone)
    values (v_neg.id, left(trim(p_nome), 120), v_tel)
    on conflict (negocio_id, telefone) do update set telefone = excluded.telefone
    returning id into v_cli;

  -- só registra o aceite quando a pessoa marcou a caixinha; desmarcada não apaga um aceite anterior
  if coalesce(p_aceite, false) then
    update public.clientes set aceita_avisos = true, aceite_avisos_em = now(), aceite_avisos_origem = 'link' where id = v_cli;
  end if;

  v_ini := (p_dia + p_horario) at time zone v_neg.fuso;
  begin
    insert into public.agendamentos (negocio_id, cliente_id, servico_id, profissional_id, inicio, fim, origem)
      values (v_neg.id, v_cli, p_servico, v_pro, v_ini, v_ini + interval '1 minute', 'link')
      returning id into v_ag;
  exception when exclusion_violation then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.';
  end;

  -- conta este agendamento e limpa o que tem mais de 1 dia
  insert into public.link_tentativas (negocio_id, origem_hash) values (v_neg.id, v_hash);
  delete from public.link_tentativas where criado_em < now() - interval '1 day';

  return jsonb_build_object('agendamento_id', v_ag, 'inicio', v_ini,
    'profissional', (select nome from public.profissionais where id = v_pro));
end $$;

revoke execute on function public.agendar_publico(text, uuid, date, time, text, text, uuid, boolean) from public;
grant execute on function public.agendar_publico(text, uuid, date, time, text, text, uuid, boolean) to anon, authenticated;

-- ---------- 2. Ajustes de desempenho apontados pelo Supabase ----------
-- Índices nas chaves estrangeiras que não tinham
create index if not exists agendamentos_servico_id_idx on public.agendamentos (servico_id);
create index if not exists negocios_criado_por_idx on public.negocios (criado_por);
create index if not exists negocios_plano_id_idx on public.negocios (plano_id);
create index if not exists pagamentos_assinatura_plano_id_idx on public.pagamentos_assinatura (plano_id);
create index if not exists profissionais_user_id_idx on public.profissionais (user_id);

-- auth.uid() calculado uma vez por consulta, não uma vez por linha
drop policy if exists "criar negócio" on public.negocios;
create policy "criar negócio" on public.negocios for insert to authenticated
  with check (criado_por = (select auth.uid()));

drop policy if exists "profissionais: ver" on public.profissionais;
create policy "profissionais: ver" on public.profissionais for select to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}')
         or (user_id = (select auth.uid()) and public.is_membro(negocio_id)));

-- Uma regra só para "ver": as regras de gerenciar passam a valer só para criar, mudar e apagar.
-- Quem podia ver continua vendo exatamente o mesmo (o dono já está em "ver equipe com acesso";
-- dono e admin já estão em "profissionais: ver").
drop policy if exists "dono gerencia acessos" on public.membros;
drop policy if exists "dono cria acessos" on public.membros;
drop policy if exists "dono muda acessos" on public.membros;
drop policy if exists "dono remove acessos" on public.membros;
create policy "dono cria acessos" on public.membros for insert to authenticated
  with check (public.is_membro(negocio_id, '{dono}'));
create policy "dono muda acessos" on public.membros for update to authenticated
  using (public.is_membro(negocio_id, '{dono}')) with check (public.is_membro(negocio_id, '{dono}'));
create policy "dono remove acessos" on public.membros for delete to authenticated
  using (public.is_membro(negocio_id, '{dono}'));

drop policy if exists "profissionais: gerenciar" on public.profissionais;
drop policy if exists "profissionais: criar" on public.profissionais;
drop policy if exists "profissionais: mudar" on public.profissionais;
drop policy if exists "profissionais: apagar" on public.profissionais;
create policy "profissionais: criar" on public.profissionais for insert to authenticated
  with check (public.is_membro(negocio_id, '{dono,admin}'));
create policy "profissionais: mudar" on public.profissionais for update to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}')) with check (public.is_membro(negocio_id, '{dono,admin}'));
create policy "profissionais: apagar" on public.profissionais for delete to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}'));
