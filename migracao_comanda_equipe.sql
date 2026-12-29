-- O funcionário usa a comanda como o administrador, só nos próprios atendimentos (29/12/2026, decisão do usuário).
-- Aplicar depois de migracao_equipe_marca.sql. Ele continua sem ler as tabelas: tudo passa pelas funções abaixo.
-- Cancelar a comanda é só do administrador: o funcionário não reabre nem desfaz um atendimento concluído.
-- Comissão, financeiro, lista de clientes e atendimentos dos outros continuam só com o administrador.
alter table public.agendamentos add column comanda_log jsonb not null default '[]'::jsonb;   -- o que o funcionário mudou: [{por, em, valor_de, valor, recebeu, fechou...}]

-- o atendimento, se for da pessoa que está logada (trava a linha até o fim)
create function public.meu_atendimento(p_id uuid) returns public.agendamentos
language plpgsql security definer set search_path = '' as $$
declare a public.agendamentos;
begin
  select x.* into a from public.agendamentos x
    join public.profissionais p on p.id = x.profissional_id and p.user_id = auth.uid() and p.ativo
   where x.id = p_id and public.is_membro(x.negocio_id) for update of x;
  if a.id is null then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
  return a;
end $$;

create function public.anota_comanda(p_id uuid, p_pro uuid, p_dados jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.agendamentos set comanda_log = (select coalesce(jsonb_agg(l.e order by l.n), '[]'::jsonb) from (
      select t.e, t.n from jsonb_array_elements(comanda_log || jsonb_build_array(
          jsonb_build_object('por', (select nome from public.profissionais where id = p_pro), 'em', now()) || p_dados))
        with ordinality t(e, n) order by t.n desc limit 40) l)
   where id = p_id;
$$;

-- salva a comanda aberta e, com p_receber, soma os pagamentos novos e fecha quando cobrem o total.
-- Os pagamentos já feitos nunca são trocados por aqui: só entram novos.
create function public.salvar_minha_comanda(p_id uuid, p_valor numeric, p_itens jsonb, p_desconto numeric, p_gorjeta numeric,
  p_sinal numeric, p_novos jsonb default '[]'::jsonb, p_receber boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.agendamentos; v_itens jsonb; v_valor numeric; v_desc numeric; v_gorj numeric; v_sin numeric; v_sin_ant numeric;
        v_bruto numeric; v_total numeric; v_falta numeric; v_novos jsonb := '[]'::jsonb; v_soma numeric := 0; v_fecha boolean := false; v_log jsonb := '{}'::jsonb;
begin
  a := public.meu_atendimento(p_id);
  if a.status <> 'concluido' then raise exception 'Conclua o atendimento antes de abrir a comanda'; end if;
  if a.pago then raise exception 'Esta comanda já está fechada. Para mudar, fale com o administrador.'; end if;
  v_valor := round(p_valor, 2); v_gorj := round(coalesce(p_gorjeta, 0), 2); v_sin := round(coalesce(p_sinal, 0), 2);
  if v_valor is null or v_valor < 0 or v_valor > 999999 or coalesce(p_desconto, 0) < 0 or v_gorj < 0 or v_gorj > 999999 or v_sin < 0 then
    raise exception 'Confira os valores da comanda';
  end if;

  if jsonb_typeof(coalesce(p_itens, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_novos, '[]'::jsonb)) <> 'array' then
    raise exception 'Confira os itens da comanda';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) i
              where coalesce(i ->> 'tipo', '') not in ('servico', 'produto', 'outro') or length(trim(coalesce(i ->> 'nome', ''))) = 0
                 or coalesce((i ->> 'valor')::numeric, -1) not between 0 and 999999 or coalesce((i ->> 'qtd')::numeric, 0) not between 1 and 999) then
    raise exception 'Confira os itens da comanda';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', i ->> 'tipo', 'ref', i ->> 'ref', 'nome', left(trim(i ->> 'nome'), 80),
           'valor', round((i ->> 'valor')::numeric, 2), 'qtd', round((i ->> 'qtd')::numeric)) order by n), '[]'::jsonb)
    into v_itens from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) with ordinality t(i, n);

  select v_valor + coalesce(sum((i ->> 'valor')::numeric * (i ->> 'qtd')::numeric), 0) into v_bruto from jsonb_array_elements(v_itens) i;
  v_desc := least(round(coalesce(p_desconto, 0), 2), v_bruto);
  v_total := v_bruto - v_desc;
  v_sin_ant := case when a.sinal_em is not null and a.sinal_devolvido_em is null then a.sinal else 0 end;
  if v_sin > v_total + v_gorj then raise exception 'O sinal passa do total da comanda. Confira o valor.'; end if;
  v_falta := greatest(0, v_total + v_gorj - v_sin - (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(a.pagamentos) x));

  if p_receber then
    if exists (select 1 from jsonb_array_elements(coalesce(p_novos, '[]'::jsonb)) x
                where coalesce(x ->> 'forma', '') not in ('pix', 'dinheiro', 'debito', 'credito', 'outro') or coalesce((x ->> 'valor')::numeric, 0) <= 0) then
      raise exception 'Confira os valores recebidos';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('forma', x ->> 'forma', 'valor', round((x ->> 'valor')::numeric, 2), 'em', now()) order by n), '[]'::jsonb),
           coalesce(sum(round((x ->> 'valor')::numeric, 2)), 0)
      into v_novos, v_soma from jsonb_array_elements(coalesce(p_novos, '[]'::jsonb)) with ordinality t(x, n);
    if v_soma > v_falta then raise exception 'O valor recebido passa do que falta. Confira os valores.'; end if;
    if v_soma = 0 and v_falta > 0 then raise exception 'Digite o valor recebido na comanda'; end if;
    v_fecha := v_soma >= v_falta;
  end if;

  update public.agendamentos set valor = v_valor, itens = v_itens, desconto = v_desc, gorjeta = v_gorj,
         pagamentos = pagamentos || v_novos, pago = v_fecha, pago_em = case when v_fecha then now() end where id = p_id;
  if v_sin <> v_sin_ant then
    update public.agendamentos set sinal = v_sin, sinal_em = case when v_sin > 0 then coalesce(a.sinal_em, now()) end, sinal_devolvido_em = null,
           sinal_mudou_em = now(), sinal_mudou_por = (select nome from public.profissionais where id = a.profissional_id) where id = p_id;
    v_log := v_log || jsonb_build_object('sinal_de', v_sin_ant, 'sinal', v_sin);
  end if;

  if v_valor <> a.valor then v_log := v_log || jsonb_build_object('valor_de', a.valor, 'valor', v_valor); end if;
  if v_desc <> a.desconto then v_log := v_log || jsonb_build_object('desconto_de', a.desconto, 'desconto', v_desc); end if;
  if v_itens <> a.itens then v_log := v_log || jsonb_build_object('itens', true); end if;
  if v_soma > 0 then v_log := v_log || jsonb_build_object('recebeu', v_soma); end if;
  if v_fecha then v_log := v_log || jsonb_build_object('fechou', true); end if;
  if v_log <> '{}'::jsonb then perform public.anota_comanda(p_id, a.profissional_id, v_log); end if;
  return jsonb_build_object('pago', v_fecha);
end $$;

-- comanda de quem chegou sem horário, na própria agenda
create function public.nova_minha_comanda(p_negocio uuid, p_servico uuid, p_horario time, p_nome text, p_telefone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_neg public.negocios; v_pro public.profissionais; v_tel text; v_nome text; v_cli uuid; v_ag uuid; v_ini timestamptz;
begin
  select * into v_pro from public.profissionais
   where negocio_id = p_negocio and user_id = auth.uid() and ativo order by criado_em limit 1;
  if v_pro.id is null or not public.is_membro(p_negocio) then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  select * into v_neg from public.negocios where id = p_negocio;
  if v_neg.status_assinatura not in ('teste', 'ativa') then raise exception 'Não dá para abrir comandas agora. Fale com o administrador.'; end if;
  if p_horario is null then raise exception 'Escolha a hora em que começou'; end if;
  if not exists (select 1 from public.servicos s where s.id = p_servico and s.negocio_id = p_negocio and s.ativo
                   and (cardinality(v_pro.servicos) = 0 or s.id = any (v_pro.servicos))) then
    raise exception 'Escolha um serviço que você faz';
  end if;
  v_nome := left(trim(coalesce(p_nome, '')), 120);
  v_tel := nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '');
  if length(v_tel) in (12, 13) and v_tel like '55%' then v_tel := substr(v_tel, 3); end if;
  if v_tel is not null and length(v_tel) not in (10, 11) then raise exception 'Informe o WhatsApp com DDD ou deixe vazio'; end if;
  if v_tel is not null then
    select id into v_cli from public.clientes where negocio_id = p_negocio and telefone in (v_tel, '55' || v_tel) order by telefone = v_tel desc limit 1;
    if v_cli is null and v_nome = '' then raise exception 'Informe também o nome'; end if;
  elsif v_nome = '' then
    v_nome := 'Cliente sem cadastro';
    select id into v_cli from public.clientes where negocio_id = p_negocio and nome = v_nome and telefone is null order by criado_em limit 1;
  end if;
  if v_cli is null then
    insert into public.clientes (negocio_id, nome, telefone) values (p_negocio, v_nome, v_tel) returning id into v_cli;
  end if;
  v_ini := ((now() at time zone v_neg.fuso)::date + p_horario) at time zone v_neg.fuso;
  begin
    insert into public.agendamentos (negocio_id, cliente_id, servico_id, profissional_id, inicio, fim, status, origem, marcado_por)
      values (p_negocio, v_cli, p_servico, v_pro.id, v_ini, v_ini + interval '1 minute', 'concluido', 'balcao', v_pro.nome) returning id into v_ag;
  exception when exclusion_violation then
    raise exception 'Você já tem outro atendimento nesse horário. Mude a hora em que começou.';
  end;
  return v_ag;
end $$;

revoke execute on function public.meu_atendimento(uuid), public.anota_comanda(uuid, uuid, jsonb),
  public.salvar_minha_comanda(uuid, numeric, jsonb, numeric, numeric, numeric, jsonb, boolean),
  public.nova_minha_comanda(uuid, uuid, time, text, text) from public, anon, authenticated;
grant execute on function public.salvar_minha_comanda(uuid, numeric, jsonb, numeric, numeric, numeric, jsonb, boolean),
  public.nova_minha_comanda(uuid, uuid, time, text, text) to authenticated;

do $m$
declare d text; n text;
begin
  -- a agenda traz a comanda só dos atendimentos concluídos, e a lista de preços para acrescentar itens
  d := pg_get_functiondef('public.minha_agenda'::regproc);
  n := replace(d, '''servico'', s.nome,', '''servico'', s.nome, ''comanda'', case when a.status = ''concluido'' then jsonb_build_object(
          ''valor'', a.valor, ''itens'', a.itens, ''desconto'', a.desconto, ''gorjeta'', a.gorjeta, ''pagamentos'', a.pagamentos, ''pago'', a.pago,
          ''pago_em'', a.pago_em, ''sinal_em'', a.sinal_em, ''sinal_forma'', a.sinal_forma, ''sinal_devolvido_em'', a.sinal_devolvido_em,
          ''sinal_mudou_por'', a.sinal_mudou_por, ''telefone'', c.telefone) end,');
  if n = d then raise exception 'minha_agenda mudou'; end if;
  d := n;
  n := replace(d, '''hora_edita'', a.status in (''marcado'', ''concluido'') and not a.pago', '''hora_edita'', a.status in (''marcado'', ''concluido'')');
  if n = d then raise exception 'minha_agenda mudou (2)'; end if;
  d := n;
  n := replace(d, '''fecha'', v_pro.fecha,', '''fecha'', v_pro.fecha,
      ''catalogo'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', s.id, ''nome'', s.nome,
          ''preco'', coalesce((v_pro.precos -> s.id::text ->> ''preco'')::numeric, s.preco)) order by s.nome), ''[]''::jsonb)
        from public.servicos s where s.negocio_id = p_negocio and s.ativo),
      ''produtos'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', d.id, ''nome'', d.nome, ''preco'', d.preco) order by d.nome), ''[]''::jsonb)
        from public.produtos d where d.negocio_id = p_negocio and d.ativo),');
  if n = d then raise exception 'minha_agenda mudou (3)'; end if;
  execute n;

  -- depois de concluir há uma comanda: só o administrador desfaz (a falta marcada por engano ele ainda desfaz)
  d := pg_get_functiondef('public.minha_agenda'::regproc);
  n := replace(d, '''desfaz'', a.status in (''concluido'', ''falta'')', '''desfaz'', a.status = ''falta''');
  if n = d then raise exception 'minha_agenda mudou (4)'; end if;
  execute n;
  d := pg_get_functiondef('public.marcar_atendimento'::regproc);
  n := replace(d, 'p_status = ''marcado'' and a.status in (''concluido'', ''falta'')', 'p_status = ''marcado'' and a.status = ''falta''');
  if n = d then raise exception 'marcar_atendimento mudou'; end if;
  execute n;

  -- corrigir a hora vale também depois de fechar a comanda, como no administrador
  d := pg_get_functiondef('public.mudar_horario'::regproc);
  n := replace(d, ' or (a.pago and not v_dono)', '');
  if n = d then raise exception 'mudar_horario mudou'; end if;
  execute n;
end $m$;
