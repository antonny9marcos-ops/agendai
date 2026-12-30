# Assinatura do Agendaí (proposta de 30/12/2026, ainda não construída)

Pedido do usuário em 30/12/2026: "agora quero fazer o sistema de assinatura".

## Decidido pelo usuário
- **Quem recebe:** Asaas, com o CPF do usuário (ele não tem CNPJ). Ele abre a conta e coloca as chaves direto no Supabase; nunca no chat nem no código.
- **Quem não paga:** avisos no app, 5 dias de tolerância e depois cai no plano grátis. Nada é apagado; o resto da equipe fica pausado até pagar.

## Falta confirmar: o que cada plano libera
O usuário escreveu: "eu acho melhor bloquear todas as funções, você paga pelo serviço todo, o que você acha". Recomendação dada: quem paga tem todas as funções, nos dois planos pagos (muda só o tamanho da equipe); o grátis fica só com agenda, link e clientes, para 1 pessoa e 50 horários por mês. Alternativa: acabar com o plano grátis e bloquear tudo depois do teste (contraria a escolha acima e o texto do site).

## Fatos conferidos em 30/12/2026
- Taxas normais do Asaas (asaas.com/precos-e-taxas): Pix R$ 1,99; cartão R$ 0,49 + 2,99%. Nos 3 primeiros meses: Pix R$ 0,99; cartão R$ 0,49 + 1,99%. Sem mensalidade. A página pede para conferir na conta as taxas do contrato: falta ver as da conta com CPF.
- Pix Automático: só para CNPJ ativo há 6 meses ou mais. Com CPF, no Pix a pessoa paga um código por mês.
- Assinatura no cartão: `POST /v3/checkouts` com `chargeTypes: ["RECURRENT"]`, na página do Asaas (o Agendaí nunca vê o cartão). O plano só muda com o aviso do Asaas (webhook), nunca pela volta da página.
- Banco hoje: `planos`, `negocios.plano_id`, `status_assinatura`, `teste_ate`, `pagamentos_assinatura` (vazia) e o gatilho `protege_assinatura` já existem. Limite de profissionais e de 50 agendamentos já funciona no banco.
- O fim do teste hoje não bloqueia nada: o teste da Marli vai até 07/01/2027 e o app dela continua funcionando depois disso.

## Cuidados
- Construir desligado e testar no ambiente de testes do Asaas antes de cobrar de verdade.
- Cancelar pelo app com um clique; o acesso vai até o fim do período pago.
- Excluir a conta precisa cancelar a assinatura antes.
- Mudar site, dúvidas e termos só quando a cobrança funcionar.
- Avisar a Marli antes de ligar a cobrança no negócio dela.
