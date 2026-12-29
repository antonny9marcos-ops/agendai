-- Mudar o dia e a hora de um atendimento (29/12/2026). Aplicar depois de migracao_sinal.sql.
-- Administrador: qualquer atendimento marcado ou concluído. Funcionário: só os próprios, até a comanda fechar.
alter table public.agendamentos
  add column horario_mudou_em timestamptz,
  add column horario_mudou_por text;

create function public.mudar_horario(p_id uuid, p_inicio timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.agendamentos; v_dono boolean; v_nome text; v_fuso text; v_hoje date; v_dia date;
begin
  select * into a from public.agendamentos where id = p_id for update;
  v_dono := a.id is not null and public.is_membro(a.negocio_id, array['dono']::public.papel_membro[]);
  select p.nome into v_nome from public.profissionais p
   where p.negocio_id = a.negocio_id and p.user_id = auth.uid() and p.ativo and (v_dono or p.id = a.profissional_id) limit 1;
  if a.id is null or not (v_dono or (v_nome is not null and public.is_membro(a.negocio_id))) then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  if a.status not in ('marcado', 'concluido') or (a.pago and not v_dono) then
    raise exception 'Este horário não pode mais ser mudado por aqui. Fale com o administrador.';
  end if;
  if p_inicio is null then raise exception 'Escolha o dia e a hora'; end if;
  if p_inicio = a.inicio then return; end if;

  select fuso into v_fuso from public.negocios where id = a.negocio_id;
  v_hoje := (now() at time zone v_fuso)::date; v_dia := (p_inicio at time zone v_fuso)::date;
  if v_dia > v_hoje + 180 then raise exception 'Escolha um dia nos próximos 6 meses'; end if;
  if a.status = 'concluido' and v_dia > v_hoje and v_dia <> (a.inicio at time zone v_fuso)::date then
    raise exception 'Este atendimento já foi concluído. Para marcar em outro dia, toque em Desfazer primeiro.';
  end if;
  if a.status = 'marcado' and v_dia < v_hoje then raise exception 'Escolha um dia a partir de hoje'; end if;
  if a.status = 'marcado' and a.sinal > 0 and a.sinal_em is null and p_inicio <= now() then
    raise exception 'Este horário ainda espera o sinal. Escolha uma hora que ainda vai chegar.';
  end if;

  begin
    update public.agendamentos set inicio = p_inicio,
           fim = p_inicio + (a.fim - a.inicio),       -- o gatilho recalcula pelo tempo do serviço
           lembrete_em = case when a.status = 'marcado' then null else lembrete_em end,
           confirmado_em = case when a.status = 'marcado' then null else confirmado_em end,
           horario_mudou_em = now(), horario_mudou_por = coalesce(v_nome, 'Administrador')
     where id = p_id;
  exception when exclusion_violation then
    raise exception 'Já existe outro atendimento nesse horário. Escolha outro.';
  end;
end $$;
revoke execute on function public.mudar_horario(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.mudar_horario(uuid, timestamptz) to authenticated;

do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.minha_agenda'::regproc);
  n := replace(d, '''servico'', s.nome,', '''servico'', s.nome, ''hora_edita'', a.status in (''marcado'', ''concluido'') and not a.pago,');
  if n = d then raise exception 'minha_agenda mudou'; end if;
  execute n;
end $m$;
