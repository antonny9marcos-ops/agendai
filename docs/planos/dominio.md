# Endereço próprio do Agendaí (preparado em 30/12/2026)

O usuário escolheu manter o nome Agendaí mesmo sabendo da marca registrada da HGE Tecnologia (ver "Domínio primeiro" no CLAUDE.md). **Endereço escolhido por ele: `agendai.wiki.br`** (30/12/2026, depois de ouvir os contras: a terminação é de páginas wiki e muita gente vai digitar .com.br; não insistir). Livre no mesmo dia, ainda não comprado. No registro.br, `.wiki.br` só aparece para CPF (não para CNPJ): se ele abrir empresa ou tiver sócio, o endereço continua no CPF dele. `.com.br` aceita os dois; `.etc.br` só CNPJ. Plano B: `queroagendai.com.br`. Preço oficial: R$ 40 por ano (registro.br).

## Andamento (30/12/2026)
- `agendai.wiki.br` comprado, vence em 30/12/2027. O titular no registro.br é Marliene Vieira, não o usuário: ele confirmou em 30/12/2026 que está certo assim.
- Passo 2 feito: modo avançado ligado, quatro A e o www (CNAME) salvos às 12:58. Faltava começar a responder.
- App pronto no ramo local `endereco-novo-v49` (versão 49; o ramo `endereco-novo` antigo não serve mais: `canonical`, `og:*` e links do `404.html`), não publicado. Publicar só depois do passo 4: o `404.html` novo só serve no endereço novo.
- Passo 3 feito em parte: `https://agendai.wiki.br/` está nas Redirect URLs do Supabase; a Site URL continua a antiga e muda no dia da troca.
- Falta o passo 4 (GitHub), só depois que o endereço responder.

## Ordem da troca
1. **Usuário:** compra em registro.br, com o CPF, no nome dele. Senhas e pagamento só ele digita.
2. **Usuário, com ajuda:** no registro.br, editar a zona DNS (os quatro A são obrigatórios; os AAAA são para IPv6):

| Nome | Tipo | Valor |
|---|---|---|
| (vazio) | A | 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153 |
| (vazio) | AAAA | 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153 |
| www | CNAME | antonny9marcos-ops.github.io |

3. **Usuário, com ajuda:** Supabase > Authentication > URL Configuration: acrescentar o endereço novo às Redirect URLs, sem tirar o antigo, e trocar a Site URL só no dia da mudança.
4. **Usuário, com ajuda:** GitHub > repositório > Settings > Pages > Custom domain, com o endereço novo; esperar o certificado e marcar Enforce HTTPS (até cerca de 1 hora).
5. **Claude:** `canonical` e `og:*` no `index.html`, versão nova, ramo de backup e publicação com o ok do usuário. Se o GitHub criar o arquivo `CNAME`, fazer `git pull` antes e nunca apagar.
6. **Testar:** links antigos (`?agendar=`, `?sinal=`, `?cartao=`, `?convite=`) levam ao novo com o final intacto; entrar; Esqueci a senha; link do cliente; aviso de versão nova.
7. **Avisar a equipe:** entrar de novo e instalar o app de novo pelo endereço novo. O que fica só no aparelho (lembrete da equipe enviado) recomeça.

Fazer fora do horário de atendimento: o site pode ficar instável enquanto o endereço muda.
