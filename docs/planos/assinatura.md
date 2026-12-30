# Assinatura do Agendaí (construída desligada em 30/12/2026)

Pedido do usuário em 30/12/2026: "agora quero fazer o sistema de assinatura".

## Andamento (30/12/2026)
Construída e testada só neste computador. **Nada foi aplicado no banco real nem publicado; nenhuma conta do Asaas foi usada ainda.**
- Ramo `assinatura-planos` (não enviado): app + banco + ligação com o Asaas. Com a chave desligada, o app fica igual ao de hoje.
- Ramo `assinatura-textos` (sai do anterior, não enviado): página inicial, dúvidas, termos e privacidade. **Só publicar no dia de ligar.**
- `migracao_assinatura.sql`: tudo desligado (`assinatura_config.ligada`). Quem já usa o app entra como cortesia (`negocios.cortesia`), então a Marli não é bloqueada sem o usuário dizer.
- `migracao_assinatura_ligar.sql`: preços novos, fim do Essencial e chave ligada. **Só no dia de cobrar.**
- `assinatura_config.negocio_teste`: liga a assinatura só para um negócio, para testar com o Asaas de testes sem afetar mais ninguém.
- `supabase/functions/assinatura/`: assinar, trocar, cancelar, fatura e os avisos do Asaas. Publicar com verify_jwt desligado. Secrets: `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`, `ASAAS_AMBIENTE` (`producao` só na conta de verdade).
- Testes: `node --test testes/*.test.mjs` (48); banco local (70) e telas no simulador (56).

**Telas aprovadas pelo usuário em 30/12/2026.** Versão pronta para publicar, ainda no endereço antigo: ramo `assinatura-publicar` (v48). Aplicar `migracao_assinatura.sql` no banco real foi bloqueado pelo modo automático: só com o ok dele. Ordem: banco, função `assinatura`, app. Se isto for ao ar antes do endereço novo, a versão do endereço passa a ser a 49.

Decisões de Claude que o usuário ainda pode mudar: 5 dias de tolerância na mensalidade atrasada; trocar de plano vale na hora e o preço muda na próxima cobrança; quem assina antes do fim do teste não perde os dias; bloqueado, dá para baixar clientes e atendimentos; nos termos, 7 dias para pedir o dinheiro de volta na primeira contratação e aviso de 30 dias antes de mudar preço.

A conferir no Asaas de testes: página de cartão com cliente criado só com nome e CPF; primeira cobrança do cartão com data de hoje; formato da imagem (`imageBase64`); se o aviso de cartão chega com o mesmo `customer`; quais avisos marcar no webhook (`PAYMENT_*` e `SUBSCRIPTION_*`).

## VALE SOBRE O RESTO: sem plano grátis (pedido por voz em 30/12/2026)
Cada conta criada tem 14 dias com tudo liberado. Depois disso o app fica bloqueado até a pessoa pagar um plano, qualquer um. Não existe mais plano grátis nem queda para o Essencial grátis.

Proposta de Claude para montar assim, ainda sem o ok dele:
- Preços confirmados por ele por voz em 30/12/2026 (valem sobre os antigos): Básico R$ 19,99 por mês, até 3 pessoas; o maior R$ 39,99, com tudo liberado, "até mais de cinco pessoas na equipe". Limite do maior: até 10 pessoas (confirmado por ele; é o limite que já existe no banco). Os dois planos liberam tudo; só muda o tamanho da equipe (confirmado por ele: "Sim, tudo nos dois").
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
1. O usuário aprova as telas. Falta saber se a regra vale para a Marli; até lá, ela fica como cortesia.
2. ~~Construir desligado~~ (feito). Depois do ok: aplicar `migracao_assinatura.sql`, publicar a função e o app, tudo desligado.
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
