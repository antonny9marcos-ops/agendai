-- O sinal vale só para quem marca pelo link (30/12/2026, pedido do usuário).
-- Horário marcado à mão, pelo administrador ou pela equipe, nasce sem sinal. Se alguém anotar um sinal
-- nele, fica sem prazo: não é cancelado sozinho. Aplicar depois de migracao_assinatura.sql.
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.prepara_sinal'::regproc);
  n := replace(d, 'if new.sinal_ate is null and new.sinal_avisado_em is null and new.inicio > now()',
                  'if new.origem = ''link'' and new.sinal_ate is null and new.sinal_avisado_em is null and new.inicio > now()');
  if n = d then raise exception 'prepara_sinal mudou'; end if;
  execute n;

  d := pg_get_functiondef('public.marcar_na_minha_agenda'::regproc);
  n := replace(d, 'if v_neg.sinal_ativo and v_val > 0 then', 'if false then   -- desde 30/12/2026 o sinal é só do link');
  n := replace(n, '-- mesma regra do link: com o sinal ligado, o horário fica guardado esperando o pagamento', '-- marcado à mão não pede sinal');
  if n = d or n not like '%if false then%' then raise exception 'marcar_na_minha_agenda mudou'; end if;
  execute n;
end $m$;
-- quem já estava marcado à mão e ainda não pagou deixa de ter prazo para ser cancelado
update public.agendamentos set sinal_ate = null
 where origem <> 'link' and status = 'marcado' and sinal > 0 and sinal_em is null and sinal_ate is not null;
