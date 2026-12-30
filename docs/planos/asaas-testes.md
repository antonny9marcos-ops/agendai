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
- Passos 1 a 5 feitos. Chave e token nos Secrets; os avisos do Asaas chegam (resposta 200). Teste ligado só para `marcos` (`cortesia = false`, `negocio_teste`); ao terminar, voltar `cortesia = true` e `negocio_teste = null`.
- **O Asaas exige na conta, e a conta de verdade também vai precisar:** (1) o endereço do site em Minha Conta > Informações > Site (sem ele, a assinatura é recusada: "Não há nenhum domínio configurado"); (2) uma chave Pix.
- No primeiro teste pedimos Pix e o Asaas criou BOLETO sem avisar (registro de requisições: enviado PIX, devolvido BOLETO). A causa não está confirmada; a suspeita é a chave Pix ainda não valer naquela hora. Desde a versão 4 da função, se vier boleto ela tenta trocar para Pix e, se não der, apaga a assinatura e avisa.
