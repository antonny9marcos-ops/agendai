// Service worker simples: guarda os arquivos do app para abrir mais rápido.
// Sempre tenta a versão nova da internet primeiro; os dados vêm do Supabase.
// O nome do CACHE precisa ser igual ao VERSAO do app.js. O 'no-cache' pergunta ao site se o arquivo mudou:
// sem ele o celular reaproveitava o arquivo antigo por até 10 minutos depois de publicar.
const CACHE = 'agendai-v57';
const ARQUIVOS = ['./', './index.html', './app.js', './vendor/supabase.js', './config.js', './manifest.json', './icon-192.png', './icon-512.png', './logo.svg', './tema.css', './termos.html', './privacidade.html'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const novo = ['no-store', 'reload'].includes(e.request.cache) ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' });
  e.respondWith(novo.then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
