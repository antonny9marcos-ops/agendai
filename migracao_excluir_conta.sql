-- =====================================================================
-- Agendaí: excluir a própria conta (24/12/2026)
-- Chamada pelo app em Ajustes > Conta > Excluir conta.
--   dono: apaga o login e todos os negócios em que é dono, com tudo dentro
--   equipe: apaga só o login; o cadastro e o histórico ficam com o negócio
-- O e-mail fica livre para criar uma conta nova.
-- =====================================================================
create or replace function public.excluir_minha_conta()
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_negs uuid[]; v_pros uuid[];
begin
  if v_uid is null then raise exception 'Você não está conectado' using errcode = '42501'; end if;

  -- a senha precisa ter sido digitada nos últimos 10 minutos (o app pede de novo na janela)
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) x
    where x ->> 'method' = 'password'
      and to_timestamp((x ->> 'timestamp')::double precision) > now() - interval '10 minutes'
  ) then
    raise exception 'Por segurança, digite a sua senha de novo para excluir a conta';
  end if;

  select array_agg(negocio_id) into v_negs from public.membros where user_id = v_uid and papel = 'dono';
  if v_negs is not null then
    -- os agendamentos saem primeiro porque seguram serviços e profissionais
    delete from public.agendamentos where negocio_id = any (v_negs);
    delete from public.negocios where id = any (v_negs);
  end if;

  -- negócios de outras pessoas: solta o login e apaga o convite, sem mexer no histórico
  select array_agg(id) into v_pros from public.profissionais where user_id = v_uid;
  if v_pros is not null then
    delete from public.convites where profissional_id = any (v_pros);
    perform set_config('agendai.convite', 'sim', true);
    update public.profissionais set user_id = null where id = any (v_pros);
    perform set_config('agendai.convite', '', true);
  end if;

  delete from auth.users where id = v_uid;
end $$;
revoke execute on function public.excluir_minha_conta() from public, anon;
grant execute on function public.excluir_minha_conta() to authenticated;

-- Para apagar um arquivo, o Storage exige também permissão de ver. Sem esta regra,
-- trocar ou remover a logo deixava o arquivo antigo guardado.
create policy "logos: ver as do proprio negocio" on storage.objects for select to authenticated
  using (bucket_id = 'logos' and public.is_membro(((storage.foldername(name))[1])::uuid, '{dono,admin}'));
create policy "logos: ver foto do proprio profissional" on storage.objects for select to authenticated
  using (bucket_id = 'logos' and exists (
    select 1 from public.profissionais p
    where p.user_id = auth.uid() and p.ativo
      and p.negocio_id::text = (storage.foldername(objects.name))[1]
      and storage.filename(objects.name) like 'pro-' || p.id::text || '-%'));
