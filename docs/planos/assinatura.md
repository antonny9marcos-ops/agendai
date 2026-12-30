# Assinatura do Agendaí (proposta de 30/12/2026, ainda não construída)

Pedido do usuário em 30/12/2026: "agora quero fazer o sistema de assinatura".

## Decidido pelo usuário
- **Quem recebe:** Asaas, com o CPF do usuário (ele não tem CNPJ). Ele abre a conta e coloca as chaves direto no Supabase; nunca no chat nem no código.
- **Quem não paga:** avisos no app, 5 dias de tolerância e depois cai no plano grátis. Nada é apagado; o resto da equipe fica pausado até pagar.

## Falta confirmar (pergunta feita em 30/12/2026, ainda sem resposta)
O usuário escreveu: "eu acho melhor bloquear todas as funções, você paga pelo serviço todo, o que você acha". Pergunta em aberto: "Posso montar assim: pago libera tudo, grátis só o básico?"

**Recomendação dada:**

| Plano | Preço | Equipe | O que libera |
|---|---|---|---|
| Essencial | Grátis | 1 pessoa, 50 horários por mês | Só agenda, link e clientes |
| Profissional | R$ 39,90 por mês | Até 3 pessoas | Tudo |
| Equipe | R$ 89,90 por mês | Até 10 pessoas | Tudo |

No grátis ficam bloqueados: financeiro, comanda, sinal, lembretes, cursos, fidelidade e logo própria. A pessoa vê que existem, com um botão para assinar.

**Alternativa:** sem plano grátis, tudo bloqueado depois do teste até pagar. Muda a escolha de cair no grátis e exige trocar o texto do site.

## Como vai funcionar (proposta)
1. Teste de 14 dias com tudo; o app avisa quando estiver acabando.
2. A pessoa escolhe o plano e paga na página do Asaas: cartão cobrado sozinho todo mês, ou um código Pix por mês.
3. O plano só é liberado com a confirmação do Asaas.
4. Sem pagar: 5 dias de tolerância e depois o plano grátis, sem apagar nada.
5. Cancela pelo app com um clique e usa até o fim do mês pago.

## Próximos passos
1. Ter a resposta da pergunta acima.
2. Construir desligado: banco, função do Asaas no Supabase e telas; mostrar as telas antes de publicar.
3. O usuário cria a conta de testes (Sandbox) no Asaas e cola a chave nos Secrets do Supabase; Claude passa o passo a passo na hora. A conta de testes é separada da conta de verdade.
4. Testar assinar, atrasar, pagar e cancelar no ambiente de testes.
5. O usuário abre a conta de verdade com o CPF e confere as taxas dela; só então ligar, com o ok dele.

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
