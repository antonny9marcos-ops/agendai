-- LIGA a assinatura para valer. Só rodar no dia de cobrar, junto com a publicação do app novo,
-- com a chave de verdade do Asaas já testada e o ok do usuário. Antes: migracao_assinatura.sql.
-- Para desligar tudo na hora: update public.assinatura_config set ligada = false;
--   e, se alguém já tiver sido bloqueado: update public.negocios set status_assinatura = 'teste' where status_assinatura = 'atrasada';
-- trava: a conta da Marli (do usuário) nunca é cobrada nem pausada; sem isso, nada é ligado
do $$ begin
  if not exists (select 1 from public.negocios where slug = 'marli-purcino-beauty-house' and cortesia) then raise exception 'A conta da Marli precisa estar liberada antes de ligar'; end if;
end $$;
update public.planos set nome = 'Básico', preco_mensal = 19.99, max_profissionais = 3, max_agendamentos_mes = null where id = 'profissional';
update public.planos set nome = 'Equipe', preco_mensal = 39.99, max_profissionais = 10, max_agendamentos_mes = null where id = 'equipe';
update public.planos set a_venda = false where id = 'essencial';   -- não existe mais plano grátis
-- ninguém é pego de surpresa: quem não é cortesia tem pelo menos 7 dias a partir de hoje
update public.negocios set plano_id = 'profissional' where plano_id = 'essencial';
update public.negocios set teste_ate = greatest(teste_ate, current_date + 7) where not cortesia;
update public.assinatura_config set ligada = true;
select public.atualiza_assinaturas();
