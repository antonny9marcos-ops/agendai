# Agendaí — app conectado ao Supabase

Arquivos:
- `index.html` — telas e visual
- `app.js` — lógica do app (login, agenda, clientes, financeiro, link público)
- `config.js` — endereço e chave pública do seu Supabase (já preenchidos)

## No ar pelo GitHub Pages
1. No repositório: **Settings → Pages**.
2. Em *Build and deployment*: Source **Deploy from a branch**, Branch **main**, pasta **/ (root)**, **Save**.
3. Em 1–2 minutos o site fica em `https://antonny9marcos-ops.github.io/agendai/`.

Para atualizar o site, basta enviar mudanças para a branch `main`.

## Instalar no celular
Abra o site no celular e use **Adicionar à tela inicial** (Android: menu do Chrome; iPhone: botão Compartilhar do Safari).

## Ajustar o Supabase depois de publicar
Em **Authentication → URL Configuration**:
- **Site URL**: o endereço do seu site (`https://antonny9marcos-ops.github.io/agendai/`)
- **Redirect URLs**: adicione o mesmo endereço

Assim os e-mails de confirmação e de "esqueci a senha" levam para o seu site.

## Como usar
- Abra o site, clique em **Criar conta**, depois crie o negócio.
- O link de agendamento dos clientes é `SEU-SITE/?agendar=nome-do-negocio`
  (aparece no Painel e em Ajustes, com botão de copiar).

## Testar no computador antes de publicar
O app precisa ser aberto por um servidor (não funciona com duplo clique no arquivo).
Na pasta, rode `python -m http.server 8000` e abra http://localhost:8000.
Adicione `http://localhost:8000` nas Redirect URLs do Supabase se for testar cadastro.

## Login da equipe
- No banco: rode `supabase_schema.sql` e depois `migracao_login_equipe.sql` (projetos novos). No Projeto_Agenda isso já foi aplicado.
- O administrador abre **Equipe > Acesso ao app**, informa o e-mail do profissional e envia o link do convite (WhatsApp ou copiar).
- A pessoa cria a conta com esse e-mail, confirma pelo e-mail recebido e entra direto na equipe.
- **Administrador**: quem criou o negócio; é um só e vê tudo. **Funcionário**: vê só a própria agenda, marca horários para si, registra o que foi concluído ou faltou e cuida das comandas dos próprios atendimentos (sem comissão nem financeiro).


## Versões de design (backups)
- `backup-design-original`: o visual do protótipo (branco e vermelho), antes do redesign.
- `backup-design-premium-v1`: o redesign premium (marfim, preto e dourado) de 20/12/2026.
- O guia da marca (cores, fontes, símbolo) fica no design system "Agendaí" no Claude.

Para voltar a um visual, peça ao Claude para restaurar o `index.html` (e `logo.svg`, ícones e `manifest.json`) do ramo desejado. A lógica do app fica toda no `app.js` e não depende do visual.
