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

## Fase 1 (grátis) — aguardando o "pode fazer" do usuário
1. Prazo de retorno por serviço (ex.: "Manutenção do gel: volta em 21 dias"). Generaliza o "Chame de volta" (hoje fixo em 45 dias).
2. Lista "Hora de voltar" na tela Lembretes, um toque abre o WhatsApp com mensagem editável + link de agendamento + progresso da fidelidade.
3. Cartão fidelidade: regra configurável ("a cada 5 manutenções, ganha 1 esmaltação"), conta pelos atendimentos concluídos, selos na ficha da cliente.
4. Cartão fidelidade digital: página da cliente com os selinhos (estilo folhinha rosa), enviada como link no lugar da foto.
5. Modelos de mensagem editáveis e salvos (Ajustes > Mensagens): confirmação, lembrete, aniversário, retorno, com espaços {nome} {serviço} {dia} {hora} {profissional} {link}.
6. Confirmação logo após salvar um agendamento (abre o WhatsApp com a mensagem pronta e editável).
7. ~~Caixinha de consentimento (LGPD)~~ feito.

## Fase 2 (planos pagos, API oficial)
- Disparo automático no dia certo (retorno, véspera, logo após agendar), com a imagem do cartão fidelidade no topo.
- Separar modelos de utilidade (lembrete/confirmação) dos de marketing (retorno com brinde), por causa do preço e das regras da Meta.

## Pergunta em aberto para a usuária
Que foto ela quer mandar: preços, endereço, fotos dos trabalhos ou promoção?
