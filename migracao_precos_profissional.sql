-- Preço e tempo de cada profissional (22/12/2026)
-- profissionais.precos = { "<servico_id>": { "preco": 150, "dur": 120 } } ; vazio = usa o do serviço
-- define_precos: o dono deixa a própria profissional mudar os serviços, preços e tempos dela
-- negocios.agendar_por: na página do cliente, escolher primeiro o serviço ou o profissional

alter table public.profissionais
  add column if not exists precos jsonb not null default '{}'::jsonb,
  add column if not exists define_precos boolean not null default false,
  add column if not exists precos_em timestamptz,
  add column if not exists precos_por text;
alter table public.profissionais drop constraint if exists profissionais_precos_check;
alter table public.profissionais add constraint profissionais_precos_check check (jsonb_typeof(precos) = 'object');

alter table public.negocios add column if not exists agendar_por text not null default 'servico';
alter table public.negocios drop constraint if exists negocios_agendar_por_check;
alter table public.negocios add constraint negocios_agendar_por_check check (agendar_por in ('servico', 'profissional'));

-- limpa o que for gravado em precos (só serviços do negócio que ela faz, valores possíveis) e anota quem mudou
create or replace function public.limpa_precos_profissional()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.precos is distinct from old.precos or new.servicos is distinct from old.servicos then
    select coalesce(jsonb_object_agg(x.k, x.v), '{}'::jsonb) into new.precos
    from (
      select e.k, jsonb_strip_nulls(jsonb_build_object(
               'preco', case when (e.v ->> 'preco') ~ '^[0-9]{1,6}([.][0-9]{1,2})?$' then round((e.v ->> 'preco')::numeric, 2) end,
               'dur', case when (e.v ->> 'dur') ~ '^[0-9]{1,3}$' and (e.v ->> 'dur')::int between 5 and 720 then (e.v ->> 'dur')::int end)) as v
      from jsonb_each(coalesce(new.precos, '{}'::jsonb)) e(k, v)
      join public.servicos s on s.id::text = e.k and s.negocio_id = new.negocio_id
      where jsonb_typeof(e.v) = 'object'
        and (cardinality(coalesce(new.servicos, '{}')) = 0 or s.id = any (new.servicos))
    ) x
    where x.v <> '{}'::jsonb;
    if tg_op = 'UPDATE' and (new.precos is distinct from old.precos or new.servicos is distinct from old.servicos) then
      new.precos_em := now();
      new.precos_por := coalesce((select p.nome from public.profissionais p
                                   where p.negocio_id = new.negocio_id and p.user_id = auth.uid() and p.ativo limit 1), 'Responsável');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tg_limpa_precos on public.profissionais;
create trigger tg_limpa_precos before insert or update on public.profissionais
  for each row execute function public.limpa_precos_profissional();
revoke execute on function public.limpa_precos_profissional() from public, anon, authenticated;

-- a profissional muda os próprios serviços, preços e tempos, só se o dono deixou
create or replace function public.atualizar_meus_precos(p_negocio uuid, p_servicos uuid[], p_precos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_servs uuid[];
begin
  select coalesce(array_agg(s.id), '{}') into v_servs from public.servicos s
   where s.negocio_id = p_negocio and s.ativo and s.id = any (coalesce(p_servicos, '{}'));
  if cardinality(v_servs) = 0 then raise exception 'Marque pelo menos um serviço'; end if;
  if jsonb_typeof(coalesce(p_precos, '{}'::jsonb)) <> 'object' then raise exception 'Preços inválidos'; end if;
  update public.profissionais
     set servicos = case when cardinality(v_servs) = (select count(*) from public.servicos where negocio_id = p_negocio and ativo) then '{}' else v_servs end,
         precos = coalesce(p_precos, '{}'::jsonb)
   where negocio_id = p_negocio and user_id = auth.uid() and ativo and define_precos;
  if not found then raise exception 'Você não tem permissão para mudar seus preços. Fale com o responsável.'; end if;
end $$;
revoke execute on function public.atualizar_meus_precos(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.atualizar_meus_precos(uuid, uuid[], jsonb) to authenticated;

-- agendamento usa o preço e o tempo de quem atende
create or replace function public.prepara_agendamento()
returns trigger language plpgsql security definer set search_path = '' as $$
declare dur int; prc numeric; lim int; qtd int; fz text; aj jsonb; achou boolean;
begin
  select duracao_min, preco into dur, prc from public.servicos
    where id = new.servico_id and negocio_id = new.negocio_id;
  if dur is null then raise exception 'Serviço não pertence a este negócio'; end if;
  select true, p.precos -> new.servico_id::text into achou, aj from public.profissionais p
    where p.id = new.profissional_id and p.negocio_id = new.negocio_id;
  if achou is null then raise exception 'Profissional não pertence a este negócio'; end if;
  dur := coalesce((aj ->> 'dur')::int, dur);
  prc := coalesce((aj ->> 'preco')::numeric, prc);
  if not exists (select 1 from public.clientes where id = new.cliente_id and negocio_id = new.negocio_id) then
    raise exception 'Cliente não pertence a este negócio';
  end if;

  if tg_op = 'INSERT' or new.servico_id is distinct from old.servico_id or new.inicio is distinct from old.inicio
     or new.profissional_id is distinct from old.profissional_id then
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

-- horários livres com o tempo de cada profissional
create or replace function public.horarios_livres(p_slug text, p_servico uuid, p_dia date, p_profissional uuid default null)
returns table(horario time, profissional_id uuid)
language sql stable security definer set search_path = '' as $$
  with n as (
    select * from public.negocios where slug = p_slug and status_assinatura in ('teste', 'ativa')
  ), s as (
    select sv.duracao_min from public.servicos sv join n on sv.negocio_id = n.id
    where sv.id = p_servico and sv.ativo
  ), pr as (
    select p.id, coalesce(p.abre, n.abre) as abre, coalesce(p.fecha, n.fecha) as fecha,
           coalesce(nullif(p.dias, '{}'), n.dias_atendimento) as dias,
           coalesce((p.precos -> p_servico::text ->> 'dur')::int, s.duracao_min) as dur
    from public.profissionais p join n on p.negocio_id = n.id cross join s
    where p.ativo and (p_profissional is null or p.id = p_profissional)
      and (cardinality(p.servicos) = 0 or p_servico = any (p.servicos))
  ), grade as (
    select pr.id, pr.dur, g as ini from n, pr,
      generate_series(p_dia + pr.abre, p_dia + pr.fecha - make_interval(mins => pr.dur),
                      make_interval(mins => n.intervalo_min)) g
    where extract(dow from p_dia)::int = any (pr.dias)
  )
  select g.ini::time, g.id
  from grade g cross join n
  where (g.ini at time zone n.fuso) > now()
    and not exists (
      select 1 from public.agendamentos a
      where a.profissional_id = g.id and a.status <> 'cancelado'
        and tstzrange(a.inicio, a.fim) && tstzrange(g.ini at time zone n.fuso,
                                                    (g.ini + make_interval(mins => g.dur)) at time zone n.fuso))
  order by 1, 2;
$$;

-- página do cliente: preço e tempo de cada profissional e a ordem das escolhas
create or replace function public.pagina_publica(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'negocio', jsonb_build_object('nome', n.nome, 'tipo', n.tipo, 'abre', n.abre, 'fecha', n.fecha,
                                  'dias_atendimento', n.dias_atendimento, 'whatsapp', n.whatsapp, 'logo', n.logo_url,
                                  'agendar_por', n.agendar_por),
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome,
                  'duracao_min', s.duracao_min, 'preco', s.preco) order by s.nome)
                from public.servicos s where s.negocio_id = n.id and s.ativo), '[]'::jsonb),
    'profissionais', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'foto', p.foto_url,
                  'apresentacao', p.apresentacao, 'servicos', p.servicos, 'precos', p.precos,
                  'dias', coalesce(nullif(p.dias, '{}'), n.dias_atendimento)) order by p.nome)
                from public.profissionais p where p.negocio_id = n.id and p.ativo), '[]'::jsonb))
  from public.negocios n
  where n.slug = p_slug and n.status_assinatura in ('teste', 'ativa');
$$;

-- agendar pelo link devolve também o valor (preço de quem vai atender)
create or replace function public.agendar_publico(p_slug text, p_servico uuid, p_dia date, p_horario time, p_nome text, p_telefone text, p_profissional uuid default null, p_aceite boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_neg public.negocios; v_tel text; v_pro uuid; v_cli uuid; v_ag uuid; v_ini timestamptz; v_val numeric;
  v_hoje date; v_ip text; v_hash text; v_qtd int;
  c_dias_frente constant int := 60;
  c_por_telefone constant int := 3;
  c_por_origem constant int := 10;
  c_por_negocio constant int := 40;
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

  select count(*) into v_qtd
    from public.agendamentos a join public.clientes c on c.id = a.cliente_id
   where a.negocio_id = v_neg.id and c.telefone = v_tel
     and a.status = 'marcado' and a.inicio > now();
  if v_qtd >= c_por_telefone then
    raise exception 'Você já tem % horários marcados aqui. Para marcar mais, fale com o estabelecimento.', v_qtd;
  end if;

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

  if coalesce(p_aceite, false) then
    update public.clientes set aceita_avisos = true, aceite_avisos_em = now(), aceite_avisos_origem = 'link' where id = v_cli;
  end if;

  v_ini := (p_dia + p_horario) at time zone v_neg.fuso;
  begin
    insert into public.agendamentos (negocio_id, cliente_id, servico_id, profissional_id, inicio, fim, origem)
      values (v_neg.id, v_cli, p_servico, v_pro, v_ini, v_ini + interval '1 minute', 'link')
      returning id, valor into v_ag, v_val;
  exception when exclusion_violation then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.';
  end;

  insert into public.link_tentativas (negocio_id, origem_hash) values (v_neg.id, v_hash);
  delete from public.link_tentativas where criado_em < now() - interval '1 day';

  return jsonb_build_object('agendamento_id', v_ag, 'inicio', v_ini, 'valor', v_val,
    'profissional', (select nome from public.profissionais where id = v_pro));
end $function$;
