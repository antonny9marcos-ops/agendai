-- Trocar o procedimento na comanda aberta, sem cancelar o agendamento (30/12/2026, pedido do usuário).
-- Aplicar depois de migracao_varios_procedimentos.sql e antes de publicar o app. O app antigo continua funcionando.
do $m$
declare d text; n text;
begin
  -- atendimento que já aconteceu: trocar o serviço não mexe no tempo que ficou na agenda
  d := pg_get_functiondef('public.prepara_agendamento'::regproc);
  n := replace(d, 'or new.servico_id is distinct from old.servico_id or', 'or (new.servico_id is distinct from old.servico_id and new.status = ''marcado'') or');
  if n = d then raise exception 'prepara_agendamento mudou'; end if;
  execute n;

  -- o funcionário também troca, só na comanda aberta dos próprios atendimentos; fica anotado para o administrador
  d := pg_get_functiondef('public.salvar_minha_comanda'::regproc);
  n := replace(d, 'p_receber boolean DEFAULT false)', 'p_receber boolean DEFAULT false, p_servico uuid DEFAULT NULL::uuid)');
  if n = d then raise exception 'salvar_minha_comanda mudou (1)'; end if;
  d := n;
  n := replace(d, '  if jsonb_typeof(coalesce(p_itens,', '  if p_servico is not null and p_servico <> a.servico_id then
    if not exists (select 1 from public.servicos s where s.id = p_servico and s.negocio_id = a.negocio_id and s.ativo) then
      raise exception ''Este serviço não está mais disponível. Escolha outro.'';
    end if;
    v_log := jsonb_build_object(''servico_de'', (select nome from public.servicos where id = a.servico_id), ''servico'', (select nome from public.servicos where id = p_servico));
  end if;
  if jsonb_typeof(coalesce(p_itens,');
  if n = d then raise exception 'salvar_minha_comanda mudou (2)'; end if;
  d := n;
  n := replace(d, 'update public.agendamentos set valor = v_valor,', 'update public.agendamentos set servico_id = coalesce(p_servico, servico_id), valor = v_valor,');
  if n = d then raise exception 'salvar_minha_comanda mudou (3)'; end if;
  drop function public.salvar_minha_comanda(uuid, numeric, jsonb, numeric, numeric, numeric, jsonb, boolean);
  execute n;
end $m$;
revoke execute on function public.salvar_minha_comanda(uuid, numeric, jsonb, numeric, numeric, numeric, jsonb, boolean, uuid) from public, anon, authenticated;
grant execute on function public.salvar_minha_comanda(uuid, numeric, jsonb, numeric, numeric, numeric, jsonb, boolean, uuid) to authenticated;
