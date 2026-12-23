# Notas das telas do Agendaí

Rodada 1 · 22/12/2026 · v23 (commit 919ca10). Rodada 2 · 23/12/2026 · v24.
Meta: **8 em todas as telas** (confirmada pelo usuário em 23/12/2026).

## Régua (igual em todas as rodadas)

Cada tela recebe de 0 a 2 pontos em 5 critérios, total 10.

| Critério | 0 | 1 | 2 |
| --- | --- | --- | --- |
| 1. Clareza | Não dá para saber para que serve | Entende, mas o principal fica escondido | Em 5 segundos sabe o que é e o que fazer |
| 2. Ordem e simetria | Quebrada ou estoura a tela | O mais importante não está em cima, ou há linhas tortas e excesso de rolagem | O principal em cima, alinhado, controles da mesma altura |
| 3. Acessibilidade medida | Falha grave (sem nome, contraste ruim, sem teclado) | Falhas pequenas | Nomes, contraste ≥4,5:1, alvos ≥24px e teclado ok |
| 4. Estados | Vazio ou erro sem explicação | Alguns casos sem explicação | Vazio, erro e carregando explicam o que fazer |
| 5. Acabamento e verdade | Quebra as regras da marca ou promete o que não existe | Um destaque demais, texto técnico ou detalhe fora do padrão | Um destaque por tela, regras do CLAUDE.md seguidas, só promete o que existe |

Referência de comparação: Booksy, Trinks e Minha Agenda (apps que os clientes já conhecem).

## Notas

| Tela | C1 | C2 | C3 | C4 | C5 | Nota | O que mais custa ponto |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Lembretes | 2 | 2 | 2 | 2 | 1 | **9** | Cada linha tem um botão rosa "Lembrete" competindo com "Enviar próximo" |
| Financeiro | 2 | 2 | 2 | 1 | 2 | **9** | Sem meta definida mostra "R$ 0,00 de R$ 0,00 · 0%" em vez de convidar a definir |
| Página do cliente | 2 | 2 | 2 | 2 | 1 | **9** | Topo simples; sem logo vira só o nome |
| Clientes | 2 | 1 | 2 | 2 | 1 | **8** | No celular cada cliente ocupa 6 linhas; telefone sem formato (11988887777) |
| Serviços | 2 | 1 | 2 | 2 | 1 | **8** | 5 linhas por serviço, com "Retorno —" e "Feitos no mês 0" ocupando espaço |
| Equipe | 2 | 1 | 2 | 2 | 1 | **8** | Horário cortado ("Seg, Ter, ... S..."); linha da dona com "Comissão 0%" e "Ganho R$ 0,00" |
| Painel | 1 | 1 | 2 | 2 | 1 | **7** | 15 comandas em aberto antes do resumo do mês; 5 telas de altura; 15 botões rosa "Fechar" |
| Agenda | 1 | 1 | 2 | 2 | 1 | **7** | Os horários do dia ficam abaixo da lista de comandas em aberto; 3 linhas de botões antes do conteúdo |
| Ajustes | 1 | 1 | 2 | 2 | 1 | **7** | Uma página de quase 6 telas misturando negócio, fidelidade, mensagens, plano e conta; texto técnico "Stripe, Mercado Pago ou Asaas" |
| Planos (página inicial) | 1 | 2 | 2 | 2 | 0 | **6** | "Mais escolhido" inventado; diferenças entre planos que o app não aplica; "Grátis" junto de "14 dias grátis em qualquer plano" |

Média: 7,8. Abaixo da meta de 8: Painel, Agenda, Ajustes e Planos.

## Como foi medido

- Capturas no navegador de teste a 390px (tamanho do iPhone), tema escuro, com dados de exemplo; capturas reais do iPhone do usuário (22/12/2026, conta vazia).
- Medido por script em cada tela: estouro de largura, nomes de controles, contraste de todos os textos, tamanho dos alvos, altura dos controles por linha, altura total da página. Nenhuma falha de nome, contraste ou alvo (um alerta de contraste no Painel era falso, conferido a olho).
- Promessas da página inicial conferidas no código (`app.js`, `index.html`) e no banco real (`planos`, `negocios`).
- Notas dadas por Claude, sem juiz independente. São julgamento; os critérios 2 e 3 têm partes medidas.

## Rodada 2 (23/12/2026, v24)

| Tela | Antes | Depois | C1 | C2 | C3 | C4 | C5 | O que mudou / o que ainda falta |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Painel | 7 | **8** | 2 | 2 | 2 | 2 | 1 | Comandas em aberto viram uma linha ("15 comandas em aberto · R$ 1.000,00 a receber · Ver") e o resumo do mês sobe; página de 4318 para 3598px; "Fechar" sem rosa. Falta: "Enviar agora" e "Novo agendamento" disputam o rosa |
| Agenda | 7 | **8** | 2 | 1 | 2 | 2 | 2 | Horários do dia antes das comandas; botões em 3 grupos (dia, visão, ações); setas e Atualizar viraram ícones SVG com nome; página de 1988 para 1278px. Falta: no celular ainda são 3 linhas de botões |
| Ajustes | 7 | **8** | 2 | 1 | 2 | 2 | 1 | Atalhos para as 6 seções (Negócio, Fidelidade, Mensagens, Link, Plano, Conta) com foco no título; sai "Stripe, Mercado Pago ou Asaas". Falta: página longa; a caixa de planos repete as diferenças que o app não aplica |
| Planos | 6 | **8** | 1 | 2 | 2 | 2 | 1 | "Mais escolhido" virou "Recomendado" (sem caixa alta); sai "Valores de exemplo" e "Relatórios completos"; texto explica o teste; botões "Começar grátis" e "Testar 14 dias grátis". Falta: decidir se o app bloqueia recursos por plano ou se a página diz que vêm em todos; perguntas frequentes depois da cobrança |

Média: 7,8 → 8,3. Todas as telas em 8 ou mais.

Como foi conferido: medição por script a 390px escuro e 1280px claro (sem estouro, controles de 44px, todos os botões com nome), atalhos testados um a um (os 6 levam ao título certo e põem o foco nele), lista de comandas abre pelo teclado e continua aberta ao trocar de tela, visão do profissional, console sem erros. Não conferido: Safari do iPhone e leitor de tela real.
