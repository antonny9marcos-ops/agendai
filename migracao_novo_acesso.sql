-- Novo acesso para funcionário (27/12/2026).
-- Quem administra o negócio gera um link de uso único (?acesso=<token>, vale 24 h) para um
-- funcionário que esqueceu a senha. A pessoa abre o link e cria a senha nova, sem depender de
-- e-mail. A função `convite` (Edge Function, chave de serviço) troca a senha e encerra as
-- sessões antigas. Só vale para conta usada apenas neste negócio: se a pessoa tem conta em
-- outro negócio (ou é dona de um), o administrador não pode trocar a senha dela.
create table if not exists public.acessos_novos (
  token uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  profissional_id uuid not null references public.profissionais(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '24 hours',
  usado_em timestamptz
);
create index if not exists acessos_novos_profissional_idx on public.acessos_novos (profissional_id);
create index if not exists acessos_novos_negocio_idx on public.acessos_novos (negocio_id);
create index if not exists acessos_novos_user_idx on public.acessos_novos (user_id);
create index if not exists acessos_novos_criado_por_idx on public.acessos_novos (criado_por);
alter table public.acessos_novos enable row level security;
revoke all on table public.acessos_novos from anon, authenticated;

-- conta que só é funcionário deste negócio (pode ter a senha trocada pelo administrador)
create or replace function public.acesso_so_deste(p_user uuid, p_negocio uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membros where user_id = p_user and negocio_id = p_negocio and papel = 'profissional')
     and not exists (select 1 from public.membros where user_id = p_user and (negocio_id <> p_negocio or papel = 'dono'))
$$;
revoke all on function public.acesso_so_deste(uuid, uuid) from public, anon, authenticated;

create or replace function public.gerar_novo_acesso(p_profissional uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_pro public.profissionais; v_token uuid;
begin
  select * into v_pro from public.profissionais where id = p_profissional;
  if v_pro.id is null or not public.is_membro(v_pro.negocio_id, '{dono}') then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  if v_pro.user_id is null then raise exception 'Este profissional ainda não tem acesso ao app'; end if;
  if v_pro.user_id = auth.uid() then raise exception 'Para trocar a sua senha, use Ajustes > Trocar senha'; end if;
  if not public.acesso_so_deste(v_pro.user_id, v_pro.negocio_id) then
    raise exception 'Essa pessoa usa a mesma conta em outro negócio. Peça para ela tocar em "Esqueci a senha" na tela de entrar.';
  end if;
  -- só o link mais novo vale
  delete from public.acessos_novos where profissional_id = v_pro.id and usado_em is null;
  insert into public.acessos_novos (negocio_id, profissional_id, user_id, criado_por)
    values (v_pro.negocio_id, v_pro.id, v_pro.user_id, auth.uid()) returning token into v_token;
  return v_token;
end $$;
revoke all on function public.gerar_novo_acesso(uuid) from public, anon;
grant execute on function public.gerar_novo_acesso(uuid) to authenticated;

-- para a função `convite`: o link ainda vale?
create or replace function public.acesso_info(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', u.email, 'negocio', n.nome, 'user_id', a.user_id,
    'valido', a.usado_em is null and a.expira_em > now()
      and exists (select 1 from public.profissionais p where p.id = a.profissional_id and p.user_id = a.user_id)
      and public.acesso_so_deste(a.user_id, a.negocio_id))
  from public.acessos_novos a
  join public.negocios n on n.id = a.negocio_id
  join auth.users u on u.id = a.user_id
  where a.token = p_token
$$;
revoke all on function public.acesso_info(uuid) from public, anon, authenticated;
grant execute on function public.acesso_info(uuid) to service_role;

-- a função `convite` reserva o link antes de trocar a senha (dois toques não usam o mesmo link)
-- e encerra as sessões antigas da pessoa; se a troca falhar, devolve o link
create or replace function public.acesso_usar(p_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.acessos_novos;
begin
  update public.acessos_novos a set usado_em = now()
    where a.token = p_token and a.usado_em is null and a.expira_em > now()
      and exists (select 1 from public.profissionais p where p.id = a.profissional_id and p.user_id = a.user_id)
      and public.acesso_so_deste(a.user_id, a.negocio_id)
    returning * into v;
  if v.token is null then return null; end if;
  delete from auth.sessions where user_id = v.user_id;
  delete from public.acessos_novos where expira_em < now() - interval '7 days';
  return v.user_id;
end $$;
create or replace function public.acesso_devolver(p_token uuid)
returns void language sql security definer set search_path = '' as $$
  update public.acessos_novos set usado_em = null where token = p_token and expira_em > now()
$$;
revoke all on function public.acesso_usar(uuid) from public, anon, authenticated;
revoke all on function public.acesso_devolver(uuid) from public, anon, authenticated;
grant execute on function public.acesso_usar(uuid) to service_role;
grant execute on function public.acesso_devolver(uuid) to service_role;
