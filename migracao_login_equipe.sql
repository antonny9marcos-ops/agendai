-- =====================================================================
-- Agendaí: login para os profissionais da equipe
-- O dono convida pelo e-mail; quando a pessoa cria a conta (ou entra)
-- com esse e-mail, ganha acesso ao negócio.
--   profissional: vê e mexe só na própria agenda; vê clientes; sem financeiro
--   admin: vê tudo do negócio (menos gerenciar acessos e assinatura)
-- =====================================================================

-- ---------- Convites ----------
create table public.convites (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  profissional_id uuid not null references public.profissionais(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  papel public.papel_membro not null default 'profissional' check (papel in ('profissional', 'admin')),
  aceito_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (profissional_id)                       -- um acesso por profissional
);
create index on public.convites (negocio_id);
create index on public.convites (email) where aceito_em is null;

-- Convite só pode apontar para profissional do mesmo negócio
create or replace function public.checa_convite()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profissionais
                 where id = new.profissional_id and negocio_id = new.negocio_id and ativo) then
    raise exception 'Profissional não pertence a este negócio';
  end if;
  if tg_op = 'UPDATE' and old.aceito_em is not null
     and (new.email is distinct from old.email or new.profissional_id is distinct from old.profissional_id) then
    raise exception 'Este acesso já foi aceito. Remova o acesso e convide de novo.';
  end if;
  return new;
end $$;
create trigger tg_checa_convite before insert or update on public.convites
  for each row execute function public.checa_convite();

alter table public.convites enable row level security;
create policy "dono gerencia convites" on public.convites for all to authenticated
  using (public.is_membro(negocio_id, '{dono}')) with check (public.is_membro(negocio_id, '{dono}'));

-- ---------- Quem pode ver/mexer em um agendamento ----------
-- dono/admin: qualquer um do negócio; profissional: só os dele
create or replace function public.pode_agendar(p_negocio uuid, p_profissional uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_membro(p_negocio, '{dono,admin}')
      or exists (select 1 from public.profissionais p
                 join public.membros m on m.negocio_id = p.negocio_id and m.user_id = p.user_id
                 where p.id = p_profissional and p.negocio_id = p_negocio
                   and p.user_id = auth.uid() and p.ativo);
$$;

-- ---------- Regras novas (substituem as antigas) ----------
drop policy if exists "membros: agendamentos" on public.agendamentos;
create policy "agendamentos: ver" on public.agendamentos for select to authenticated
  using (public.pode_agendar(negocio_id, profissional_id));
create policy "agendamentos: criar" on public.agendamentos for insert to authenticated
  with check (public.pode_agendar(negocio_id, profissional_id));
create policy "agendamentos: editar" on public.agendamentos for update to authenticated
  using (public.pode_agendar(negocio_id, profissional_id))
  with check (public.pode_agendar(negocio_id, profissional_id));
create policy "agendamentos: apagar" on public.agendamentos for delete to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}'));

drop policy if exists "membros: profissionais" on public.profissionais;
create policy "profissionais: ver" on public.profissionais for select to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}')
         or (user_id = auth.uid() and public.is_membro(negocio_id)));
create policy "profissionais: gerenciar" on public.profissionais for all to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}'))
  with check (public.is_membro(negocio_id, '{dono,admin}'));

drop policy if exists "membros: clientes" on public.clientes;
create policy "clientes: ver" on public.clientes for select to authenticated
  using (public.is_membro(negocio_id));
create policy "clientes: criar" on public.clientes for insert to authenticated
  with check (public.is_membro(negocio_id));
create policy "clientes: editar" on public.clientes for update to authenticated
  using (public.is_membro(negocio_id)) with check (public.is_membro(negocio_id));
create policy "clientes: apagar" on public.clientes for delete to authenticated
  using (public.is_membro(negocio_id, '{dono,admin}'));

-- Só o dono muda quem tem login ligado a um profissional
create or replace function public.protege_login_profissional()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    -- profissional desativado perde o acesso (o dono nunca perde)
    if old.ativo and not new.ativo and old.user_id is not null then
      delete from public.membros
        where negocio_id = old.negocio_id and user_id = old.user_id and papel <> 'dono';
      delete from public.convites where profissional_id = old.id;
      new.user_id := null;
      return new;
    end if;
    if new.user_id is distinct from old.user_id
       and coalesce(auth.jwt() ->> 'role', 'service_role') <> 'service_role'
       and coalesce(current_setting('agendai.convite', true), '') <> 'sim' then
      raise exception 'O acesso do profissional é definido pelo convite';
    end if;
  elsif new.user_id is not null
        and coalesce(auth.jwt() ->> 'role', 'service_role') <> 'service_role'
        and new.user_id <> auth.uid() then
    raise exception 'O acesso do profissional é definido pelo convite';
  end if;
  return new;
end $$;
create trigger tg_protege_login_profissional before insert or update on public.profissionais
  for each row execute function public.protege_login_profissional();

-- ---------- Aceitar convites (chamado pelo app logo após o login) ----------
create or replace function public.aceitar_convites()
returns int language plpgsql security definer set search_path = '' as $$
declare v_email text; v_uid uuid := auth.uid(); c record; n int := 0;
begin
  if v_uid is null then return 0; end if;
  select lower(email) into v_email from auth.users
    where id = v_uid and email_confirmed_at is not null;
  if v_email is null then return 0; end if;

  perform set_config('agendai.convite', 'sim', true);
  for c in select * from public.convites where email = v_email and aceito_em is null for update loop
    insert into public.membros (negocio_id, user_id, papel) values (c.negocio_id, v_uid, c.papel)
      on conflict (negocio_id, user_id) do update
        set papel = case when public.membros.papel = 'dono' then 'dono'::public.papel_membro else excluded.papel end;
    update public.profissionais set user_id = v_uid where id = c.profissional_id;
    update public.convites set aceito_em = now() where id = c.id;
    n := n + 1;
  end loop;
  perform set_config('agendai.convite', '', true);
  return n;
end $$;

-- ---------- Remover acesso (dono) ----------
create or replace function public.remover_acesso(p_profissional uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_pro public.profissionais;
begin
  select * into v_pro from public.profissionais where id = p_profissional;
  if v_pro.id is null or not public.is_membro(v_pro.negocio_id, '{dono}') then
    raise exception 'Você não tem permissão para isso' using errcode = '42501';
  end if;
  if v_pro.user_id = auth.uid() then raise exception 'Você não pode remover o próprio acesso'; end if;
  delete from public.convites where profissional_id = v_pro.id;
  if v_pro.user_id is not null then
    delete from public.membros
      where negocio_id = v_pro.negocio_id and user_id = v_pro.user_id and papel <> 'dono';
    perform set_config('agendai.convite', 'sim', true);
    update public.profissionais set user_id = null where id = v_pro.id;
    perform set_config('agendai.convite', '', true);
  end if;
end $$;

-- ---------- Permissões das funções ----------
revoke execute on function public.checa_convite() from public, anon, authenticated;
revoke execute on function public.protege_login_profissional() from public, anon, authenticated;
revoke execute on function public.pode_agendar(uuid, uuid) from public, anon;
grant execute on function public.pode_agendar(uuid, uuid) to authenticated;
revoke execute on function public.aceitar_convites() from public, anon;
grant execute on function public.aceitar_convites() to authenticated;
revoke execute on function public.remover_acesso(uuid) from public, anon;
grant execute on function public.remover_acesso(uuid) to authenticated;

-- ---------- Liga o dono ao primeiro profissional (negócios já existentes) ----------
update public.profissionais p set user_id = n.criado_por
from public.negocios n
where p.negocio_id = n.id and p.user_id is null
  and p.id = (select id from public.profissionais x where x.negocio_id = n.id and x.ativo
              order by criado_em limit 1)
  and not exists (select 1 from public.profissionais y where y.negocio_id = n.id and y.user_id = n.criado_por);

-- =====================================================================
-- Lembretes em um toque (20/12/2026)
-- =====================================================================
alter table public.agendamentos
  add column if not exists lembrete_em timestamptz,
  add column if not exists confirmado_em timestamptz;
-- pagina_publica passou a devolver também negocio.whatsapp (ver função no banco)
