-- Perfil de cada profissional da equipe (20/12/2026). Aplicada no Projeto_Agenda como migração "perfil_profissional".
-- O dono/admin cria e edita o perfil completo. O próprio profissional edita só foto, apresentação e WhatsApp
-- (pela função atualizar_meu_perfil); horário, folgas, serviços e comissão ficam com o dono.

alter table public.profissionais
  add column if not exists foto_url text,
  add column if not exists apresentacao text not null default '' check (length(apresentacao) <= 160),
  add column if not exists whatsapp text,
  add column if not exists dias int[],                        -- vazio/nulo = mesmos dias do negócio
  add column if not exists abre time,                         -- nulo = horário do negócio
  add column if not exists fecha time,
  add column if not exists servicos uuid[] not null default '{}';  -- vazio = faz todos os serviços
alter table public.profissionais drop constraint if exists profissionais_horario_ok;
alter table public.profissionais add constraint profissionais_horario_ok
  check ((abre is null and fecha is null) or (abre is not null and fecha is not null and fecha > abre));

-- o profissional atualiza só o próprio perfil, e só estes campos
create or replace function public.atualizar_meu_perfil(p_negocio uuid, p_foto text, p_apresentacao text, p_whatsapp text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profissionais
     set foto_url = nullif(p_foto, ''),
         apresentacao = left(trim(coalesce(p_apresentacao, '')), 160),
         whatsapp = nullif(regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'), '')
   where negocio_id = p_negocio and user_id = auth.uid() and ativo;
  if not found then raise exception 'Perfil não encontrado'; end if;
end $$;
revoke execute on function public.atualizar_meu_perfil(uuid, text, text, text) from public, anon;
grant execute on function public.atualizar_meu_perfil(uuid, text, text, text) to authenticated;

-- fotos no mesmo bucket das logos: <negocio>/pro-<profissional>-<n>.jpg
update storage.buckets set allowed_mime_types = array['image/png', 'image/jpeg'] where id = 'logos';
create policy "logos: foto do proprio profissional" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and exists (select 1 from public.profissionais p
    where p.user_id = auth.uid() and p.ativo and p.negocio_id::text = (storage.foldername(name))[1]
      and storage.filename(name) like 'pro-' || p.id::text || '-%'));
create policy "logos: apagar foto do proprio profissional" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and exists (select 1 from public.profissionais p
    where p.user_id = auth.uid() and p.ativo and p.negocio_id::text = (storage.foldername(name))[1]
      and storage.filename(name) like 'pro-' || p.id::text || '-%'));

-- horários livres respeitam dias, horário e serviços de cada profissional
create or replace function public.horarios_livres(p_slug text, p_servico uuid, p_dia date, p_profissional uuid default null)
returns table(horario time, profissional_id uuid)
language sql stable security definer set search_path = '' as $$
  with n as (
    select * from public.negocios where slug = p_slug and status_assinatura in ('teste', 'ativa')
  ), s as (
    select sv.duracao_min from public.servicos sv join n on sv.negocio_id = n.id
    where sv.id = p_servico and sv.ativo
  ), pr as (
    select p.id, coalesce(p.abre, n.abre) as abre, coalesce(p.fecha, n.fecha) as fecha,
           coalesce(nullif(p.dias, '{}'), n.dias_atendimento) as dias
    from public.profissionais p join n on p.negocio_id = n.id
    where p.ativo and (p_profissional is null or p.id = p_profissional)
      and (cardinality(p.servicos) = 0 or p_servico = any (p.servicos))
  ), grade as (
    select pr.id, g as ini from n, s, pr,
      generate_series(p_dia + pr.abre, p_dia + pr.fecha - make_interval(mins => s.duracao_min),
                      make_interval(mins => n.intervalo_min)) g
    where extract(dow from p_dia)::int = any (pr.dias)
  )
  select g.ini::time, g.id
  from grade g cross join n cross join s
  where (g.ini at time zone n.fuso) > now()
    and not exists (
      select 1 from public.agendamentos a
      where a.profissional_id = g.id and a.status <> 'cancelado'
        and tstzrange(a.inicio, a.fim) && tstzrange(g.ini at time zone n.fuso,
                                                    (g.ini + make_interval(mins => s.duracao_min)) at time zone n.fuso))
  order by 1, 2;
$$;

-- página pública mostra foto, apresentação, serviços e dias de cada profissional
create or replace function public.pagina_publica(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'negocio', jsonb_build_object('nome', n.nome, 'tipo', n.tipo, 'abre', n.abre, 'fecha', n.fecha,
                                  'dias_atendimento', n.dias_atendimento, 'whatsapp', n.whatsapp, 'logo', n.logo_url),
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome,
                  'duracao_min', s.duracao_min, 'preco', s.preco) order by s.nome)
                from public.servicos s where s.negocio_id = n.id and s.ativo), '[]'::jsonb),
    'profissionais', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'foto', p.foto_url,
                  'apresentacao', p.apresentacao, 'servicos', p.servicos,
                  'dias', coalesce(nullif(p.dias, '{}'), n.dias_atendimento)) order by p.nome)
                from public.profissionais p where p.negocio_id = n.id and p.ativo), '[]'::jsonb))
  from public.negocios n
  where n.slug = p_slug and n.status_assinatura in ('teste', 'ativa');
$$;
