-- Registrar quem foi atendido sem marcar, com a hora em que terminou de verdade (29/12/2026).
-- Aplicar depois de migracao_sinal_agendamento.sql.
-- Antes o banco sempre calculava o fim pelo tempo do serviço, e um atendimento mais curto batia no horário seguinte.
-- Só vale para comanda sem horário marcado (origem balcao) criada com um fim de verdade (5 minutos a 12 horas).
do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('public.prepara_agendamento'::regproc);
  n := replace(d, 'new.fim := new.inicio + make_interval(mins => dur);', 'if tg_op = ''INSERT'' and new.origem = ''balcao'' and new.fim between new.inicio + interval ''5 minutes'' and new.inicio + interval ''12 hours'' then
      null;   -- atendimento que já aconteceu: vale a hora em que terminou
    else
      new.fim := new.inicio + make_interval(mins => dur);
    end if;');
  if n = d then raise exception 'prepara_agendamento mudou'; end if;
  execute n;
end $m$;
