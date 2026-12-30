-- A profissional também marca fora do expediente, só na própria agenda (30/12/2026, pedido do usuário).
-- O link do cliente não muda: horarios_livres e agendar_publico continuam só com o expediente.
-- Aplicar depois de migracao_trocar_procedimento.sql e antes de publicar o app. O app antigo continua funcionando.
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.marcar_na_minha_agenda'::regproc);
  n := replace(d, '    raise exception ''Esse horário não está mais disponível. Escolha outro.'';
  end if;', '    -- hora fora da lista: fora do expediente ou na folga. Curso e outro atendimento são barrados ao gravar
    select coalesce((v_pro.precos -> s.id::text ->> ''dur'')::int, s.duracao_min) into v_dur from public.servicos s
     where s.id = p_servico and s.negocio_id = v_neg.id and s.ativo and (cardinality(v_pro.servicos) = 0 or s.id = any (v_pro.servicos));
    if v_dur is null then raise exception ''Você não faz este serviço. Escolha outro.''; end if;
    if (p_dia + p_horario) at time zone v_neg.fuso <= now() then raise exception ''Essa hora já passou. Escolha outra.''; end if;
    if extract(epoch from p_horario) / 60 + v_dur > 1440 then raise exception ''O atendimento passaria da meia-noite. Escolha outra hora.''; end if;
    if exists (select 1 from public.bloqueios b where b.negocio_id = v_neg.id and (b.profissional_id is null or b.profissional_id = v_pro.id)
        and p_dia between b.de and b.ate
        and (b.ini is null or (p_dia + p_horario < p_dia + b.fim and p_dia + p_horario + make_interval(mins => v_dur) > p_dia + b.ini))) then
      raise exception ''Sua agenda está fechada nesse horário. Escolha outra hora.'';
    end if;
  end if;');
  if n = d then raise exception 'marcar_na_minha_agenda mudou (1)'; end if;
  d := n;
  n := replace(d, 'v_ate timestamptz;' || chr(10) || 'begin', 'v_ate timestamptz; v_dur int;' || chr(10) || 'begin');
  if n = d then raise exception 'marcar_na_minha_agenda mudou (2)'; end if;
  execute n;
end $m$;
