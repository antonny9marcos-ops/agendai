# Conta de testes do Asaas (Sandbox): passo a passo do usuário

Nada aqui cobra dinheiro de verdade. A conta de testes é separada da conta real. As chaves vão direto do Asaas para o Supabase: nunca no chat, nunca no código.

1. **Criar a conta:** abrir https://sandbox.asaas.com/ no computador e seguir o cadastro.
2. **Gerar a chave:** menu do usuário > Integrações > Chaves de API. Nome: Agendaí testes. Aparece uma vez só: copiar.
3. **Colar no Supabase:** https://supabase.com/dashboard/project/nmwooowqezuvimrbggsi/functions/secrets, nome `ASAAS_API_KEY`, valor = a chave.
4. **Criar o aviso de pagamento:** no Asaas de testes, menu do usuário > Integrações > Webhooks > Criar Webhook.
   - Nome: Agendaí
   - URL: `https://nmwooowqezuvimrbggsi.supabase.co/functions/v1/assinatura`
   - Token: botão Gerar token. Copiar e guardar no Supabase com o nome `ASAAS_WEBHOOK_TOKEN`.
   - Ativado: sim. Fila interrompida: não. Tipo de envio: sequencial.
   - Eventos: todos os de cobranças e todos os de assinaturas.
5. **Avisar Claude.** `ASAAS_AMBIENTE` só na conta de verdade (valor `producao`); sem ele, a função usa o ambiente de testes.

Depois, Claude: tirar a cortesia só do cadastro `marcos`, apontar `assinatura_config.negocio_teste` para ele e testar assinar, pagar, atrasar, trocar e cancelar. Nunca usar o negócio da Marli. Para o Pix no ambiente de testes pode ser preciso cadastrar uma chave Pix na conta de testes. No painel de testes dá para confirmar o pagamento de uma cobrança à mão.

Fontes (30/12/2026): docs.asaas.com/docs/sandbox, /chaves-de-api, /criar-novo-webhook-pela-aplicacao-web, /tipos-de-envio, /como-adicionar-dinheiro-para-testes.

## Andamento (30/12/2026)
Passos 1 a 5 feitos. Tudo foi testado no Asaas de testes, só com o cadastro `marcos`.

| Teste | Resultado |
|---|---|
| Assinar cria a cobrança e o aviso chega ao app | certo |
| Trocar de plano, antes e depois de pagar | certo |
| Mensalidade vencida | certo |
| Teste acabou sem pagar: app pausado e link fechado | certo |
| Pagamento confirmado (simulado no painel): app liberado, "Pago até 29/01" | certo |
| Cancelar sem pagar e cancelar já pago (usa até o fim do mês pago) | certo |
| Código Pix na página de pagamento (QR Code e copia e cola) | certo desde as 18h49; antes a conta não gerava |
| Depois de pagar, a página volta sozinha ao app já liberado | certo |
| Cartão com o app pausado: pagou (cartão de teste), avisos em menos de 1 segundo, app liberado, "Cartão, automático todo mês" | certo |
| Cancelar a assinatura do cartão | certo |
| Cartão recusado, estorno e a 2ª cobrança automática do cartão | ainda não testados no Asaas |

- **Pix (resolvido em 30/12/2026, às 18h49):** à tarde o Asaas respondia "Você não possui uma chave Pix cadastrada para recebimentos de cobranças via Pix", mesmo com chaves aleatórias na lista, e criava boleto no lugar. Horas depois, sem mudança nossa na conta, passou a gerar o código. A causa não foi confirmada; o mais provável é que a chave demore a valer. Por isso, na conta de verdade, cadastrar a chave Pix com antecedência e conferir uma cobrança antes de ligar. O pagamento do teste foi simulado no painel: nenhum Pix real foi feito.
- **Cartão (corrigido em 30/12/2026, função versão 8 e migração `assinatura_cartao`):** com um cliente já pronto (`customer`), o Asaas recusa a página do cartão se faltar telefone e endereço. Agora a pessoa preenche na página do Asaas; mandamos só nome, CPF e e-mail (`customerData`) e, se ele recusar, a página abre em branco. Nome com uma palavra só é recusado ("O campo name é inválido"). Quem cria o cliente é o Asaas, então o aviso acha o negócio por `externalReference` ou `checkoutSession` (`migracao_assinatura_cartao.sql`), e a função desliga os avisos pagos desse cliente. O preenchimento automático com nome completo ainda não foi visto na página de verdade.
- No cartão a página não volta sozinha: mostra "Pagamento confirmado" e o botão "Acompanhar meu pedido", que leva ao app. No Pix ela volta sozinha.
- Cartões de teste do Asaas: https://docs.asaas.com/docs/testando-pagamento-com-cart%C3%A3o-de-cr%C3%A9dito
- **Proteção (função, desde a versão 6):** se vier boleto, troca para Pix; antes de mandar a pessoa pagar, confere se o código Pix existe. Sem código, apaga a assinatura e avisa. Ninguém cai numa página sem como pagar.
- **A conta de verdade também vai precisar de:** (1) o endereço do site em Minha Conta > Informações > Site, senão a assinatura é recusada ("Não há nenhum domínio configurado"); (2) uma chave Pix valendo. Testar um Pix de verdade antes de ligar para todos.
- **Atenção:** a página de pagamento do Asaas mostra a quem paga o nome completo, o CPF e o e-mail do titular da conta. Ver com o usuário antes de ligar.
- **Como ficou:** `marcos` voltou ao normal (`cortesia = true`, `teste_ate = 2027-01-12`, `negocio_teste = null`); o histórico dos testes continua nas tabelas `assinaturas`, `pagamentos_assinatura` e `assinatura_eventos`. No Asaas de testes sobrou uma cobrança avulsa de R$ 10,00 ("Teste do codigo Pix"), que serve para ver se o Pix apareceu.
- **Para continuar os testes:** `cortesia = false` só no `marcos` e `assinatura_config.negocio_teste` = id dele; o usuário digita o CPF.
