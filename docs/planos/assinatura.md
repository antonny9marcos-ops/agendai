# Assinatura do Agendaí (proposta de 30/12/2026, ainda não construída)

Pedido do usuário em 30/12/2026: "agora quero fazer o sistema de assinatura".

## VALE SOBRE O RESTO: sem plano grátis (pedido por voz em 30/12/2026)
Cada conta criada tem 14 dias com tudo liberado. Depois disso o app fica bloqueado até a pessoa pagar um plano, qualquer um. Não existe mais plano grátis nem queda para o Essencial grátis.

Proposta de Claude para montar assim, ainda sem o ok dele:
- Preços confirmados por ele por voz em 30/12/2026 (valem sobre os antigos): Básico R$ 19,99 por mês, até 3 pessoas; o maior R$ 39,99, com tudo liberado, "até mais de cinco pessoas na equipe". Limite do maior: recomendado até 10 pessoas (o limite que já existe no banco), ainda sem o ok dele. Ele disse "com tudo liberado" só ao falar do maior: confirmar se o Básico também tem tudo (recomendado, a diferença é só o tamanho da equipe).
- Sobra por mês com as taxas normais do Asaas: R$ 19,99 vira R$ 18,00 no Pix ou R$ 18,90 no cartão; R$ 39,99 vira R$ 38,00 no Pix ou R$ 38,30 no cartão.
- Lembrete automático do WhatsApp (hoje desligado) custa cerca de R$ 0,04 a 0,05 cada: 400 por mês levam quase todo o Básico. Quando ligar, pôr limite por plano ou cobrar à parte.
- Bloqueado = o administrador entra e só vê a tela de escolher o plano e pagar, mais baixar os dados e excluir a conta. A equipe vê um aviso para falar com o administrador. O link para de aceitar horários novos. Nada é apagado e tudo volta ao pagar.
- Quem já pagou e atrasou: manter os 5 dias de tolerância antes de bloquear. No fim do teste não há tolerância, só avisos antes.
- O bloqueio tem de valer no banco, não só na tela.
- Só bloquear depois que o pagamento funcionar, senão ninguém consegue voltar.

Falta ele dizer: a regra vale também para a Marli (teste até 07/01/2027) ou só para contas novas? Ele falou "cada conta que for criada agora".

## Decidido pelo usuário
- **Quem recebe:** Asaas, com o CPF do usuário (ele não tem CNPJ). Ele abre a conta e coloca as chaves direto no Supabase; nunca no chat nem no código.
- **Quem não paga:** a escolha antiga (cair no plano grátis depois de 5 dias) foi trocada pela regra acima.

## Pergunta já respondida (histórico): ele escolheu a alternativa, sem plano grátis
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
4. Sem pagar: bloqueado até pagar, sem apagar nada (ver a regra no topo).
5. Cancela pelo app com um clique e usa até o fim do mês pago.

## Próximos passos
1. Saber se a regra vale para a Marli e ter o ok da proposta do topo.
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
