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
| Código Pix na página de pagamento | **NÃO FUNCIONA na conta de testes** |
| Cartão, estorno | ainda não testados no Asaas |

- **Pix (em aberto):** o painel lista chaves aleatórias na conta, mas o Asaas responde "Você não possui uma chave Pix cadastrada para recebimentos de cobranças via Pix". Por isso ele cria boleto quando pedimos Pix. As chaves foram aparecendo sozinhas (3 até 16h12); a suspeita, sem confirmação, é que o Asaas gera uma a cada tentativa e nenhuma ativa. A documentação não explica. Próxima tentativa: o registro da função mostra "situação das chaves Pix". Se continuar, perguntar ao suporte do Asaas.
- **Proteção (função, versão 6):** se vier boleto, troca para Pix; antes de mandar a pessoa pagar, confere se o código Pix existe. Sem código, apaga a assinatura e avisa. Ninguém cai numa página sem como pagar.
- **A conta de verdade também vai precisar de:** (1) o endereço do site em Minha Conta > Informações > Site, senão a assinatura é recusada ("Não há nenhum domínio configurado"); (2) uma chave Pix valendo. Testar um Pix de verdade antes de ligar para todos.
- **Atenção:** a página de pagamento do Asaas mostra a quem paga o nome completo, o CPF e o e-mail do titular da conta. Ver com o usuário antes de ligar.
- **Como ficou:** `marcos` voltou ao normal (`cortesia = true`, `teste_ate = 2027-01-12`, `negocio_teste = null`); o histórico dos testes continua nas tabelas `assinaturas`, `pagamentos_assinatura` e `assinatura_eventos`. No Asaas de testes sobrou uma cobrança avulsa de R$ 10,00 ("Teste do codigo Pix"), que serve para ver se o Pix apareceu.
- **Para continuar os testes:** `cortesia = false` só no `marcos` e `assinatura_config.negocio_teste` = id dele; o usuário digita o CPF.
