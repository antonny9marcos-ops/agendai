# Mensagens, retorno e cartão fidelidade (plano salvo em 20/12/2026)

## De onde veio
Sugestão de uma possível usuária (manicure, unha em gel), em áudio repassado pelo usuário:
- Mensagens prontas com **foto anexada**.
- **Envio automático** da mensagem quando o agendamento é feito.
- Explicação do usuário: é marketing de retorno. Ex.: a cliente fez unha em gel, a manutenção tem prazo; o app conta os dias e, perto do prazo, manda: "Sua manutenção está chegando, remarque com a gente. Faltam 5 manutenções para ganhar uma esmaltação em gel grátis + uma manutenção grátis", com uma **fotinha explicativa** junto.

## Limites técnicos (explicados ao usuário)
- O método grátis atual (link wa.me) só leva texto e exige que alguém aperte enviar. Não anexa foto e não envia sozinho.
- Envio automático e imagem no topo da mensagem só com a API oficial do WhatsApp (planos pagos). Cada modelo precisa de aprovação da Meta.
- Mensagem com promoção/brinde = categoria **marketing** na Meta: mais cara que lembrete (utilidade), com limite de envios por cliente e exige que o cliente tenha aceitado receber.
- LGPD: promoção só para quem aceitou. Colocar caixinha "Quero receber avisos de retorno e promoções" na página de agendamento.

## Já feito
- 20/12/2026: **lembrete editável antes de enviar** (pedido do usuário como prioridade). Toque em "Lembrete" abre uma janela com o texto pronto para ajustar, botão "Voltar ao texto padrão" e "Abrir no WhatsApp". O app marca como enviado.

- 20/12/2026: **caixinha de aceite (LGPD)** na página de agendamento, sempre começa desmarcada (aceite pré-marcado não vale pela LGPD nem para a Meta), com aviso de como os dados são usados e "cancele respondendo SAIR". Fica gravado no cliente (`aceita_avisos`, data e origem link/app); o dono pode marcar ou tirar na ficha do cliente. Mensagens de promoção/retorno só podem ir para quem tem aceite.

## Fase 1 (grátis) — feita e publicada em 20/12/2026
1. Prazo de retorno por serviço (Serviços > "Volta em quantos dias?", coluna `servicos.retorno_dias`).
2. Lembretes > aba "Hora de voltar": quem tem prazo vencido ou vencendo em 3 dias e nada marcado. "Chamar" abre o WhatsApp com mensagem editável + link de agendamento + progresso do cartão. Só para quem tem aceite (LGPD); registra `clientes.retorno_avisado_em` e passa para "Já chamados". Painel mostra quantos estão no prazo; "Chame de volta" (45 dias) não repete quem tem serviço com prazo.
3. Cartão fidelidade (Ajustes): liga/desliga, selos para ganhar, prêmio, quais serviços contam, contar a partir de uma data. Conta no servidor (função `cartao_fidelidade`, todo o histórico). Selos e "Registrar prêmio usado" na ficha (`clientes.fidelidade_resgates`).
4. Página do cartão da cliente: `?cartao=<token>` (token secreto por cliente, `clientes.cartao_token`), só primeiro nome, selos, prêmio disponível, próximo horário, botões Agendar e WhatsApp. Segue o tema do celular.
5. Mensagens prontas editáveis em Ajustes (confirmação, lembrete, hora de voltar, aniversário) com etiquetas {nome} {servico} {dia} {hora} {profissional} {negocio} {link} {fidelidade} {cartao}. Guardadas em `negocios.modelos` (só o que difere do padrão).
6. Depois de criar ou reagendar um horário, abre a confirmação pronta para mandar ("Agora não" para pular).
7. ~~Caixinha de consentimento (LGPD)~~ feito.
Migração: `migracao_retorno_fidelidade.sql` (+ coluna `retorno_avisado_em`).

## Fase 2 (planos pagos, API oficial)
- Disparo automático no dia certo (retorno, véspera, logo após agendar), com a imagem do cartão fidelidade no topo.
- Separar modelos de utilidade (lembrete/confirmação) dos de marketing (retorno com brinde), por causa do preço e das regras da Meta.

## Pergunta em aberto para a usuária
Que foto ela quer mandar: preços, endereço, fotos dos trabalhos ou promoção?
