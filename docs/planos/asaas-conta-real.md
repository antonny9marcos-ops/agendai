# Conta de verdade do Asaas: passo a passo

**Titular (decidido em 30/12/2026):** o próprio usuário, com o CPF dele. Não é a Marliene.
Senha, CPF, documentos, chaves e códigos: só ele digita, direto nos sites. Nunca no chat nem no código.
Nada disto liga a cobrança: ela só começa com `migracao_assinatura_ligar.sql`, com um ok próprio dele.

**Andamento (30/12/2026):** conta criada, documentos enviados e **conta APROVADA** no mesmo dia. Passo 2 feito: site gravado e chave Pix aleatória cadastrada. `ASAAS_API_KEY` (de produção) e `ASAAS_AMBIENTE` salvos no Supabase em 30/12/2026, às 23h51; ainda sem uso real que confirme a chave. Aviso "Agendaí" criado e ativado no Asaas, `ASAAS_WEBHOOK_TOKEN` trocado em 31/12/2026, às 0h02. A função passou a usar a conta de verdade. Agora: o primeiro Pix de verdade no `marcos` (o preço vem de `planos`, que também aparece na página inicial). Taxas vistas na conta dele: Pix R$ 1,99 (R$ 0,99 até 30/03/2027); cartão à vista 2,99% + R$ 0,49 (1,99% + R$ 0,49 até 30/03/2027). Na prévia da fatura (Minha conta > Personalização) aparecem nome, CPF, e-mail, telefone em parte e cidade; não achamos opção de esconder. Não abrir essa página nem Informações pelas ferramentas: mostram dados dele.

## Ele faz
1. **Criar a conta** em https://www.asaas.com/onboarding/createAccount (sem "sandbox" no endereço), como pessoa física. O Asaas pede CPF, nascimento, endereço, telefone, foto do documento e selfie. A análise leva até 2 dias úteis.
2. **Depois de aprovada:** pôr `https://agendai.wiki.br` em Minha Conta > Informações > Site e criar uma chave Pix na Área Pix (cedo: no ambiente de testes ela demorou a valer).
3. **Chave de API** (Integrações > Chaves de API) e **aviso de pagamento** (Integrações > Webhooks), com os mesmos campos e eventos de `asaas-testes.md`.
4. **Trocar no Supabase, nos Secrets:** `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN` e criar `ASAAS_AMBIENTE` = `producao`. Trocar os três juntos: daí em diante o ambiente de testes deixa de funcionar.

## Claude faz depois
1. Conferir na conta as taxas do contrato dele.
2. Com `negocio_teste` = `marcos` (e `cortesia = false` só nele): um Pix e um cartão de verdade, pagos por ele. Os preços do banco ainda são R$ 39,90 e R$ 89,90: combinar antes o valor do teste.
3. Juntar o ramo `assinatura-textos` (em 30/12/2026 juntava com a versão 51 sem conflito), nova versão, backup.
4. Conferir `cortesia = true` na Marli. Só então, com o ok dele, `migracao_assinatura_ligar.sql` e publicar.

## A decidir com ele antes de ligar
- A página de pagamento do Asaas mostrou, no ambiente de testes, nome completo, CPF e e-mail do titular a quem paga. Não achamos na documentação pública um jeito de esconder: perguntar ao suporte do Asaas ou ver na conta aprovada.
- `termos.html` ainda não diz quem é o responsável. Conferir a regra de identificação do fornecedor em venda pela internet (Decreto 7.962/2013) antes de cobrar.

Fontes (30/12/2026): asaas.com/conta-digital, asaas.com/cobranca-cartao (cartão: dinheiro em 32 dias corridos), asaas.com/pix-asaas, docs.asaas.com/docs/chaves-de-api. A Central de Ajuda não abriu para leitura.

## TESTE ABERTO em 31/12/2026 (desfazer ao terminar)
Com o ok dele: preços do banco trocados para R$ 19,99 e R$ 39,99 (ficam; o site já mostra), `marcos` com `cortesia = false` e `assinatura_config.negocio_teste` = `marcos`. `ligada` continua falsa.
Ao terminar: cancelar a assinatura do teste, `cortesia = true` no `marcos` e `negocio_teste = null`.

**1ª tentativa (31/12/2026, 0h07): recusada, nada cobrado.** A chave é aceita, mas foi criada com **Recebimentos = Nenhuma** (erro 403 `insufficient_permission`, `CUSTOMER:WRITE`). Permissões certas da chave (Chaves de API > três pontinhos > Editar): Recebimentos = Escrita; Extratos, Configurações da conta, Integrações e Saques = Nenhuma. Os pagamentos simulados do ambiente de testes foram marcados como cancelados no `marcos`, porque empurravam o vencimento para fevereiro.

**2ª tentativa (31/12/2026): Pix de verdade FUNCIONOU.** Permissões salvas; assinatura criada às 0h23, R$ 19,99 pago pelo usuário e recebido às 0h24, app liberado sozinho ("Pago até 12/02"). Cancelada pelo app às 0h25, sem erro. O `marcos` continua aberto para o teste do cartão (`negocio_teste`); antes dele, limpar `pago_ate` do `marcos`, senão a 1ª cobrança do cartão fica para 12/02.

Falta antes de ligar: cartão de verdade; decidir sobre o CPF à mostra na página de pagamento; quem é o responsável em `termos.html`; publicar `assinatura-textos` junto com `migracao_assinatura_ligar.sql`, com o ok dele.

**COBRANÇA LIGADA em 31/12/2026**, com o ok dele por voz, junto com a versão 52. O que ainda falta está em "Onde paramos", no CLAUDE.md.
