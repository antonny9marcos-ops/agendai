-- Dois ou mais procedimentos no mesmo agendamento (30/12/2026, pedido do usuário).
-- O procedimento a mais é um item do agendamento (coluna itens) do tipo "servico" com "dur" (minutos).
-- Item sem "dur" foi acrescentado na comanda: tem valor, mas não ocupa a agenda.
-- Aplicar depois de migracao_sinal_so_no_link.sql e antes de publicar o app. Não muda o que já está marcado.
create or replace function public.tempo_itens(p_itens jsonb) returns int
language sql immutable set search_path = '' as $$
  select coalesce(sum(case when jsonb_typeof(i -> 'dur') = 'number' then least(greatest((i ->> 'dur')::numeric, 0), 720) else 0 end), 0)::int
    from jsonb_array_elements(case when jsonb_typeof(p_itens) = 'array' then p_itens else '[]'::jsonb end) i;
$$;
-- nomes dos procedimentos a mais, na ordem
create or replace function public.nomes_itens(p_itens jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(i ->> 'nome' order by n) filter (where jsonb_typeof(i -> 'dur') = 'number'), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_itens) = 'array' then p_itens else '[]'::jsonb end) with ordinality t(i, n);
$$;
revoke execute on function public.tempo_itens(jsonb), public.nomes_itens(jsonb) from public, anon, authenticated;

do $m$
declare d text; n text;
begin
  -- a agenda reserva a soma dos tempos; acrescentar ou tirar um procedimento de um horário marcado muda a hora do fim
  d := pg_get_functiondef('public.prepara_agendamento'::regproc);
  n := replace(d, 'or new.profissional_id is distinct from old.profissional_id then',
    'or new.profissional_id is distinct from old.profissional_id' || chr(10) ||
    '     or (new.status = ''marcado'' and public.tempo_itens(new.itens) <> public.tempo_itens(old.itens)) then');
  if n = d then raise exception 'prepara_agendamento mudou (1)'; end if;
  d := n;
  n := replace(d, 'new.fim := new.inicio + make_interval(mins => dur);', 'new.fim := new.inicio + make_interval(mins => dur + public.tempo_itens(new.itens));');
  if n = d then raise exception 'prepara_agendamento mudou (2)'; end if;
  execute n;

  -- a comanda salva pelo funcionário não perde o tempo do procedimento
  d := pg_get_functiondef('public.salvar_minha_comanda'::regproc);
  n := replace(d, '''qtd'', round((i ->> ''qtd'')::numeric)) order by n)',
    '''qtd'', round((i ->> ''qtd'')::numeric)) || case when jsonb_typeof(i -> ''dur'') = ''number'' then jsonb_build_object(''dur'', i -> ''dur'') else ''{}''::jsonb end order by n)');
  if n = d then raise exception 'salvar_minha_comanda mudou'; end if;
  execute n;

  -- o funcionário vê o nome de todos os procedimentos do horário (sem valores)
  d := pg_get_functiondef('public.minha_agenda'::regproc);
  n := replace(d, '''servico'', s.nome, ''comanda''', '''servico'', s.nome, ''extras'', public.nomes_itens(a.itens), ''comanda''');
  if n = d then raise exception 'minha_agenda mudou'; end if;
  execute n;

  -- a página do sinal mostra todos os procedimentos e o valor total
  d := pg_get_functiondef('public.sinal_publico'::regproc);
  n := replace(d, '''servico'', s.nome,', '''servico'', s.nome || coalesce((select string_agg('' + '' || x, '''' order by o) from jsonb_array_elements_text(public.nomes_itens(a.itens)) with ordinality z(x, o)), ''''),');
  if n = d then raise exception 'sinal_publico mudou (1)'; end if;
  d := n;
  n := replace(d, '''valor'', a.valor,', '''valor'', greatest(0, a.valor - a.desconto + (select coalesce(sum((i ->> ''valor'')::numeric * coalesce((i ->> ''qtd'')::numeric, 1)), 0) from jsonb_array_elements(a.itens) i)),');
  if n = d then raise exception 'sinal_publico mudou (2)'; end if;
  execute n;
end $m$;
