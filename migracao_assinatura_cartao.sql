-- Assinatura no cartão: o aviso do Asaas é ligado ao negócio pela referência ou pelo número da página de pagamento,
-- e não só pelo cliente (na página do cartão, o cliente é criado pelo próprio Asaas).
-- Aplicar depois de migracao_assinatura.sql. Para voltar atrás: recriar a função com o corpo de lá.
create or replace function public.assinatura_evento(p_id text, p_tipo text, p jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare a public.assinaturas; v_sub text; v_st text; v_vence date; v_ant text; v_res text := 'ok'; v_nova boolean; v_cli text;
begin
  insert into public.assinatura_eventos (id, tipo) values (p_id, p_tipo) on conflict do nothing;
  if not found then return 'repetido'; end if;

  -- no cartão, o cliente é criado pela página do Asaas: quem diz de que negócio é o aviso é a nossa referência ou o número da página
  select * into a from public.assinaturas where checkout_ref = p ->> 'checkoutSession' or negocio_id::text = p ->> 'externalReference' or cliente_ref = p ->> 'customer'
    order by coalesce(checkout_ref = p ->> 'checkoutSession', false) desc, coalesce(negocio_id::text = p ->> 'externalReference', false) desc limit 1 for update;
  -- no cartão, a assinatura nasce no Asaas depois que a pessoa paga: o primeiro aviso dela é que a liga ao negócio.
  -- Aviso atrasado de uma assinatura antiga (já tem cobrança guardada aqui) não conta.
  v_sub := case when p_tipo like 'SUBSCRIPTION_%' then p ->> 'id' else p ->> 'subscription' end;
  v_nova := a.assinatura_ref is null and a.forma = 'cartao' and v_sub is not null
    and p_tipo in ('SUBSCRIPTION_CREATED', 'PAYMENT_CREATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED')
    and not exists (select 1 from public.pagamentos_assinatura x where x.negocio_id = a.negocio_id and x.assinatura_ref = v_sub);
  v_cli := case when exists (select 1 from public.assinaturas x where x.cliente_ref = p ->> 'customer' and x.negocio_id <> a.negocio_id) then a.cliente_ref else coalesce(p ->> 'customer', a.cliente_ref) end;
  if a.negocio_id is null then v_res := 'cliente desconhecido';

  elsif p_tipo like 'SUBSCRIPTION_%' then
    if v_nova then
      update public.assinaturas set assinatura_ref = v_sub, cancelada_em = null, cliente_ref = v_cli where negocio_id = a.negocio_id;
    elsif p_tipo in ('SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED') and a.assinatura_ref = v_sub then
      update public.assinaturas set cancelada_em = coalesce(cancelada_em, now()) where negocio_id = a.negocio_id;
    else v_res := 'sem efeito'; end if;

  elsif p_tipo like 'PAYMENT_%' and p ->> 'subscription' is not null then
    v_vence := (p ->> 'dueDate')::date;
    v_st := case
      when p_tipo in ('PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED') then 'pago'
      when p_tipo in ('PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED') then 'estornado'
      when p_tipo = 'PAYMENT_DELETED' then 'cancelado'
      when p_tipo in ('PAYMENT_OVERDUE', 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_REPROVED_BY_RISK_ANALYSIS') then 'falhou'
      when p_tipo in ('PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_RESTORED') then 'pendente' end;
    if v_st is null then v_res := 'sem efeito';
    else
      if v_nova then
        update public.assinaturas set assinatura_ref = v_sub, cancelada_em = null, cliente_ref = v_cli where negocio_id = a.negocio_id;
      elsif a.assinatura_ref is distinct from v_sub then v_res := 'outra assinatura'; end if;
      select status into v_ant from public.pagamentos_assinatura where gateway = 'asaas' and gateway_ref = p ->> 'id';
      -- avisos fora de ordem: "criada", "alterada" ou "vencida" não desfazem um pagamento que já entrou
      if v_ant in ('pago', 'estornado') and v_st in ('pendente', 'falhou', 'cancelado') then v_st := v_ant; end if;
      if v_ant = 'estornado' then v_st := v_ant; end if;
      insert into public.pagamentos_assinatura (negocio_id, plano_id, valor, status, gateway, gateway_ref, assinatura_ref, vence, fatura_url, periodo_inicio, periodo_fim)
      values (a.negocio_id, a.plano_id, coalesce((p ->> 'value')::numeric, 0), v_st, 'asaas', p ->> 'id', v_sub, v_vence, p ->> 'invoiceUrl', v_vence, (v_vence + interval '1 month')::date)
      on conflict (gateway, gateway_ref) do update set status = excluded.status, valor = excluded.valor, vence = excluded.vence,
        fatura_url = coalesce(excluded.fatura_url, public.pagamentos_assinatura.fatura_url), periodo_inicio = excluded.periodo_inicio, periodo_fim = excluded.periodo_fim;
      update public.assinaturas set pago_ate = (select max(periodo_fim) from public.pagamentos_assinatura where negocio_id = a.negocio_id and status = 'pago')
        where negocio_id = a.negocio_id;
      if v_st = 'pago' and v_ant is distinct from 'pago' then
        update public.negocios set plano_id = a.plano_id where id = a.negocio_id;
      end if;
    end if;
  else v_res := 'sem efeito'; end if;

  if a.negocio_id is not null then perform public.atualiza_assinaturas(a.negocio_id); end if;
  update public.assinatura_eventos set resultado = v_res where id = p_id;
  return v_res;
end $$;
revoke all on function public.assinatura_evento(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.assinatura_evento(text, text, jsonb) to service_role;
