-- Sinal digitado dentro do agendamento (29/12/2026). Aplicar depois de migracao_comanda_equipe.sql.
-- O administrador agora anota o sinal em qualquer horário, mesmo com "Pedir sinal para marcar" desligado em Ajustes.
-- O prazo que cancela sozinho só vale com essa opção ligada: quem não ligou nunca perde um horário por causa dele.
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.prepara_sinal'::regproc);
  n := replace(d, 'new.sinal_avisado_em is null and new.inicio > now() then', 'new.sinal_avisado_em is null and new.inicio > now()
       and (select sinal_ativo from public.negocios where id = new.negocio_id) then');
  if n = d then raise exception 'prepara_sinal mudou'; end if;
  execute n;
end $m$;
