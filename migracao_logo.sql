-- Logo do negócio (20/12/2026). Aplicada no Projeto_Agenda como migração "logo_do_negocio".
-- A logo aparece no app, na página de agendamento, no cartão fidelidade e vira o ícone do app no celular.

alter table public.negocios add column if not exists logo_url text;

-- Arquivos: bucket público "logos", pasta = id do negócio. Duas imagens por envio:
--   logo-<n>.png  (logo como enviada, fundo transparente, até 512px)
--   icone-<n>.png (quadrado 512px com fundo, para o ícone do celular)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/png'];

-- Só dono e administrador do negócio enviam, trocam ou apagam. Ler é público pela URL (bucket público);
-- não criamos política de SELECT para ninguém poder listar os arquivos.
create policy "logos: enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.is_membro(((storage.foldername(name))[1])::uuid, '{dono,admin}'));
create policy "logos: trocar" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.is_membro(((storage.foldername(name))[1])::uuid, '{dono,admin}'));
create policy "logos: apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.is_membro(((storage.foldername(name))[1])::uuid, '{dono,admin}'));

-- Páginas públicas passam a devolver a logo
create or replace function public.pagina_publica(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'negocio', jsonb_build_object('nome', n.nome, 'tipo', n.tipo, 'abre', n.abre, 'fecha', n.fecha,
                                  'dias_atendimento', n.dias_atendimento, 'whatsapp', n.whatsapp, 'logo', n.logo_url),
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome,
                  'duracao_min', s.duracao_min, 'preco', s.preco) order by s.nome)
                from public.servicos s where s.negocio_id = n.id and s.ativo), '[]'::jsonb),
    'profissionais', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome) order by p.nome)
                from public.profissionais p where p.negocio_id = n.id and p.ativo), '[]'::jsonb))
  from public.negocios n
  where n.slug = p_slug and n.status_assinatura in ('teste', 'ativa');
$$;

create or replace function public.cartao_fidelidade(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (
    select c.*, n.nome as n_nome, n.tipo, n.whatsapp, n.slug, n.fuso, n.fidelidade_meta as meta,
           n.fidelidade_premio as premio, n.logo_url as n_logo, n.fidelidade_servicos as srvs, n.fidelidade_desde as desde
    from public.clientes c join public.negocios n on n.id = c.negocio_id
    where c.cartao_token = p_token and n.fidelidade_ativa and n.status_assinatura in ('teste', 'ativa')
  ), t as (
    select count(*)::int as total from public.agendamentos a, c
    where a.cliente_id = c.id and a.status = 'concluido'
      and (cardinality(c.srvs) = 0 or a.servico_id = any (c.srvs))
      and (c.desde is null or (a.inicio at time zone c.fuso)::date >= c.desde)
  )
  select jsonb_build_object(
    'negocio', jsonb_build_object('nome', c.n_nome, 'tipo', c.tipo, 'whatsapp', c.whatsapp, 'slug', c.slug, 'logo', c.n_logo),
    'cliente', split_part(c.nome, ' ', 1),
    'meta', c.meta, 'premio', c.premio, 'total', t.total,
    'selos', t.total % c.meta,
    'disponiveis', greatest(0, t.total / c.meta - c.fidelidade_resgates),
    'servicos', coalesce((select jsonb_agg(s.nome order by s.nome) from public.servicos s
                  where s.id = any (c.srvs) and s.ativo), '[]'::jsonb),
    'proximo', (select to_char(a.inicio at time zone c.fuso, 'YYYY-MM-DD HH24:MI') from public.agendamentos a
                  where a.cliente_id = c.id and a.status = 'marcado' and a.inicio > now() order by a.inicio limit 1))
  from c, t;
$$;
