// Gera os 3 modelos de logo (svg) e a prancha de comparação (prancha.html). Rodar: node gera.mjs
import fs from 'fs'; const I = '#1c1917', R = '#ff8da1', W = '#ffffff', P = '#f6f5f3', RI = '#b3264a';
// símbolos em grade de 64; f = cor da forma, d = cor do destaque, v = cor do vazio (fundo)
const S = {
  a: (f, d) => `<path fill="${f}" fill-rule="evenodd" d="M27.500 16.500h2A15 15 0 0 1 40 21.200V20.500a4.500 4.500 0 0 1 9 0v23a4.500 4.500 0 0 1-9 0v-.700a15 15 0 0 1-10.500 4.700h-2A14.500 14.500 0 0 1 13 33v-2a14.500 14.500 0 0 1 14.500-14.500z"/><rect x="21.500" y="25" width="14" height="14" rx="4.500" fill="${d}"/>`,
  b: (f, d, c) => `<path fill="${f}" d="M12.500 25.500h39V41.500a10 10 0 0 1-10 10h-19a10 10 0 0 1-10-10z"/><path fill="${d}" d="M12.500 22.500a10 10 0 0 1 10-10h19a10 10 0 0 1 10 10v1.200h-39z"/><path d="M23 38.200l6.200 6.200L41.500 32" fill="none" stroke="${c}" stroke-width="5.600" stroke-linecap="round" stroke-linejoin="round"/>`,
  c: (f, d) => `<rect x="22" y="27.500" width="15.500" height="26" rx="6" fill="${f}"/><rect x="22.500" y="10.200" width="24.500" height="12.600" rx="4.400" transform="rotate(-18 34.700 16.500)" fill="${d}"/>` };
const M = {
  1: { n: 'A letra "a"', q: 'O "a" do nome abraça um dia da agenda. É a mais simples e a que mais parece marca.', fundo: R, s: S.a(I, W), claro: S.a(I, R), escuro: S.a(W, R), mono: S.a(I, I).replace(/<rect.*$/, '') },
  2: { n: 'A folhinha marcada', q: 'A folha de calendário que já aparece no app, com o horário confirmado. É a que se explica sozinha.', fundo: I, s: S.b(W, R, I), claro: S.b(W, R, I), escuro: S.b(W, R, I) },
  3: { n: 'O "í" do nome', q: 'O acento vira uma folhinha saltando. É a mais diferente e a mais divertida.', fundo: P, s: S.c(I, R), claro: S.c(I, R), escuro: S.c(W, R) } };
const svg = (m, x = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"${x}><rect width="64" height="64" rx="16" fill="${m.fundo}"/>${m.s}</svg>`;
for (const k in M) fs.writeFileSync(`modelo-${k}.svg`, svg(M[k]));
const nome = (k, esc) => k == 3 ? `<span class="nm">agenda<i class="ix">ı<b></b></i></span>` : `<span class="nm">agenda<em style="color:${esc ? R : RI}">í</em></span>`;
const marca = (k, esc = '') => `<div class="mk">${svg(M[k], k == 3 && !esc ? ' style="border-radius:26%;box-shadow:inset 0 0 0 1px #0001,0 0 0 1px #1c191714"' : k == 2 && esc ? ' style="border-radius:26%;box-shadow:0 0 0 1px #ffffff2e"' : '')}${nome(k, esc)}</div>`;
const viz = ['#c9d3dc', '#d9d2c5', '#cfd8cc'];
const cartao = k => `<section><div class="cab"><b class="num">${k}</b><div><h2>${M[k].n}</h2><p>${M[k].q}</p></div></div>
 <div class="gr"><div class="big">${svg(M[k])}</div><div class="col"><div class="cx cl">${marca(k)}</div><div class="cx es">${marca(k, 1)}</div></div></div>
 <div class="gr2"><div class="tela"><div class="ic"><i style="background:${viz[0]}"></i><small>Fotos</small></div><div class="ic"><i style="background:${viz[1]}"></i><small>Mapas</small></div><div class="ic">${svg(M[k])}<small>Agendaí</small></div><div class="ic"><i style="background:${viz[2]}"></i><small>Notas</small></div></div>
 <div class="tam">${[64, 40, 24, 16].map(t => `<span>${svg(M[k], ` width="${t}" height="${t}"`)}</span>`).join('')}</div></div></section>`;
fs.writeFileSync('prancha.html', `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Agendaí · 3 modelos de logo</title><style>
@font-face{font-family:B;src:url(rascunho/bricolage.woff2);font-weight:700 800}@font-face{font-family:H;src:url(rascunho/hanken.woff2);font-weight:400 800}
*{box-sizing:border-box;margin:0}body{width:1080px;background:#ebe8e4;color:${I};font:500 26px/1.35 H;padding:56px 48px;display:grid;gap:36px}h1{font:800 64px/1 B;letter-spacing:-.035em}
section{background:#fff;border-radius:44px;padding:40px;display:grid;gap:28px}.cab{display:flex;gap:24px;align-items:flex-start}.num{font:800 40px/72px B;width:72px;text-align:center;border-radius:22px;background:${I};color:#fff;flex:none}h2{font:800 42px/1.1 B;letter-spacing:-.03em;margin-bottom:6px}p{color:#57514b}
.gr{display:grid;grid-template-columns:330px 1fr;gap:28px}.big{background:${P};border-radius:32px;display:grid;place-items:center;height:330px}.big svg{width:230px;filter:drop-shadow(0 10px 18px #1c19171f)}.col{display:grid;gap:20px}.cx{border-radius:32px;display:grid;place-items:center}.cl{background:${P}}.es{background:${I};color:#fff}
.mk{display:flex;align-items:center;gap:20px}.mk svg{width:84px;flex:none}.nm{font:800 76px/1 B;letter-spacing:-.04em;padding-bottom:.08em}.nm em{font-style:normal}.ix{font-style:normal;position:relative;display:inline-block}.ix b{position:absolute;left:.03em;top:.035em;width:.3em;height:.155em;border-radius:.05em;background:${R};transform:rotate(-18deg)}
.gr2{display:grid;grid-template-columns:1fr 330px;gap:28px}.tela{background:linear-gradient(135deg,#8fa3b5,#c7b7b0);border-radius:32px;padding:26px 30px;display:flex;justify-content:space-between}.ic{text-align:center;color:#fff;font-size:20px;font-weight:600}.ic i,.ic svg{display:block;width:104px;height:104px;border-radius:26px;margin-bottom:6px}.tam{background:${P};border-radius:32px;display:flex;align-items:center;justify-content:space-evenly}.tam svg{display:block;border-radius:26%;box-shadow:0 0 0 1px #1c191722}
</style><h1>3 modelos de logo</h1>${[1, 2, 3].map(cartao).join('')}</html>`);
