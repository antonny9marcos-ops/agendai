# Referência 4: skill Impeccable (github.com/pbakaus/impeccable, v4.13.16, Apache 2.0)

Entregue ao usuário como impeccable.skill em 20/12/2026. Aqui ficam as lições que entram na skill do Agendaí.

## Modos (por superfície, não por produto)
- Persuadir: página de venda do Agendaí. Compromisso total, ousado, com ponto de vista.
- Operar: painel, agenda, lembretes, clientes. Precisão e contenção; o padrão que o usuário já conhece é virtude.
- A página de agendamento do cliente é Operar (ele quer marcar rápido), com a marca do negócio por cima.

## Regras de Operar que mudam o Agendaí
- Uma família sans bem ajustada costuma bastar no app (títulos, botões, rótulos, dados). Fonte de exibição/serifa só na vitrine.
- Escala fixa em rem, razão 1,125–1,2; nada de título fluido no app.
- O "mundo" da marca entra no app só por: tipo, paleta, densidade e UM movimento assinatura. Nunca muda navegação nem controles.
- "Tela cinza com um acento" é o padrão da categoria sem o polimento dela: dar à moldura uma paleta comprometida (barra lateral ou cabeçalho tingido, fundo levemente colorido).
- Acento só para ação principal, seleção atual e estados. Estados padronizados: hover, foco, ativo, desabilitado, selecionado, carregando, erro, aviso, sucesso, info.
- Movimento 150–250 ms, só para comunicar estado. Sem coreografia de carregamento.
- Skeleton em vez de spinner; estado vazio que ensina; modal só quando precisa interromper.

## Piso de qualidade (craft floor) — checar sempre
- Contraste: corpo ≥4,5:1, texto grande ≥3:1; em fundo colorido, texto secundário tingido da própria cor, nunca cinza.
- Espaço: grupos apertados, separação generosa, mais espaço acima do título que abaixo.
- Tipo: linha de 65–75 caracteres, tracking mínimo -0,04em, números tabulares.
- Estados completos e foco de teclado visível; seleção de texto, cursor e foco temados.

## Recusar por padrão (o que JÁ fizemos e vamos tirar)
- Barra colorida em um lado de caixa arredondada (cartões da agenda, prévia da home, passos da home, depoimento). Usar borda inteira, tinta ou ícone/rótulo.
- Rótulo "sobrancelha" acima de título (ex.: "DEZEMBRO ATÉ HOJE" acima dos KPIs): banido.
- Template de métrica herói (número grande + rótulo pequeno + acento) como estrutura: só quando a métrica é a mensagem.
- Glifos unicode como ícone (▲ ▼ ↗ ⟶): trocar por SVG de uma biblioteca, traço único.
- Mono como fantasia "técnica"; texto em degradê; vidro decorativo; sombra dura deslocada.
- Cartões dentro de cartões; grade de cartões ícone+título+texto iguais como estrutura de página.
- Claro ou escuro escolhido pela categoria, e não pela cena de uso real (salão iluminado, celular na mão, dia).

## Alerta do próprio README
O "padrão de bom gosto" que todo agente produz sem guia: fundo creme, serifa fina com itálico, botões em pílula. Foi exatamente o redesign premium — e também é a cara do Orionix. Pílula e creme não são proibidos, mas precisam ser escolha, não reflexo.

## Ferramentas
- Rubrica de crítica: carga cognitiva, 10 heurísticas de Nielsen com nota, 5 personas de teste (usuário apressado, iniciante confuso, quem depende de acessibilidade, testador de limites, usuário distraído no celular).
- Detector determinístico de "slop" (63 regras) via motor nativo; no claude.ai a skill funciona em modo degradado lendo as referências.
