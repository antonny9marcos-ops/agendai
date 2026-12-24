-- =====================================================================
-- Agendaí: um administrador por negócio e funcionário só com a agenda (24/12/2026)
-- Administrador = quem criou o negócio (papel 'dono' no banco). Ninguém mais recebe essa função.
-- Funcionário (papel 'profissional') vê só a própria agenda, sem valores: nada de preço,
-- comissão, ganhos, comandas, lista de clientes ou dados do negócio.
-- Ele não lê mais as tabelas; recebe só o que as funções abaixo devolvem.
-- =====================================================================

-- ---------- Um administrador só ----------
alter table public.convites drop constraint convites_papel_check;
alter table public.convites add constraint convites_papel_check check (papel = 'profissional');
alter table public.membros add constraint membros_papel_check check (papel in ('dono', 'profissional'));
create unique index membros_um_dono on public.membros (negocio_id) where papel = 'dono';

-- ---------- Funcionário não lê nem escreve direto nas tabelas ----------
create or replace function public.pode_agendar(p_negocio uuid, p_profissional uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_membro(p_negocio, '{dono}');
$$;
alter policy "ver meus negócios" on public.negocios using (public.is_membro(id, '{dono}'));
alter policy "membros: servicos" on public.servicos using (public.is_membro(negocio_id, '{dono}'));
alter policy "produtos: ver" on public.produtos using ((select public.is_membro(negocio_id, '{dono}')));
alter policy "clientes: ver" on public.clientes using (public.is_membro(negocio_id, '{dono}'));
alter policy "clientes: criar" on public.clientes with check (public.is_membro(negocio_id, '{dono}'));
alter policy "clientes: editar" on public.clientes using (public.is_membro(negocio_id, '{dono}')) with check (public.is_membro(negocio_id, '{dono}'));
alter policy "profissionais: ver" on public.profissionais using (public.is_membro(negocio_id, '{dono}'));

-- Perfil e preços: só o administrador muda
revoke execute on function public.atualizar_meu_perfil(uuid, text, text, text) from authenticated;
revoke execute on function public.atualizar_meus_precos(uuid, uuid[], jsonb) from authenticated;
drop policy if exists "logos: foto do proprio profissional" on storage.objects;
drop policy if exists "logos: apagar foto do proprio profissional" on storage.objects;
drop policy if exists "logos: ver foto do proprio profissional" on storage.objects;

-- ---------- O que o funcionário recebe ----------
-- negócios em que a pessoa é funcionária (só o necessário para abrir o app)
create or replace function public.meus_acessos()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('papel', m.papel, 'negocios', jsonb_build_object(
      'id', n.id, 'nome', n.nome, 'tipo', n.tipo, 'slug', n.slug, 'logo_url', n.logo_url, 'fuso', n.fuso,
      'abre', n.abre, 'fecha', n.fecha, 'intervalo_min', n.intervalo_min, 'dias_atendimento', n.dias_atendimento,
      'criado_em', n.criado_em))), '[]'::jsonb)
  from public.membros m join public.negocios n on n.id = m.negocio_id
  where m.user_id = auth.uid() and m.papel = 'profissional';
$$;

-- a própria agenda, sem nenhum valor
create or replace function public.minha_agenda(p_negocio uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_pro public.profissionais;
begin
  if not public.is_membro(p_negocio) then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
  select * into v_pro from public.profissionais
    where negocio_id = p_negocio and user_id = auth.uid() and ativo order by criado_em limit 1;
  if v_pro.id is null then return jsonb_build_object('profissional', null, 'agendamentos', '[]'::jsonb); end if;
  return jsonb_build_object(
    'profissional', jsonb_build_object('id', v_pro.id, 'nome', v_pro.nome, 'foto_url', v_pro.foto_url,
      'dias', v_pro.dias, 'abre', v_pro.abre, 'fecha', v_pro.fecha),
    'agendamentos', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.inicio, 'fim', a.fim,
        'status', a.status, 'origem', a.origem, 'cliente', c.nome, 'servico', s.nome,
        'desfaz', a.status in ('concluido', 'falta') and not a.pago and a.pagamentos = '[]'::jsonb and a.multa = 0)
        order by a.inicio), '[]'::jsonb)
      from public.agendamentos a
      join public.clientes c on c.id = a.cliente_id
      join public.servicos s on s.id = a.servico_id
      where a.profissional_id = v_pro.id and a.negocio_id = p_negocio
        and a.inicio between now() - interval '90 days' and now() + interval '180 days'));
end $$;

-- o funcionário só marca o que aconteceu com o horário dele; a cobrança fica com o administrador
create or replace function public.marcar_atendimento(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.agendamentos;
begin
  select x.* into a from public.agendamentos x
    join public.profissionais p on p.id = x.profissional_id and p.user_id = auth.uid() and p.ativo
    where x.id = p_id and public.is_membro(x.negocio_id) for update of x;
  if a.id is null then raise exception 'Você não tem permissão para isso' using errcode = '42501'; end if;
  if p_status in ('concluido', 'falta') and a.status = 'marcado' then
    update public.agendamentos set status = p_status::public.status_agendamento, pago = false where id = a.id;
  elsif p_status = 'marcado' and a.status in ('concluido', 'falta')
        and not a.pago and a.pagamentos = '[]'::jsonb and a.multa = 0 then
    update public.agendamentos set status = 'marcado' where id = a.id;
  else
    raise exception 'Este horário não pode mais ser mudado por aqui. Fale com o administrador.';
  end if;
end $$;

revoke execute on function public.meus_acessos() from public, anon;
revoke execute on function public.minha_agenda(uuid) from public, anon;
revoke execute on function public.marcar_atendimento(uuid, text) from public, anon;
grant execute on function public.meus_acessos() to authenticated;
grant execute on function public.minha_agenda(uuid) to authenticated;
grant execute on function public.marcar_atendimento(uuid, text) to authenticated;
