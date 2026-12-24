# Equipe: perfil e financeiro de cada profissional (salvo em 20/12/2026)

> **Mudou em 24/12/2026 (decisão do usuário):** o funcionário vê só a própria agenda, sem nenhum valor. O que está abaixo sobre o funcionário ver ganhos, saldo ou financeiro próprio não vale mais; esses números ficam só com o administrador.

## Regra combinada com o usuário
O dono (ou dona) cria o perfil de cada funcionário. Cada funcionário tem o próprio acesso (convite por e-mail em Equipe > Acesso ao app; ele mesmo cria a senha) e vê só o que é dele. Nunca vê o financeiro geral do dono nem o ganho dos colegas. Garantir sempre no banco (RLS/funções), não só na tela.

## Feito
- 20/12/2026 — Fase 2 "Meu perfil" (ver CLAUDE.md e `migracao_perfil_equipe.sql`): foto, apresentação, WhatsApp, serviços que faz, dias de trabalho, horário próprio, link pessoal `?agendar=slug&pro=id`, tela Meu perfil do funcionário, página do cliente com fotos e filtro por serviço/folga.

- 22/12/2026 — Acesso mais fácil de achar (pergunta "Dar acesso ao app?" ao cadastrar; "Acesso ao app" dentro do perfil) e primeira parte do "Meu financeiro": tela **Meus ganhos** (ganhos do mês, comparação com o mês anterior, aguardando pagamento, gráfico por dia, lista de atendimentos). Dono vê em Equipe os números de cada um por **dia** ou por **mês**, com total, e o dia a dia de cada profissional no perfil.

## Pendente (na ordem sugerida)
1. (feito em 22/12/2026, ver acima)
2. **Intervalo de almoço** por profissional (pedido comum em salão): bloquear na agenda interna e em `horarios_livres`.
3. **Fase 1 "Meu financeiro"** do funcionário:
   - ~~ganhos do período (atendimentos concluídos, valor gerado, parte dele), gráfico e comparação com o mês anterior~~ (feito em 22/12/2026: tela Meus ganhos);
   - comissão por serviço (opcional; senão vale a % única);
   - vales/adiantamentos: o usuário não respondeu quem registra (opções: só o dono, ou funcionário pede e dono aprova);
   - saldo "a receber do salão" = ganhos − vales − pagamentos;
   - fechamento (semanal/quinzenal/mensal — o usuário não escolheu ainda): dono fecha, marca pago, funcionário confirma; comprovante por WhatsApp;
   - na tela Equipe do dono: saldo de cada um, "Fechar e pagar", histórico;
   - modelo por profissional: comissionado ou parceiro (Lei do Salão Parceiro 13.352/2016). O app só registra e soma; não calcula imposto.
4. **Fase 3 (opcional):** despesas próprias e meta pessoal do funcionário, visíveis só para ele.

Tabelas previstas para a Fase 1: comissão por serviço, movimentos do profissional (vale, pagamento), fechamentos.
