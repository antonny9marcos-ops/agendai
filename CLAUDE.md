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
- Banco: Supabase, projeto **Projeto_Agenda** (ref `nmwooowqezuvimrbggsi`, região sa-east-1). Estrutura em `supabase_schema.sql` + `migracao_login_equipe.sql` (já aplicados no projeto real).
- Publicar = commit + push na `main`.

### Banco (resumo)
planos (essencial/profissional/equipe), negocios (por slug), membros (dono/admin/profissional), profissionais, servicos, clientes, agendamentos (sem conflito de horário por exclusão; colunas `lembrete_em` e `confirmado_em`), despesas, pagamentos_assinatura, convites. RLS por negócio: profissional vê e mexe só na própria agenda; admin vê tudo menos acessos e assinatura; só o dono convida e remove acesso. Funções públicas do link do cliente: `pagina_publica` (inclui o WhatsApp do negócio), `horarios_livres`, `agendar_publico`. Funções internas: `aceitar_convites`, `remover_acesso`, `pode_agendar`, `is_membro`. Plano e assinatura só mudam pelo servidor (gatilho `protege_assinatura`).

### O que já funciona
- Login por e-mail, cadastro do negócio com 8 ramos, agenda dia/semana, clientes com ficha por ramo, serviços, equipe com comissões, financeiro com despesas e meta, link público de agendamento (`?agendar=slug`).
- Login da equipe por convite (Equipe > Acesso ao app; link enviado por WhatsApp; troca de negócio quando a pessoa está em mais de um).
- Painel com dashboard: mês até hoje comparado aos mesmos dias do mês anterior, ticket médio, previsão do mês, a receber, ocupação, faltas, frases automáticas, gráficos de 6 meses e dias da semana, "Chame de volta" (sumidos há 45+ dias) e rankings.
- Lembretes em um toque (tela Lembretes): abre o WhatsApp do próprio negócio com a mensagem pronta, registra envio e confirmação; botão "Confirmar pelo WhatsApp" na página do cliente.

### Próximos passos (ordem decidida pela pesquisa)
1. Cobrança da assinatura (Asaas ou Mercado Pago): Pix e cartão, plano muda ao confirmar, cancelamento com um clique pelo app.
2. Lembretes automáticos pela API oficial do WhatsApp nos planos pagos (custo ~R$ 0,04–0,05 por lembrete de utilidade; confirmação pode sair grátis quando o cliente manda a 1ª mensagem; conferir se as regras de preço da Meta mudaram em out/2026).
3. Forma de pagamento por atendimento e fechamento de caixa. 4. Sinal/cobrança por falta. 5. QR Code e botão do Instagram. 6. Avaliações e fotos. 7. Importar clientes.
Posicionamento: preço único e claro com WhatsApp incluído, cancelamento com um clique, app que não trava, painel que fala português. Documento completo: https://claude.ai/artifact/JM6SLB9afZUK7SVgXciVHR

## Design — situação atual (IMPORTANTE)
- O site está com o **redesign premium v1** (marfim, preto e dourado; Cormorant Garamond + Manrope; símbolo "relógio aberto com visto"). **O usuário não gostou.** Não refine esse visual: a próxima etapa é uma direção nova.
- Backups no GitHub: ramo `backup-design-original` (protótipo branco/vermelho) e ramo `backup-design-premium-v1`. Guia da marca premium em `docs/design/guia-marca-premium-v1.md` e no design system "Agendaí" (https://claude.ai/artifact/U9bL5BpKfFQCWgcp81TANa).
- O usuário está juntando referências para montar uma **skill de design própria do Agendaí**. Já analisadas (ver `docs/design/referencias/`): Awwwards, Dribbble, os sites que ele escolheu (ellusioncreative.com, orionix.framer.website, marino.co.uk), a skill Impeccable e a Taste Skill. Pinterest foi descartado (exige login).
- Gosto do usuário, pelos sites que escolheu: claro e arejado (fundo off-white ou cinza bem claro), títulos grandes e confiantes, tudo em pílula, cartões brancos com cantos grandes e sombra quase invisível, preto só como cor de ação, UM acento vivo e alegre. Pergunta em aberto: acento menta (Marino), vermelho (Orionix) ou laranja (Ellusion)?
- Regras que valem para a próxima direção:
  - Painel/agenda/lembretes = modo **Operar**: uma família sans bem ajustada, escala fixa, cor da marca na moldura (barra lateral ou fundo tingido) e um único "movimento assinatura"; controles e navegação padrão.
  - Página de venda = modo **Persuadir**: ousada e com conceito próprio. Página do cliente = Operar com a marca do negócio.
  - Tirar o que já fizemos de errado: barra colorida em um lado de cartões arredondados, rótulo em caixa alta acima de títulos, ▲▼↗ como ícones (usar SVG de uma biblioteca), mono como fantasia, cartões dentro de cartões.
  - Contraste ≥4,5:1 em texto, foco visível, "reduzir movimento" respeitado, números tabulares.
- Quando o usuário disser que terminou de mandar referências: montar a skill de design do Agendaí juntando `docs/design/referencias/`, propor 2–3 direções visuais com telas reais (painel, página do cliente, página de venda) e só aplicar a escolhida, salvando o visual atual em um ramo de backup.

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
