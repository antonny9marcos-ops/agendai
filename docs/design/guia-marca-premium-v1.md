Agenda, clientes e faturamento com a calma de um atendimento premium.

O Agendaí atende salões, barbearias, clínicas, pet shops, personal trainers, professores e oficinas. O premium aqui vem da contenção, não do luxo: fundo marfim, tinta quase preta, um único dourado usado com parcimônia e muito espaço. Nada de imagens de beleza na interface: ela precisa servir igualmente a uma barbearia e a uma oficina.

## Voz e textos

- Escreva em português do Brasil, falando com "você". Frases curtas, verbos diretos: "Enviar próximo", "Chame de volta", "Confirmou".
- Use a palavra do ramo: cliente, paciente, aluno ou tutor. Nunca "usuário" para quem é atendido.
- Números sempre com contexto: "R$ 3.370,00" e logo abaixo "▲ 48% vs 1–20 nov". Datas como "sex, 21/12" ou "amanhã (21/12)".
- Sem emoji, sem exclamação em série, sem caixa alta em frases. Caixa alta só no estilo `label`.
- Mensagens de WhatsApp soam como o dono escrevendo: "Olá, Ana! Passando para lembrar do seu horário…".

## Cor

- Fundo da tela em `surface`; cartões em `surface-raised` com `shadow-card` e borda `line`; painéis de números em `surface-sunk`.
- Texto em `ink`; secundário em `ink-muted`. Os dois passam de 4,5:1 nos três fundos, nos dois temas.
- `action` com `on-action` é o único botão cheio da tela: no máximo um por área (Novo agendamento, Salvar, Enviar próximo). Os demais botões são contornados com `line-strong`.
- `gold` é para formas, nunca para texto no tema claro: traços do símbolo, a barra do item ativo do menu, o maior valor de um gráfico, uma régua fina de destaque. No máximo um elemento dourado por bloco.
- Para texto e links dourados, use `gold-ink`.
- `success`, `danger` e `info` só para estado e dados, sempre com palavra, seta ou ícone ao lado (nunca só a cor). Faltas e "a receber" em `danger`; concluído e confirmado em `success`; marcado e a série padrão dos gráficos em `info`.
- Tema escuro: mesmos nomes. No escuro o botão principal fica dourado (`action`) com texto escuro (`on-action`).

## Tipografia

- Títulos de tela em `title`, com a família `display` (Cormorant Garamond). A serifa só aparece a partir de 24px.
- Página de agendamento: nome do negócio em `display-l`. Página de venda: chamada principal em `display-xl`.
- Todo o resto em Manrope: `heading` para títulos de cartão, `body` para texto, `body-strong` para nomes e botões, `small` para detalhes.
- KPIs: rótulo em `label` (caixa alta, `ink-muted`) e valor em `number`, com `font-variant-numeric: tabular-nums`. Números nunca em serifa.
- Carregue as duas famílias pelo Google Fonts: Cormorant Garamond 600 e Manrope 400, 500, 600 e 700.

## Espaço, cantos e sombra

- Grade de 4px: `space-1` a `space-12`. Cartões com `space-6` de padding no computador e `space-4` no celular; `space-3` entre cartões de KPI.
- Cantos: `radius-lg` em cartões, modais e no símbolo; `radius-md` em botões e campos; `radius-pill` em selos; `radius-sm` no topo das barras de gráfico.
- Sombra só `shadow-card` (baixa e difusa) e `shadow-pop` em modais. Elegância vem do espaço em branco, não do relevo.

## Gráficos

- Uma série: barras em `info`, topo com `radius-sm`, valor no hover e escrito só no maior e no destacado.
- O destaque (melhor dia, melhor mês) vai em `gold`. Um período ainda em andamento fica em `info` mais claro, com nota explicando.
- Eixos e grades em `line`; rótulos em `small` com `ink-muted`.

## Estados e foco

- Anel de foco: 2px sólido em `gold-ink`, afastado 2px do elemento (passa de 3:1 em todos os fundos).
- Hover em linhas clicáveis: fundo `surface-sunk`.
- Selos de status em `radius-pill`, texto `small` na cor do estado sobre a mesma cor a 14% de opacidade.

## Logo

- O símbolo é um relógio aberto com um visto que sai pela abertura: horário marcado e confirmado. Use `assets/Logos/agendai-simbolo.svg` (dourado sobre `brand-noir`) como ícone do app e favicon.
- Sobre fundos claros sem o bloco escuro, use `assets/Logos/agendai-simbolo-linha.svg` (traço em `gold-ink`).
- Assinatura: símbolo + a palavra "agendaí" em minúsculas, Cormorant Garamond 600, com o "í" em `gold-ink` (claro) ou `gold` (escuro). Espaço entre símbolo e palavra = `space-3`; altura do símbolo = 1,1× a altura da palavra.
- Nunca recolorir, girar, contornar ou pôr o símbolo sobre foto.

## Ícones

- Traço fino de 1,75px, pontas arredondadas, em `ink` ou `ink-muted` (Lucide é a referência de estilo). Sem ícones coloridos e sem emoji.
