# Equipe: perfil e financeiro de cada profissional (salvo em 20/12/2026)

## Regra combinada com o usuário
O dono (ou dona) cria o perfil de cada funcionário. Cada funcionário tem o próprio acesso (convite por e-mail em Equipe > Acesso ao app; ele mesmo cria a senha) e vê só o que é dele. Nunca vê o financeiro geral do dono nem o ganho dos colegas. Garantir sempre no banco (RLS/funções), não só na tela.

## Feito
- 20/12/2026 — Fase 2 "Meu perfil" (ver CLAUDE.md e `migracao_perfil_equipe.sql`): foto, apresentação, WhatsApp, serviços que faz, dias de trabalho, horário próprio, link pessoal `?agendar=slug&pro=id`, tela Meu perfil do funcionário, página do cliente com fotos e filtro por serviço/folga.

## Pendente (na ordem sugerida)
1. **Acesso mais fácil de achar** (proposto, aguardando resposta do usuário): ao cadastrar um funcionário novo, perguntar "Quer dar acesso ao app?"; mostrar "Acesso ao app" também dentro do modal do perfil. Perguntado ao usuário se algo falhou ao dar acesso ou se era só visibilidade.
2. **Intervalo de almoço** por profissional (pedido comum em salão): bloquear na agenda interna e em `horarios_livres`.
3. **Fase 1 "Meu financeiro"** do funcionário:
   - ganhos do período (atendimentos concluídos, valor gerado, parte dele), gráfico e comparação com o mês anterior;
   - comissão por serviço (opcional; senão vale a % única);
   - vales/adiantamentos: o usuário não respondeu quem registra (opções: só o dono, ou funcionário pede e dono aprova);
   - saldo "a receber do salão" = ganhos − vales − pagamentos;
   - fechamento (semanal/quinzenal/mensal — o usuário não escolheu ainda): dono fecha, marca pago, funcionário confirma; comprovante por WhatsApp;
   - na tela Equipe do dono: saldo de cada um, "Fechar e pagar", histórico;
   - modelo por profissional: comissionado ou parceiro (Lei do Salão Parceiro 13.352/2016). O app só registra e soma; não calcula imposto.
4. **Fase 3 (opcional):** despesas próprias e meta pessoal do funcionário, visíveis só para ele.

Tabelas previstas para a Fase 1: comissão por serviço, movimentos do profissional (vale, pagamento), fechamentos.
