# Agendaí — contexto para o Claude Code

Este arquivo carrega o histórico do projeto, que começou em conversas no claude.ai (19 e 20/12/2026). Leia antes de qualquer tarefa. Fale sempre em português do Brasil.

## Quem é quem
- O usuário é "a pessoa da ideia". Claude atua como **engenheiro e designer-chefe**: analisa criticamente cada sugestão antes de decidir, pesquisa o que usuários de apps concorrentes reclamam e pedem, e explica as escolhas em linguagem simples (o usuário não é programador).
- Objetivo do produto: que o Agendaí fique bastante famoso e seja vendido por assinatura para vários tipos de negócio.
- Antes de mudanças grandes de visual, mostrar a proposta e esperar aprovação. Sempre deixar backup do que for substituído.

## O produto
App de agendamento por assinatura (inspirado em Booksy e Minha Agenda), responsivo e instalável no celular (PWA), para 8 ramos: beleza, barbearia, saúde, pet, fitness, aulas, automotivo e outros.

- Site no ar: https://antonny9marcos-ops.github.io/agendai/ (GitHub Pages, branch `main`).
- Código: `index.html` (todo o CSS), `app.js` (toda a lógica, JS puro com módulos ES), `config.js` (URL e chave publishable do Supabase), `sw.js` (cache; aumente a versão `agendai-vN` a cada publicação), `manifest.json`, `logo.svg`, `icon-192.png`, `icon-512.png`.
- Banco: Supabase, projeto **Projeto_Agenda** (ref `nmwooowqezuvimrbggsi`, região sa-east-1). Estrutura em `supabase_schema.sql` + `migracao_login_equipe.sql` + `migracao_consentimento.sql` + `migracao_retorno_fidelidade.sql` + `migracao_logo.sql` + `migracao_perfil_equipe.sql` (todos já aplicados no projeto real) + `migracao_base_segura.sql` (limites do link público e ajustes de desempenho; aplicada em 22/12/2026 como migração `base_segura`) + `migracao_comanda.sql` (comanda, produtos, pagamentos; 22/12/2026, migração `comanda`).
- Publicar = commit + push na `main`.

### Banco (resumo)
planos (essencial/profissional/equipe), negocios (por slug), membros (dono/admin/profissional), profissionais, servicos, clientes, agendamentos (sem conflito de horário por exclusão; colunas `lembrete_em` e `confirmado_em`), despesas, pagamentos_assinatura, convites. RLS por negócio: profissional vê e mexe só na própria agenda; admin vê tudo menos acessos e assinatura; só o dono convida e remove acesso. Funções públicas do link do cliente: `pagina_publica` (inclui o WhatsApp do negócio), `horarios_livres`, `agendar_publico`, `cartao_fidelidade` (por token secreto). Funções internas: `aceitar_convites`, `remover_acesso`, `pode_agendar`, `is_membro`. Plano e assinatura só mudam pelo servidor (gatilho `protege_assinatura`).

### O que já funciona
- Login por e-mail, cadastro do negócio com 8 ramos, agenda dia/semana, clientes com ficha por ramo, serviços, equipe com comissões, financeiro com despesas e meta, link público de agendamento (`?agendar=slug`).
- Login da equipe por convite (Equipe > Acesso ao app; link enviado por WhatsApp; troca de negócio quando a pessoa está em mais de um).
- Painel com dashboard: mês até hoje comparado aos mesmos dias do mês anterior, ticket médio, previsão do mês, a receber, ocupação, faltas, frases automáticas, gráficos de 6 meses e dias da semana, "Chame de volta" (sumidos há 45+ dias) e rankings.
- Logo do negócio (20/12/2026): no cadastro e em Ajustes. O app transforma a imagem num ícone quadrado de 512px (fundo branco, escuro para logo clara, ou a cor do fundo da própria imagem) e guarda no bucket público `logos` do Storage (pasta = id do negócio; só dono/admin enviam). `negocios.logo_url`. Aparece no topo do menu (com o nome do negócio; "feito com agendaí" pequeno no rodapé), no topo do celular, na página de agendamento e no cartão. `aplicarMarca()` troca o manifesto (blob) e o apple-touch-icon: o painel instala com nome e ícone do negócio; a página `?agendar=slug` e o cartão instalam como app do negócio para a cliente.
- Perfil da equipe (20/12/2026): dono/admin edita em Equipe (foto, nome, WhatsApp, apresentação, comissão, serviços que faz, dias de trabalho, horário próprio; vazio = igual ao negócio) e copia o link pessoal `?agendar=slug&pro=id`. O profissional tem a tela "Meu perfil": muda só foto, apresentação e WhatsApp (função `atualizar_meu_perfil`); vê horário, serviços e comissão sem editar. `horarios_livres` e `slots()` respeitam dias/horário/serviços de cada um; agenda mostra "Folga neste dia". Página do cliente mostra foto e apresentação e filtra quem faz o serviço. Fotos no bucket `logos` como `<negocio>/pro-<id>-<n>.jpg`. Profissional nunca vê o financeiro geral (só o próprio, no painel). Equipe e ganhos (22/12/2026): tela "Meus ganhos" do profissional (`vGanhos`: ganhos do mês, comparação com o mês anterior, a receber, gráfico por dia, lista de atendimentos; só os dele); tela Equipe do dono com filtro Dia/Mês e total da equipe; perfil do profissional mostra "Acesso ao app" e o dia a dia do mês (`diaADia`); ao cadastrar um profissional o dono é convidado a dar acesso. Helper `comDe(ags, p)` calcula atendimentos, gerado e comissão (só concluídos e pagos). Pendências (intervalo de almoço, vales/saldo/fechamento) em `docs/planos/equipe.md`.
- Comanda em aberto (22/12/2026, pedido de futura cliente): "Concluir" abre a comanda (`mComanda`) em vez de marcar pago. Comanda aberta = `status='concluido'` e `pago=false`; fecha quando os pagamentos cobrem total + gorjeta. Colunas novas em `agendamentos`: `itens` (jsonb: extras tipo servico/produto/outro com ref, nome, valor, qtd), `desconto`, `gorjeta`, `pagamentos` (jsonb: forma pix/dinheiro/debito/credito/outro, valor, em), `pago_em`; origem `balcao` para "Nova comanda" sem horário (cliente opcional, vira "Cliente sem cadastro"). Tabela `produtos` (dono/admin cadastram em Serviços; todos veem). Regras: `val(a)` = total da comanda sem gorjeta (é o faturamento); `valCom(a)` = só serviços, com desconto proporcional (base da comissão); gorjeta vai 100% para o profissional e fica fora do faturamento e do lucro; pagamento em partes (o resto fica em aberto); troco calculado no dinheiro (grava só o que ficou); recibo pelo WhatsApp (`msgRecibo`); quadro "Comandas em aberto" no Painel e na Agenda (`boxAbertas`); "Caixa do dia" por forma de pagamento no Financeiro (`caixaDo`, `boxCaixa`). Profissional fecha as comandas dos próprios atendimentos (RLS `pode_agendar`).
- Lembretes em um toque (tela Lembretes): abre o WhatsApp do próprio negócio com a mensagem pronta, registra envio e confirmação; botão "Confirmar pelo WhatsApp" na página do cliente.

- Base segura (22/12/2026): `agendar_publico` limita o link público (até 3 horários futuros por telefone em cada negócio, 10 agendamentos por hora por endereço de internet, 40 por hora por negócio, só até 60 dias à frente). A tabela `link_tentativas` guarda só o hash sha256 do IP por 1 dia, sem leitura pela API. Páginas `termos.html` e `privacidade.html` (contato antonny9marcos@gmail.com, Parauapebas/PA; o usuário ainda não deu nome ou empresa), ligadas no rodapé da página inicial, no cadastro e na página de agendamento.

### Próximos passos (ordem decidida pela pesquisa)
1. Cobrança da assinatura (Asaas ou Mercado Pago): Pix e cartão, plano muda ao confirmar, cancelamento com um clique pelo app.
2. Lembretes automáticos pela API oficial do WhatsApp nos planos pagos (custo ~R$ 0,04–0,05 por lembrete de utilidade; confirmação pode sair grátis quando o cliente manda a 1ª mensagem; conferir se as regras de preço da Meta mudaram em out/2026).
3. ~~Forma de pagamento por atendimento e fechamento de caixa~~ (feito em 22/12/2026 com a comanda; falta só um "fechamento" formal do caixa com sangria e conferência). 4. Sinal/cobrança por falta. 5. QR Code e botão do Instagram. 6. Avaliações e fotos. 7. Importar clientes.
- **Mensagens, retorno e fidelidade** (pedido de usuária real, 20/12/2026): plano completo em `docs/planos/mensagens-retorno-fidelidade.md`. Já feito: lembrete editável antes de enviar e caixinha de aceite LGPD (colunas `clientes.aceita_avisos`, `aceite_avisos_em`, `aceite_avisos_origem`; `agendar_publico` tem `p_aceite`; ver `migracao_consentimento.sql`). Caixinha nunca pré-marcada. Fase 1 grátis feita em 20/12/2026 (prazo de retorno, aba Hora de voltar, cartão fidelidade com página `?cartao=token`, mensagens editáveis em Ajustes, confirmação após agendar; ver `migracao_retorno_fidelidade.sql`). Falta a Fase 2 (API oficial) e a resposta da usuária sobre a foto.
Posicionamento: preço único e claro com WhatsApp incluído, cancelamento com um clique, app que não trava, painel que fala português. Documento completo: https://claude.ai/artifact/JM6SLB9afZUK7SVgXciVHR

## Design — situação atual (IMPORTANTE)
- Visual oficial desde 20/12/2026: **B · Folhinha com acento rosa #FF8DA1**, escolhido pelo usuário entre 3 direções (A menta, B laranja, C vermelho). Tudo em `tema.css` (carregado depois do CSS do `index.html`, sobrescreve os tokens). Fontes: Hanken Grotesk no app; Bricolage Grotesque só nos títulos da página de venda.
- Movimento assinatura: dias como folhas de calendário com aba rosa (semana da agenda e escolha do dia na página do cliente). Rosa nunca vira cor de texto de alerta; texto rosa usa `--gold-ink` #b3264a. Texto em cima do rosa é sempre escuro (#1c1917, contraste 8:1); branco em rosa é proibido (2,2:1).
- Os nomes antigos das variáveis continuam (`--gold` = rosa, `--gold-ink` = rosa escuro para texto) para não mexer no app.js.
- As outras direções estão em `direcoes/` (a.css, c.css, b-laranja.css) só como referência; o ramo `redesign-propostas` tem o seletor `?dir=`.
- Backups: `backup-design-original` (protótipo branco/vermelho), `backup-design-premium-v1` (marfim/preto/dourado, que o usuário não gostou) e `backup-antes-folhinha`.
- Gosto do usuário: claro e arejado, títulos grandes e confiantes, pílulas, cartões brancos com cantos grandes e sombra quase invisível, preto só como cor de ação, UM acento vivo.
- Regras: painel/agenda/lembretes = modo Operar (uma família sans, escala fixa, controles padrão); página de venda = Persuadir; página do cliente = Operar com a marca do negócio. Nada de barra colorida em um lado de cartões, rótulo em caixa alta acima de títulos, ▲▼ como ícones (usar SVG), cartões dentro de cartões. Contraste ≥4,5:1, foco visível, reduzir movimento, números tabulares.
- Página inicial e login refeitos em 20/12/2026 (aprovados): hero com celular de exemplo + folhinha + balão de WhatsApp (rotulado "Exemplo de tela"), ramos em pílulas, "Como funciona" em faixa escura com folhinhas, bento "O que muda no seu dia", planos, faixa rosa final. Login dividido: painel rosa com folhinha da data de hoje (`artAuth` no app.js) + formulário. CSS em `tema.css` (prefixos `l-` e `a-`). Não prometer o que ainda não existe (cancelamento em um clique, tempos de configuração). Backup: ramo `backup-antes-inicio-login`.
- Tema escuro do celular (20/12/2026): app, página do cliente e formulário de login seguem o tema do aparelho; página inicial e painel rosa do login são sempre claros (`color-scheme:light` + `color:var(--ink)` no `#land`). Nunca usar #fff/#1c1917 fixos fora do rosa: usar `var(--card)`, `var(--ink)`, `var(--surface)`. Testar sempre também com `color_scheme='dark'` no Playwright.
- Pendente: montar a skill de design do Agendaí a partir de `docs/design/referencias/` + esta direção; revisar logo (hoje: quadradinho rosa + "agendaí") e telas restantes (clientes, serviços, equipe, financeiro, ajustes).

## Skills para instalar neste Claude Code
- `npx impeccable install` (depois `/impeccable init` no projeto) — crítica, auditoria e piso de qualidade.
- `npx skills add Leonxlnx/taste-skill` — direção de arte e textos (a versão completa, com scripts, só roda aqui no Claude Code).

## Imagens e vídeo (MCP Higgsfield, instalado pelo usuário em 20/12/2026)
- Usar para a página de venda (cenas dos ramos com o app em uso, nada genérico), vídeos curtos de divulgação e imagens de exemplo em testes.
- Nunca como prova falsa: nada de "foto de cliente", depoimento, logo de parceiro ou número inventado. Rotular amostras.
- Nada de imagem decorativa sem relação com a mensagem, e nenhuma imagem no painel (modo Operar).
- Mesma luz e estilo em todas as imagens de uma página; texto alternativo em todas; otimizar o peso (webp/avif) antes de publicar.

## Como testar
- Não há build: abrir `index.html` por um servidor local (ex.: `npx serve .` ou `python3 -m http.server`) e testar no navegador, no tamanho de computador e de celular (390px).
- Para testar sem o banco real, dá para interceptar o import do supabase-js e servir um cliente falso em memória (foi assim que as telas foram testadas no claude.ai).
- Nunca commitar chaves secretas. O `config.js` só tem a chave publishable, que é pública por desenho; a segurança está no RLS.
