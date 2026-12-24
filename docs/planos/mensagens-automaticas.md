# Mensagens automáticas pelo WhatsApp (pesquisa de 24/12/2026)

Pedido do usuário: testar a partir de 27/12/2026, gastando o mínimo até o app dar retorno.

## Preços (conferir de novo antes de lançar: a Meta tem tabela nova em 01/01/2027)
- API oficial, Brasil, por mensagem entregue: utilidade (lembrete, confirmação) R$ 0,035; marketing (retorno, promoção) R$ 0,3217. Valores de fontes de terceiros que citam a tabela da Meta; falta conferir no arquivo oficial em reais. Impostos: não confirmado.
- Desde 01/10/2026: lembrete enviado dentro da janela de 24h também é cobrado; resposta livre dentro da janela é grátis até 1.000 por mês por número.
- Z-API (não oficial, por QR Code): cerca de R$ 99,99 por mês por número, e o número pode ser banido. Evolution API: programa grátis, mas exige servidor e tem o mesmo risco de banimento.
- Conta: R$ 99,99 pagam cerca de 2.850 lembretes na API oficial. Um negócio com 200 atendimentos por mês gasta uns R$ 7 com um lembrete por atendimento.

## Decisão recomendada
API oficial direto com a Meta (sem intermediário com mensalidade), com UM número do Agendaí que avisa em nome de cada negócio ("Studio Bella: seu horário é amanhã às 14h").
- Só o lembrete da véspera é automático no começo. Confirmação e retorno continuam grátis pelo toque no WhatsApp.
- Nada de marketing automático por enquanto (custa 9 vezes mais).
- Trava de gasto: limite por negócio e geral por mês, e botão de desligar.
- Número próprio de cada negócio fica para depois: exige ser Tech Provider (verificação da empresa e análise do app pela Meta).
- Limite inicial da Meta: 250 pessoas diferentes por 24h, somando todos os negócios.

## Etapas
1. Teste: número de teste da Meta, enviando só para o celular do usuário.
2. Construção: `pg_cron` + `pg_net` + função no Supabase; token da Meta guardado em segredo (nunca no código); tabela de envios (sem repetir, com status e custo); aceite do cliente; SAIR para parar; confirmar ou cancelar respondendo.
3. Piloto com 1 ou 2 negócios.
4. Liberar nos planos pagos.

## O que depende do usuário
- Conta no Facebook e cadastro em developers.facebook.com (senha e códigos só com ele).
- Para o número definitivo: um chip que não seja o WhatsApp pessoal, e cartão cadastrado na Meta por ele.
- CNPJ: ainda não tem (24/12/2026), procura um sócio. Não confirmado se a Meta verifica pessoa sem empresa.

**Situação em 24/12/2026:** etapa 2 construída e desligada. Passo a passo em `ativar-lembretes.md`.
