-- O funcionário marca horário na própria agenda (29/12/2026). Aplicar depois de migracao_mudar_horario.sql.
-- Ele só marca para si, só os serviços que faz e só em horário livre. Continua sem ver preços e sem a lista de clientes:
-- digita o nome e o WhatsApp, e o cadastro com esse número é reaproveitado se já existir.
alter table public.agendamentos add column marcado_por text;   -- nome de quem marcou, quando não foi o administrador

create function public.marcar_na_minha_agenda(p_negocio uuid, p_servico uuid, p_dia date, p_horario time, p_nome text, p_telefone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_neg public.negocios; v_pro public.profissionais; v_tel text; v_nome text; v_hoje date; v_ini timestamptz;
        v_cli uuid; v_cli_nome text; v_ag uuid; v_val numeric; v_sinal numeric := 0; v_ate timestamptz;
begin
  select * into v_pro from public.profissionais
   where negocio_id = p_negocio and user_id = auth.uid() and ativo order by criado_em limit 1;
  if v_pro.id is null or not public.is_membro(p_negocio) then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  select * into v_neg from public.negocios where id = p_negocio;
  if v_neg.status_assinatura not in ('teste', 'ativa') then
    raise exception 'Não dá para marcar horários agora. Fale com o administrador.';
  end if;

  v_nome := left(trim(coalesce(p_nome, '')), 120);
  if length(v_nome) < 2 then raise exception 'Informe o nome'; end if;
  v_tel := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  if length(v_tel) in (12, 13) and v_tel like '55%' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11) then raise exception 'Informe o WhatsApp com DDD'; end if;

  v_hoje := (now() at time zone v_neg.fuso)::date;
  if p_dia is null or p_horario is null then raise exception 'Escolha o dia e a hora'; end if;
  if p_dia < v_hoje then raise exception 'Escolha um dia a partir de hoje'; end if;
  if p_dia > v_hoje + 180 then raise exception 'Escolha um dia nos próximos 6 meses'; end if;

  perform public.libera_sinais(v_neg.id);
  if not exists (select 1 from public.horarios_livres(v_neg.slug, p_servico, p_dia, v_pro.id) h where h.horario = p_horario) then
    raise exception 'Esse horário não está mais disponível. Escolha outro.';
  end if;

  -- cadastro com o mesmo número (com ou sem o 55): não duplica nem muda o nome que o administrador guardou
  select id, nome into v_cli, v_cli_nome from public.clientes
   where negocio_id = v_neg.id and telefone in (v_tel, '55' || v_tel) order by telefone = v_tel desc limit 1;
  if v_cli is null then
    insert into public.clientes (negocio_id, nome, telefone) values (v_neg.id, v_nome, v_tel)
      on conflict (negocio_id, telefone) do update set telefone = excluded.telefone
      returning id, nome into v_cli, v_cli_nome;
  end if;

  v_ini := (p_dia + p_horario) at time zone v_neg.fuso;
  begin
    insert into public.agendamentos (negocio_id, cliente_id, servico_id, profissional_id, inicio, fim, origem, marcado_por)
      values (v_neg.id, v_cli, p_servico, v_pro.id, v_ini, v_ini + interval '1 minute', 'painel', v_pro.nome)   -- o gatilho calcula o fim e o preço
      returning id, valor into v_ag, v_val;
  exception when exclusion_violation then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.';
  end;

  -- mesma regra do link: com o sinal ligado, o horário fica guardado esperando o pagamento
  if v_neg.sinal_ativo and v_val > 0 then
    update public.agendamentos set sinal = round(v_val * v_neg.sinal_pct / 100, 2) where id = v_ag
      returning sinal, sinal_ate into v_sinal, v_ate;
  end if;

  return jsonb_build_object('id', v_ag, 'cliente', v_cli_nome, 'sinal', v_sinal, 'sinal_ate', v_ate);
end $$;
revoke execute on function public.marcar_na_minha_agenda(uuid, uuid, date, time, text, text) from public, anon, authenticated;
grant execute on function public.marcar_na_minha_agenda(uuid, uuid, date, time, text, text) to authenticated;

-- a agenda do funcionário passa a trazer os serviços que ele faz, com o tempo dele e sem o preço
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.minha_agenda'::regproc);
  n := replace(d, '''fecha'', v_pro.fecha)', '''fecha'', v_pro.fecha,
      ''servicos'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', s.id, ''nome'', s.nome,
          ''dur'', coalesce((v_pro.precos -> s.id::text ->> ''dur'')::int, s.duracao_min)) order by s.nome), ''[]''::jsonb)
        from public.servicos s where s.negocio_id = p_negocio and s.ativo
          and (cardinality(v_pro.servicos) = 0 or s.id = any (v_pro.servicos))))');
  if n = d then raise exception 'minha_agenda mudou'; end if;
  execute n;
end $m$;
