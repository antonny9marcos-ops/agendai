-- Lembretes automáticos pelo WhatsApp oficial (API da Meta), 24/12/2026.
-- Nasce DESLIGADO (mensagens_config.ligado = false): nada é enviado até alguém ligar.
-- Passo a passo para ligar: docs/planos/ativar-lembretes.md
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ---------- tabelas ----------
create table public.mensagens_config (
  id boolean primary key default true check (id),
  ligado boolean not null default false,
  so_teste boolean not null default true,             -- em teste: só os negócios e telefones abaixo
  negocios_teste uuid[] not null default '{}',
  telefones_teste text[] not null default '{}',
  modelo text not null default 'lembrete_horario',    -- nome do modelo aprovado na Meta
  idioma text not null default 'pt_BR',
  preco_lembrete numeric not null default 0.035,      -- só para mostrar a estimativa de gasto
  limite_mes_total int not null default 500,          -- soma de todos os negócios
  limite_mes_negocio int not null default 200,
  limite_dia_total int not null default 200,          -- a Meta começa em 250 pessoas por 24h
  limite_respostas_mes int not null default 900       -- a Meta dá 1.000 respostas grátis por mês
);
insert into public.mensagens_config default values;

create table public.mensagens_envios (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  agendamento_id uuid not null references public.agendamentos(id) on delete cascade,
  inicio timestamptz not null,                        -- se o horário mudar, vale um lembrete novo
  fone_chave text not null,
  status text not null default 'reservado' check (status in ('reservado', 'enviado', 'entregue', 'lido', 'falhou', 'incerto')),
  wamid text unique,
  erro text,
  resposta text check (resposta in ('confirmou', 'nao_vai')),
  respondeu_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (agendamento_id, inicio)
);
create index mensagens_envios_negocio on public.mensagens_envios (negocio_id, criado_em);
create index mensagens_envios_criado on public.mensagens_envios (criado_em);
create index mensagens_envios_fone on public.mensagens_envios (fone_chave, criado_em desc);

create table public.mensagens_recebidas (             -- a Meta pode entregar a mesma resposta mais de uma vez
  msg_id text primary key,
  fone_chave text,
  respondida boolean not null default false,
  criado_em timestamptz not null default now()
);
create index mensagens_recebidas_criado on public.mensagens_recebidas (criado_em);

alter table public.mensagens_config enable row level security;
alter table public.mensagens_envios enable row level security;
alter table public.mensagens_recebidas enable row level security;
revoke all on public.mensagens_config, public.mensagens_envios, public.mensagens_recebidas from anon, authenticated;
grant select on public.mensagens_envios to authenticated;
create policy "envios: administrador vê" on public.mensagens_envios for select to authenticated
  using (public.is_membro(negocio_id, array['dono']::public.papel_membro[]));

alter table public.negocios add column lembrete_auto boolean not null default false;
alter table public.clientes
  add column aceita_lembrete boolean not null default false,
  add column aceite_lembrete_em timestamptz,
  add column aceite_lembrete_origem text check (aceite_lembrete_origem in ('link', 'app'));

-- ---------- apoio ----------
-- número nacional (DDD + número), sem 55 e sem zero na frente; nulo se não for do Brasil
create function public.fone_nacional(p text) returns text language sql immutable set search_path to '' as $$
  select case when d ~ '^55[0-9]{10,11}$' then substr(d, 3) when d ~ '^[1-9][0-9]{9,10}$' then d end
  from (select ltrim(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '0') d) x
$$;
-- DDD + 8 últimos números: o WhatsApp às vezes devolve o número sem o 9 da frente
create function public.fone_chave(p text) returns text language sql immutable set search_path to '' as $$
  select left(n, 2) || right(n, 8) from (select public.fone_nacional(p) n) x
$$;
create index clientes_fone_chave on public.clientes (public.fone_chave(telefone));

create function public.lembrete_disponivel(p_negocio uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.negocios n cross join public.mensagens_config c
    where n.id = p_negocio and c.ligado
      and (not c.so_teste or n.id = any (c.negocios_teste))
      and n.plano_id <> 'essencial'
      and (n.status_assinatura = 'ativa' or (n.status_assinatura = 'teste' and n.teste_ate >= current_date)))
$$;

-- situação para a tela de Ajustes (só o administrador)
create function public.lembretes_auto(p_negocio uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare c public.mensagens_config;
begin
  if not public.is_membro(p_negocio, array['dono']::public.papel_membro[]) then raise exception 'Só o administrador pode ver isso'; end if;
  if not public.lembrete_disponivel(p_negocio) then return jsonb_build_object('disponivel', false); end if;
  select * into c from public.mensagens_config;
  return jsonb_build_object('disponivel', true, 'teste', c.so_teste, 'limite', c.limite_mes_negocio,
    'ligado', (select lembrete_auto from public.negocios where id = p_negocio),
    'enviados', (select count(*) from public.mensagens_envios e where e.negocio_id = p_negocio and e.status <> 'falhou'
                 and e.criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'));
end $$;

-- ---------- envio (chamado só pelo servidor) ----------
-- Escolhe e reserva os lembretes da vez. A reserva é o que impede mensagem repetida.
create function public.pega_lembretes(p_max int default 20) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.mensagens_config; v_mes timestamptz; v_vagas int; v_itens jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('pega_lembretes'));
  select * into c from public.mensagens_config;
  if not c.ligado then return jsonb_build_object('itens', '[]'::jsonb); end if;
  v_mes := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  select least(p_max,
      c.limite_mes_total - count(*) filter (where criado_em >= v_mes),
      c.limite_dia_total - count(*) filter (where criado_em > now() - interval '24 hours'))
    into v_vagas from public.mensagens_envios
   where status <> 'falhou' and criado_em >= least(v_mes, now() - interval '24 hours');
  if v_vagas <= 0 then return jsonb_build_object('itens', '[]'::jsonb); end if;

  with cand as (
    select a.id, a.negocio_id, a.inicio, n.nome neg, n.fuso, cl.nome cli, cl.telefone,
           row_number() over (partition by a.negocio_id order by a.inicio, a.id) pos,
           (select count(*) from public.mensagens_envios e where e.negocio_id = a.negocio_id and e.status <> 'falhou' and e.criado_em >= v_mes) usados
      from public.agendamentos a
      join public.negocios n on n.id = a.negocio_id
      join public.clientes cl on cl.id = a.cliente_id
     where n.lembrete_auto and public.lembrete_disponivel(n.id)
       and a.status = 'marcado' and a.origem <> 'balcao' and a.lembrete_em is null and a.confirmado_em is null
       and a.inicio > now() and a.inicio < now() + interval '48 hours'
       and (a.inicio at time zone n.fuso)::date = (now() at time zone n.fuso)::date + 1       -- véspera
       and extract(hour from now() at time zone n.fuso) between 9 and 19                       -- das 9h às 20h
       and a.criado_em < now() - interval '2 hours'                                            -- quem acabou de marcar espera
       and cl.aceita_lembrete and public.fone_chave(cl.telefone) is not null
       and (not c.so_teste or public.fone_chave(cl.telefone) in (select public.fone_chave(t) from unnest(c.telefones_teste) t))
       and not exists (select 1 from public.mensagens_envios e where e.agendamento_id = a.id and e.inicio = a.inicio)
  ), esc as (
    select * from cand where pos <= c.limite_mes_negocio - usados order by inicio, id limit v_vagas
  ), res as (
    insert into public.mensagens_envios (negocio_id, agendamento_id, inicio, fone_chave)
      select negocio_id, id, inicio, public.fone_chave(telefone) from esc
      on conflict do nothing returning id, agendamento_id
  )
  select jsonb_agg(jsonb_build_object('id', r.id, 'para', '55' || public.fone_nacional(e.telefone),
      'nome', split_part(trim(regexp_replace(e.cli, '\s+', ' ', 'g')), ' ', 1),
      'negocio', trim(regexp_replace(e.neg, '\s+', ' ', 'g')),
      'dia', (array['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'])[extract(dow from e.inicio at time zone e.fuso)::int + 1]
             || ', ' || to_char(e.inicio at time zone e.fuso, 'DD/MM'),
      'hora', to_char(e.inicio at time zone e.fuso, 'HH24:MI')) order by e.inicio)
    into v_itens from res r join esc e on e.id = r.agendamento_id;
  return jsonb_build_object('modelo', c.modelo, 'idioma', c.idioma, 'itens', coalesce(v_itens, '[]'::jsonb));
end $$;

-- p_situacao: enviado | falhou | incerto | devolver (a Meta nem recebeu; tenta de novo na próxima rodada)
create function public.registra_envio(p_id uuid, p_situacao text, p_wamid text default null, p_erro text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare e public.mensagens_envios;
begin
  if p_situacao = 'devolver' then delete from public.mensagens_envios where id = p_id and status = 'reservado'; return; end if;
  update public.mensagens_envios set wamid = coalesce(p_wamid, wamid), erro = left(p_erro, 300),
         status = case when status = 'reservado' then p_situacao else status end
   where id = p_id returning * into e;
  if e.status in ('enviado', 'entregue', 'lido') then
    update public.agendamentos set lembrete_em = now() where id = e.agendamento_id and inicio = e.inicio;
  end if;
end $$;

-- avisos de entrega da Meta: podem chegar repetidos e fora de ordem
create function public.status_envio(p_wamid text, p_ref text, p_status text, p_erro text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare e public.mensagens_envios; v text; ordem text[] := array['reservado', 'incerto', 'enviado', 'entregue', 'lido'];
begin
  v := case p_status when 'sent' then 'enviado' when 'delivered' then 'entregue' when 'read' then 'lido' when 'failed' then 'falhou' end;
  if v is null then return; end if;
  select * into e from public.mensagens_envios where wamid = p_wamid for update;
  if e.id is null and p_ref ~ '^[0-9a-f-]{36}$' then
    select * into e from public.mensagens_envios where id = p_ref::uuid for update;
  end if;
  if e.id is null or e.status = 'falhou' then return; end if;
  if v = 'falhou' then
    update public.mensagens_envios set status = v, erro = left(p_erro, 300), wamid = coalesce(wamid, p_wamid) where id = e.id;
    update public.agendamentos set lembrete_em = null where id = e.agendamento_id and inicio = e.inicio;
  elsif array_position(ordem, v) > array_position(ordem, e.status) then
    update public.mensagens_envios set status = v, wamid = coalesce(wamid, p_wamid) where id = e.id;
    update public.agendamentos set lembrete_em = coalesce(lembrete_em, now()) where id = e.agendamento_id and inicio = e.inicio;
  end if;
end $$;

-- ---------- resposta do cliente ----------
-- Devolve o texto para responder, ou nulo para ficar quieto.
create function public.recebe_resposta(p_msg text, p_de text, p_contexto text, p_texto text) returns text
language plpgsql security definer set search_path to '' as $$
declare e public.mensagens_envios; c public.mensagens_config; v_chave text := public.fone_chave(p_de); v_txt text; v_quer text;
        v_abertos int; v_neg public.negocios; v_link text; v_out text; v_mudou boolean; v_mes timestamptz;
begin
  insert into public.mensagens_recebidas (msg_id, fone_chave) values (p_msg, v_chave) on conflict do nothing;
  if not found then return null; end if;
  v_txt := trim(regexp_replace(translate(lower(coalesce(p_texto, '')), 'áàâãéêíóôõúç', 'aaaaeeiooouc'), '[^a-z ]', '', 'g'));

  if v_txt in ('sair', 'parar', 'stop', 'descadastrar') then
    if v_chave is null then return null; end if;
    update public.clientes set aceita_lembrete = false, aceite_lembrete_em = null, aceite_lembrete_origem = null
     where public.fone_chave(telefone) = v_chave and aceita_lembrete;
    update public.clientes cl set aceita_avisos = false, aceite_avisos_em = null, aceite_avisos_origem = null
     where public.fone_chave(cl.telefone) = v_chave and cl.aceita_avisos
       and exists (select 1 from public.mensagens_envios x where x.negocio_id = cl.negocio_id and x.fone_chave = v_chave);
    v_out := 'Pronto, você não vai mais receber lembretes automáticos por aqui.';
  else
    select * into e from public.mensagens_envios where wamid = p_contexto;
    if e.id is null and v_chave is not null then
      select count(*) into v_abertos from public.mensagens_envios x
       where x.fone_chave = v_chave and x.status in ('enviado', 'entregue', 'lido') and x.inicio > now();
      select * into e from public.mensagens_envios x
       where x.fone_chave = v_chave and x.status <> 'falhou' and x.criado_em > now() - interval '3 days' order by x.criado_em desc limit 1;
    end if;
    if e.id is null then return null; end if;                       -- não é cliente de lembrete: não responde
    select * into v_neg from public.negocios where id = e.negocio_id;
    v_link := case when public.fone_nacional(v_neg.whatsapp) is not null then ' https://wa.me/55' || public.fone_nacional(v_neg.whatsapp) else '' end;
    v_quer := case when v_txt in ('confirmar', 'confirmo', 'confirmado', 'sim', 'ok') then 'confirmou'
                   when v_txt in ('nao vou conseguir', 'nao vou', 'nao posso', 'nao', 'cancelar') then 'nao_vai' end;
    if v_quer is not null and coalesce(v_abertos, 1) > 1 then
      v_out := 'Você tem mais de um horário. Toque no botão do lembrete que quer responder.';
    elsif v_quer is not null then
      if e.resposta is not distinct from v_quer then return null; end if;
      update public.agendamentos set confirmado_em = case when v_quer = 'confirmou' then now() end
       where id = e.agendamento_id and inicio = e.inicio and status = 'marcado' and inicio > now();
      v_mudou := found;
      if v_mudou then
        update public.mensagens_envios set resposta = v_quer, respondeu_em = now() where id = e.id;
        v_out := case v_quer when 'confirmou' then 'Horário confirmado. ' || v_neg.nome || ' espera você!'
                 else 'Tudo bem, ' || v_neg.nome || ' vai ver o seu aviso. Para remarcar, fale direto com eles.' || v_link end;
      else
        v_out := 'Esse horário mudou ou já passou. Fale com ' || v_neg.nome || '.' || v_link;
      end if;
    else
      -- outro assunto: orienta uma vez por dia
      if exists (select 1 from public.mensagens_recebidas r where r.fone_chave = v_chave and r.respondida and r.criado_em > now() - interval '24 hours') then return null; end if;
      v_out := 'Este número só envia lembretes. Para falar com ' || v_neg.nome || ', use o WhatsApp deles.' || v_link;
    end if;
  end if;

  select * into c from public.mensagens_config;
  v_mes := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  if (select count(*) from public.mensagens_recebidas where respondida and criado_em >= v_mes) >= c.limite_respostas_mes then return null; end if;
  update public.mensagens_recebidas set respondida = true where msg_id = p_msg;
  return v_out;
end $$;

-- ---------- relógio ----------
-- Senha interna entre o relógio do banco e a função de envio; ninguém precisa digitar.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'chave_lembretes', 'Agendaí: libera a função de lembretes');
create function public.confere_chave_lembretes(p text) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(extensions.digest(p, 'sha256') = extensions.digest((select decrypted_secret from vault.decrypted_secrets where name = 'chave_lembretes'), 'sha256'), false)
$$;
create function public.disparar_lembretes() returns void
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.mensagens_recebidas where criado_em < now() - interval '40 days';
  if not (select ligado from public.mensagens_config) then return; end if;
  perform net.http_post(url := 'https://nmwooowqezuvimrbggsi.supabase.co/functions/v1/whatsapp',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-agendai-chave', (select decrypted_secret from vault.decrypted_secrets where name = 'chave_lembretes')),
    body := '{"acao":"lembretes"}'::jsonb, timeout_milliseconds := 60000);
end $$;
select cron.schedule('agendai-lembretes', '*/15 * * * *', 'select public.disparar_lembretes()');

-- ---------- quem pode chamar o quê ----------
revoke execute on function public.lembrete_disponivel(uuid), public.lembretes_auto(uuid), public.pega_lembretes(int),
  public.registra_envio(uuid, text, text, text), public.status_envio(text, text, text, text), public.recebe_resposta(text, text, text, text),
  public.confere_chave_lembretes(text), public.disparar_lembretes() from public, anon, authenticated;
grant execute on function public.lembretes_auto(uuid) to authenticated;
grant execute on function public.pega_lembretes(int), public.registra_envio(uuid, text, text, text), public.status_envio(text, text, text, text),
  public.recebe_resposta(text, text, text, text), public.confere_chave_lembretes(text) to service_role;

-- ---------- página do cliente ----------
-- pagina_publica avisa se o lembrete automático está ligado; agendar_publico ganha p_lembrete (caixinha de aceite).
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.pagina_publica'::regproc);
  n := replace(d, '''agendar_por'', n.agendar_por)', '''agendar_por'', n.agendar_por, ''lembrete_auto'', n.lembrete_auto and public.lembrete_disponivel(n.id))');
  if n = d then raise exception 'pagina_publica mudou'; end if;
  execute n;

  d := pg_get_functiondef('public.agendar_publico'::regproc);
  n := replace(d, 'p_aceite boolean DEFAULT false)', 'p_aceite boolean DEFAULT false, p_lembrete boolean DEFAULT false)');
  if n = d then raise exception 'agendar_publico mudou'; end if;
  d := n;
  n := replace(d, '  v_ini := (p_dia + p_horario)', '  if coalesce(p_lembrete, false) then
    update public.clientes set aceita_lembrete = true, aceite_lembrete_em = now(), aceite_lembrete_origem = ''link'' where id = v_cli;
  end if;

  v_ini := (p_dia + p_horario)');
  if n = d then raise exception 'agendar_publico mudou (2)'; end if;
  drop function public.agendar_publico(text, uuid, date, time without time zone, text, text, uuid, boolean);
  execute n;
end $m$;
revoke execute on function public.agendar_publico(text, uuid, date, time without time zone, text, text, uuid, boolean, boolean) from public;
grant execute on function public.agendar_publico(text, uuid, date, time without time zone, text, text, uuid, boolean, boolean) to anon, authenticated, service_role;
