# Ligar os lembretes automáticos (preparado em 24/12/2026)

Tudo está pronto e **desligado**. Faltam só os dados da Meta. Quem coloca senhas, códigos e chaves é o usuário, direto nos sites; nunca no chat nem no código.

## Parte 1 — Teste, com o número de teste da Meta
1. **Conta:** entrar em https://developers.facebook.com com o Facebook e fazer o cadastro de desenvolvedor.
2. **Aplicativo:** criar um app com o caso de uso do WhatsApp. A Meta cria sozinha uma conta e um número de teste.
3. **Seu celular:** na tela de configuração da API, adicionar o próprio número como destinatário e confirmar o código.
4. **Modelo:** no Gerenciador do WhatsApp, criar o modelo abaixo e esperar a aprovação.
5. **Chaves:** em Supabase > Projeto_Agenda > Edge Functions > Secrets, criar:

| Nome | De onde vem |
|---|---|
| `WHATSAPP_TOKEN` | chave de acesso (a temporária vence logo; para valer, criar um usuário do sistema) |
| `WHATSAPP_PHONE_ID` | identificação do número (não é o telefone) |
| `WHATSAPP_APP_SECRET` | "Chave secreta do app", nas configurações básicas |
| `WHATSAPP_VERIFY_TOKEN` | uma frase inventada pelo usuário, a mesma do passo 6 |

6. **Respostas:** em Webhooks do WhatsApp, colocar o endereço `https://nmwooowqezuvimrbggsi.supabase.co/functions/v1/whatsapp`, a frase do passo 5 e assinar o campo `messages`.
7. **Ligar em teste** (Claude faz): preencher `negocios_teste` e `telefones_teste` e mudar `ligado` para true em `mensagens_config`. Com `so_teste = true`, só esses telefones recebem.
8. **No app:** Ajustes > Lembrete automático > ligar; marcar o aceite na ficha do cliente de teste; criar um horário para amanhã. O lembrete sai entre 9h e 20h, depois de 2 horas do agendamento (para testar na hora, Claude ajusta a data de criação).

### Modelo da mensagem
Nome `lembrete_horario` · categoria **Utilidade** · idioma Português (BR)

> Olá, {{1}}! Passando para lembrar do seu horário em {{2}}: {{3}}, às {{4}}. Você confirma?

- Rodapé: `Enviado pelo Agendaí. Para parar, responda SAIR.`
- Botões de resposta rápida, nesta ordem: `Confirmar` e `Não vou conseguir`
- Exemplos: {{1}} Maria · {{2}} Studio Bella · {{3}} sábado, 26/12 · {{4}} 14:00

## Parte 2 — Para valer
1. Um chip só do Agendaí, que não esteja em uso no WhatsApp.
2. Cartão cadastrado na Meta pelo usuário.
3. Trocar as chaves pelas do número novo e recriar o modelo na conta dele.
4. Conferir o preço na tabela oficial em reais (muda em 01/01/2027) e ajustar `preco_lembrete`.
5. Claude muda `so_teste` para false. Começar com 1 ou 2 negócios.

**CNPJ:** o usuário não tem (24/12/2026) e procura um sócio. A Meta deixa começar com 250 pessoas por 24h; verificar a empresa serve para aumentar esse limite. Não confirmado se aceitam pessoa sem empresa na verificação.

## Travas (tabela `mensagens_config`)
Lembretes: 500 por mês no total (~R$ 17,50), 200 por mês por negócio, 200 por dia. Respostas automáticas: 900 por mês (a Meta dá 1.000 grátis).
**Desligar tudo na hora:** `update mensagens_config set ligado = false;`

## Como funciona
- A cada 15 minutos o banco (`pg_cron`, `disparar_lembretes`) chama a função `whatsapp`, que reserva os lembretes da véspera (`pega_lembretes`) e envia. A reserva impede mensagem repetida.
- Só recebe quem aceitou (`clientes.aceita_lembrete`), de negócio que ligou (`negocios.lembrete_auto`), com plano pago ou em teste grátis válido.
- "Confirmar" marca o horário como confirmado. "Não vou conseguir" só avisa na tela Lembretes: **não cancela** o horário. "SAIR" tira os aceites.
- Lembrete que falhou aparece em Lembretes como "Automático falhou", para mandar com um toque.
- Código em `supabase/functions/whatsapp/`; testes em `testes/whatsapp.test.mjs`; banco em `migracao_lembretes_automaticos.sql`.

## Conferir no primeiro teste real
- O formato dos botões no envio (a documentação lida não mostrava o exemplo completo).
- O que a Meta devolve quando a pessoa toca no botão.
- A confirmação e o "SAIR" chegando ao app.
