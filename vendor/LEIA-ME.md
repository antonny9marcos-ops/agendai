# Biblioteca do Supabase guardada no site

`supabase.js` é a `@supabase/supabase-js` 2.121.0 (licença MIT) em um arquivo só. Fica aqui, e não no jsDelivr, porque em 27/12/2026 o jsDelivr passou a bloquear pedidos (erro 403) e, sem a biblioteca, o app inteiro não abria.

Não editar à mão. Para atualizar, em uma pasta temporária fora do projeto:

```
npm init -y
npm i --ignore-scripts @supabase/supabase-js@VERSAO esbuild@0.28.2
echo "export { createClient } from '@supabase/supabase-js';" > entrada.mjs
npx esbuild entrada.mjs --bundle --format=esm --platform=browser --target=es2020 --minify --legal-comments=eof --outfile=supabase.js
```

Depois: copiar para cá, trocar a versão neste arquivo e no comentário do topo, aumentar `agendai-vN` no `sw.js` e testar entrar, convite e página do cliente.
