-- Sinal para marcar horário (29/12/2026).
-- O cliente marca, paga parte do valor por Pix e o administrador confere e confirma.
-- Nasce DESLIGADO (negocios.sinal_ativo = false): quem não ligar em Ajustes não vê mudança nenhuma.
-- Sem pagar no prazo (padrão 4 horas) o horário volta a ficar livre. Quem avisou que pagou não perde
-- o horário sozinho: fica esperando o administrador conferir.
-- O valor do sinal pode ser mudado pelo administrador e pelo funcionário que atende.

-- ---------- colunas ----------
alter table public.negocios
  add column sinal_ativo boolean not null default false,
  add column sinal_pct int not null default 50 check (sinal_pct between 1 and 100),
  add column sinal_pix text not null default '' check (length(sinal_pix) <= 140),
  add column sinal_prazo_min int not null default 240 check (sinal_prazo_min between 30 and 2880),
  add column sinal_devolve_h int not null default 24 check (sinal_devolve_h between 0 and 168),
  add constraint negocios_sinal_exige_pix check (not sinal_ativo or length(trim(sinal_pix)) >= 5);

alter table public.agendamentos
  add column sinal numeric not null default 0 check (sinal >= 0 and sinal <= 999999),
  add column sinal_ate timestamptz,           -- até quando o horário fica guardado sem pagar
  add column sinal_avisado_em timestamptz,    -- o cliente disse que pagou
  add column sinal_em timestamptz,            -- o administrador conferiu e confirmou
  add column sinal_forma text not null default 'pix' check (sinal_forma in ('pix', 'dinheiro', 'debito', 'credito', 'outro')),
  add column sinal_devolvido_em timestamptz,
  add column sinal_mudou_em timestamptz,
  add column sinal_mudou_por text;
create index agendamentos_sinal_ate_idx on public.agendamentos (sinal_ate)
  where status = 'marcado' and sinal > 0 and sinal_em is null and sinal_avisado_em is null;

-- ---------- prazo ----------
create function public.prepara_sinal() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.sinal := round(new.sinal, 2);
  if new.sinal = 0 then
    new.sinal_ate := null; new.sinal_avisado_em := null; new.sinal_em := null; new.sinal_devolvido_em := null;
    return new;
  end if;
  if new.status = 'marcado' and new.sinal_em is null then
    if tg_op = 'UPDATE' and old.status = 'cancelado' then new.sinal_ate := null; new.sinal_avisado_em := null; end if;
    if new.sinal_ate is null and new.sinal_avisado_em is null and new.inicio > now() then
      new.sinal_ate := now() + make_interval(mins => (select sinal_prazo_min from public.negocios where id = new.negocio_id));
    end if;
    if new.sinal_ate > new.inicio then new.sinal_ate := new.inicio; end if;
  end if;
  return new;
end $$;
-- o nome vem depois de tg_prepara_agendamento na ordem alfabética: o valor já está pronto
create trigger tg_sinal_agendamento before insert or update on public.agendamentos
  for each row execute function public.prepara_sinal();

-- solta os horários com sinal vencido (relógio de 5 em 5 minutos e a cada pedido no link)
create function public.libera_sinais(p_negocio uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.agendamentos set status = 'cancelado'
   where status = 'marcado' and sinal > 0 and sinal_em is null and sinal_avisado_em is null
     and sinal_ate <= now() and (p_negocio is null or negocio_id = p_negocio);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- administrador e funcionário ----------
-- muda só o valor do sinal. Funcionário: apenas nos próprios horários e quando já existe sinal.
create function public.mudar_sinal(p_id uuid, p_valor numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.agendamentos; v_dono boolean; v_nome text; v_max numeric;
begin
  select * into a from public.agendamentos where id = p_id for update;
  v_dono := a.id is not null and public.is_membro(a.negocio_id, array['dono']::public.papel_membro[]);
  select p.nome into v_nome from public.profissionais p
   where p.negocio_id = a.negocio_id and p.user_id = auth.uid() and p.ativo and (v_dono or p.id = a.profissional_id) limit 1;
  if a.id is null or not (v_dono or (v_nome is not null and public.is_membro(a.negocio_id))) then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  if a.sinal = 0 and not v_dono then raise exception 'Este horário não tem sinal. Fale com o administrador.'; end if;
  if a.pago or a.status not in ('marcado', 'concluido') or a.sinal_devolvido_em is not null then
    raise exception 'O sinal deste horário não pode mais ser mudado';
  end if;
  if p_valor is null or p_valor < 0 then raise exception 'Digite o valor do sinal'; end if;
  if p_valor = 0 and a.sinal_em is not null then raise exception 'Este sinal já foi recebido. Digite um valor maior que zero.'; end if;
  select greatest(0, a.valor - a.desconto + coalesce(sum((i ->> 'valor')::numeric * coalesce((i ->> 'qtd')::numeric, 1)), 0))
    into v_max from jsonb_array_elements(a.itens) i;
  if round(p_valor, 2) > v_max then raise exception 'O sinal não pode ser maior que o valor do atendimento'; end if;
  update public.agendamentos set sinal = p_valor, sinal_mudou_em = now(), sinal_mudou_por = coalesce(v_nome, 'Administrador')
   where id = p_id and sinal <> round(p_valor, 2);
end $$;

-- o administrador conferiu o pagamento. Se o prazo já tinha vencido, o horário volta (se ainda estiver livre).
create function public.receber_sinal(p_id uuid, p_valor numeric, p_forma text default 'pix') returns void
language plpgsql security definer set search_path = '' as $$
declare a public.agendamentos;
begin
  select * into a from public.agendamentos where id = p_id for update;
  if a.id is null or not public.is_membro(a.negocio_id, array['dono']::public.papel_membro[]) then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  if a.sinal_em is not null then raise exception 'Este sinal já foi recebido'; end if;
  if a.pago or a.status not in ('marcado', 'concluido', 'cancelado') then raise exception 'O sinal deste horário não pode mais ser mudado'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Digite o valor recebido'; end if;
  if a.status = 'cancelado' then
    begin
      update public.agendamentos set status = 'marcado' where id = p_id;
    exception when exclusion_violation then
      raise exception 'O prazo venceu e outra pessoa já marcou este horário. Combine outro horário ou devolva o sinal.';
    end;
  end if;
  perform public.mudar_sinal(p_id, p_valor);
  update public.agendamentos set sinal_em = now(), sinal_forma = coalesce(p_forma, 'pix') where id = p_id;
end $$;

-- ---------- página do cliente (o id do agendamento é a chave secreta do link) ----------
create function public.sinal_publico(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'negocio', jsonb_build_object('nome', n.nome, 'tipo', n.tipo, 'slug', n.slug, 'whatsapp', n.whatsapp, 'logo', n.logo_url,
                                  'abre', n.abre, 'fecha', n.fecha),
    'servico', s.nome, 'profissional', p.nome, 'cliente', split_part(trim(c.nome), ' ', 1),
    'quando', to_char(a.inicio at time zone n.fuso, 'YYYY-MM-DD HH24:MI'),
    'valor', a.valor, 'sinal', a.sinal, 'devolve_h', n.sinal_devolve_h, 'situacao', x.sit,
    'ate', case when x.sit = 'aguardando' then to_char(a.sinal_ate at time zone n.fuso, 'YYYY-MM-DD HH24:MI') end,
    'pix', case when x.sit = 'aguardando' then n.sinal_pix end)
  from public.agendamentos a
  join public.negocios n on n.id = a.negocio_id and n.status_assinatura in ('teste', 'ativa')
  join public.clientes c on c.id = a.cliente_id
  join public.servicos s on s.id = a.servico_id
  join public.profissionais p on p.id = a.profissional_id
  cross join lateral (select case
      when a.status in ('concluido', 'falta') then 'passou'
      when a.status = 'cancelado' and a.sinal > 0 and a.sinal_em is null and a.sinal_avisado_em is null and a.sinal_ate <= now() then 'vencido'
      when a.status = 'cancelado' then 'cancelado'
      when a.sinal = 0 or a.sinal_em is not null then 'confirmado'
      when a.sinal_avisado_em is not null then 'avisado'
      when a.sinal_ate <= now() then 'vencido'
      else 'aguardando' end as sit) x
  where a.id = p_id;
$$;

create function public.sinal_avisar(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.agendamentos set sinal_avisado_em = now()
   where id = p_id and status = 'marcado' and sinal > 0 and sinal_em is null and sinal_avisado_em is null
     and (sinal_ate is null or sinal_ate > now());
  return public.sinal_publico(p_id);
end $$;

-- ---------- funções que já existiam ----------
do $m$
declare d text; n text;
begin
  -- a página do cliente avisa do sinal antes de marcar (a chave Pix só aparece depois)
  d := pg_get_functiondef('public.pagina_publica'::regproc);
  n := replace(d, '''agendar_por'', n.agendar_por,', '''agendar_por'', n.agendar_por, ''sinal'', case when n.sinal_ativo then
                                    jsonb_build_object(''pct'', n.sinal_pct, ''prazo_min'', n.sinal_prazo_min, ''devolve_h'', n.sinal_devolve_h) end,');
  if n = d then raise exception 'pagina_publica mudou'; end if;
  execute n;

  -- horário com sinal vencido já conta como livre
  d := pg_get_functiondef('public.horarios_livres'::regproc);
  n := replace(d, 'a.status <> ''cancelado''', 'a.status <> ''cancelado''
        and not (a.status = ''marcado'' and a.sinal > 0 and a.sinal_em is null and a.sinal_avisado_em is null and coalesce(a.sinal_ate <= now(), false))');
  if n = d then raise exception 'horarios_livres mudou'; end if;
  execute n;

  d := pg_get_functiondef('public.agendar_publico'::regproc);
  n := replace(d, 'c_por_negocio constant int := 40;', 'c_por_negocio constant int := 40;
  v_sinal numeric := 0; v_ate timestamptz;');
  if n = d then raise exception 'agendar_publico mudou'; end if;
  d := n;
  n := replace(d, '  v_hoje := (now() at time zone v_neg.fuso)::date;', '  perform public.libera_sinais(v_neg.id);
  v_hoje := (now() at time zone v_neg.fuso)::date;');
  if n = d then raise exception 'agendar_publico mudou (2)'; end if;
  d := n;
  n := replace(d, '  insert into public.link_tentativas (negocio_id, origem_hash)', '  if v_neg.sinal_ativo and v_val > 0 then
    update public.agendamentos set sinal = round(v_val * v_neg.sinal_pct / 100, 2) where id = v_ag
      returning sinal, sinal_ate into v_sinal, v_ate;
  end if;

  insert into public.link_tentativas (negocio_id, origem_hash)');
  if n = d then raise exception 'agendar_publico mudou (3)'; end if;
  d := n;
  n := replace(d, '''valor'', v_val,', '''valor'', v_val, ''sinal'', v_sinal, ''sinal_ate'', v_ate,');
  if n = d then raise exception 'agendar_publico mudou (4)'; end if;
  execute n;

  -- o funcionário vê só o sinal dos próprios horários (nenhum outro valor)
  d := pg_get_functiondef('public.minha_agenda'::regproc);
  n := replace(d, '''servico'', s.nome,', '''servico'', s.nome, ''sinal'', a.sinal,
        ''sinal_sit'', case when a.sinal = 0 then null when a.sinal_devolvido_em is not null then ''devolvido''
          when a.sinal_em is not null then ''recebido'' when a.sinal_avisado_em is not null then ''avisado'' else ''aguardando'' end,
        ''sinal_edita'', a.sinal > 0 and not a.pago and a.status in (''marcado'', ''concluido'') and a.sinal_devolvido_em is null,');
  if n = d then raise exception 'minha_agenda mudou'; end if;
  execute n;

  -- lembrete automático só para horário confirmado
  d := pg_get_functiondef('public.pega_lembretes'::regproc);
  n := replace(d, 'a.confirmado_em is null', 'a.confirmado_em is null and (a.sinal = 0 or a.sinal_em is not null)');
  if n = d then raise exception 'pega_lembretes mudou'; end if;
  execute n;
end $m$;

-- ---------- quem pode chamar ----------
revoke execute on function public.prepara_sinal(), public.libera_sinais(uuid), public.mudar_sinal(uuid, numeric),
  public.receber_sinal(uuid, numeric, text), public.sinal_publico(uuid), public.sinal_avisar(uuid) from public, anon, authenticated;
grant execute on function public.mudar_sinal(uuid, numeric), public.receber_sinal(uuid, numeric, text) to authenticated;
grant execute on function public.sinal_publico(uuid), public.sinal_avisar(uuid) to anon, authenticated;

select cron.schedule('agendai-sinais', '*/5 * * * *', 'select public.libera_sinais()');
