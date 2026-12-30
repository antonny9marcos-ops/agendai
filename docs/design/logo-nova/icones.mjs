import { createRequire } from 'module'; import os from 'os'; import fs from 'fs';
const { chromium } = createRequire(os.homedir() + '/.claude/skills/motion-showreel/scripts/')('playwright'); const D = process.argv[2] + '/';
const svg = fs.readFileSync(D + 'logo.svg', 'utf8'), cheio = svg.replace(' rx="16"', ''), b = await chromium.launch();
for (const n of [192, 512]) { const p = await b.newPage({ viewport: { width: n, height: n } }); await p.setContent(`<style>body{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${cheio}`); await p.screenshot({ path: `${D}icon-${n}.png` }); await p.close(); }
const im = fs.readFileSync(D + 'compartilhar.png').toString('base64'), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(`<style>body{margin:0;background:url(data:image/png;base64,${im})}i{position:absolute;left:76px;top:60px;width:56px;height:56px}svg{position:absolute;left:80px;top:64px;width:48px;height:48px}</style><i></i>${svg}`);
await p.evaluate(async s => { const i = new Image(); i.src = s; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(i, -70, -50); const d = x.getImageData(0, 0, 1, 1).data; document.querySelector('i').style.background = `rgb(${d[0]},${d[1]},${d[2]})`; }, 'data:image/png;base64,' + im);
await p.screenshot({ path: D + 'compartilhar.png' }); await b.close();
