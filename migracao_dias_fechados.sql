-- Dia fechado no link (pedido do usuário em 30/12/2026: não vão atender em 01/01/2027).
-- O link do cliente não oferece nem aceita horário nos dias desta tabela. O app continua podendo marcar.
-- Ainda não há tela: a tabela fica sem acesso pela API até existir uma. Aplicada no banco real em 30/12/2026, depois de migracao_horarios_link.sql.
create table public.dias_fechados (
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  dia date not null,
  criado_em timestamptz not null default now(),
  primary key (negocio_id, dia)
);
alter table public.dias_fechados enable row level security;
revoke all on public.dias_fechados from public, anon, authenticated;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.horarios_livres(text,uuid,date,uuid)'::regprocedure);
  n := replace(d, 'where p.ativo and (p_profissional is null',
    'where p.ativo and not exists (select 1 from public.dias_fechados df where df.negocio_id = n.id and df.dia = p_dia)
      and (p_profissional is null');
  if n = d then raise exception 'horarios_livres mudou'; end if;
  execute n;
end $$;
