import { createClient } from './vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const VERSAO = 'agendai-v57';   // sempre igual ao CACHE do sw.js: é assim que o app descobre que saiu versão nova

/* ================= utilidades ================= */
const $ = s => document.querySelector(s);
const nVer = v => +String(v).split('-v')[1] || 0;
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uuid = () => crypto.randomUUID();
const tm = h => { const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); };
const hm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const dBR = s => s ? s.split('-').reverse().slice(0, 2).join('/') : '';
const digits = s => String(s || '').replace(/\D/g, '');
const DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ST = { marcado: 'Marcado', concluido: 'Concluído', falta: 'Faltou', cancelado: 'Cancelado' };

// Datas no fuso do negócio
const TZ = () => S?.biz?.fuso || 'America/Sao_Paulo';
const fmts = {};
const fmt = tz => fmts[tz] ||= new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function local(isoStr) {
  const p = Object.fromEntries(fmt(TZ()).formatToParts(new Date(isoStr)).map(x => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
function toISO(data, hora) {
  const [y, m, d] = data.split('-').map(Number), [h, mi] = hora.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const l = local(new Date(guess).toISOString());
  const [ly, lm, ld] = l.data.split('-').map(Number), [lh, lmi] = l.hora.split(':').map(Number);
  const off = Date.UTC(ly, lm - 1, ld, lh, lmi) - guess;
  return new Date(guess - off).toISOString();
}

/* ================= dados fixos ================= */
const SEG = {
  beleza: { nome: 'Beleza e estética', ex: 'Salões, manicure, sobrancelhas', cli: 'Cliente', ficha: 'Ficha de anamnese', srv: [['Corte feminino', 60, 90], ['Escova', 45, 60], ['Manicure', 45, 40], ['Pedicure', 50, 45], ['Design de sobrancelha', 30, 45]] },
  barbearia: { nome: 'Barbearia', ex: 'Cortes, barba, pigmentação', cli: 'Cliente', ficha: 'Preferências do cliente', srv: [['Corte', 30, 45], ['Barba', 30, 35], ['Corte + barba', 60, 70], ['Pigmentação', 30, 40]] },
  saude: { nome: 'Saúde e terapias', ex: 'Clínicas, fisio, psicologia, massagem', cli: 'Paciente', ficha: 'Prontuário e anamnese', srv: [['Consulta', 50, 200], ['Sessão de fisioterapia', 50, 120], ['Massoterapia', 60, 130], ['Retorno', 30, 0]] },
  pet: { nome: 'Pet shop e veterinária', ex: 'Banho e tosa, consultas, vacinas', cli: 'Tutor', ficha: 'Ficha do pet', srv: [['Banho porte pequeno', 60, 50], ['Banho e tosa', 90, 90], ['Consulta veterinária', 30, 150], ['Vacina', 30, 80]] },
  fitness: { nome: 'Fitness e personal', ex: 'Personal, pilates, avaliações', cli: 'Aluno', ficha: 'Avaliação física', srv: [['Treino personal', 60, 100], ['Avaliação física', 45, 80], ['Aula de pilates', 50, 70]] },
  aulas: { nome: 'Aulas e cursos', ex: 'Professores, idiomas, música', cli: 'Aluno', ficha: 'Anotações do aluno', srv: [['Aula particular', 60, 80], ['Aula em dupla', 60, 120], ['Aula experimental', 30, 0]] },
  auto: { nome: 'Automotivo', ex: 'Lava-rápido, estética automotiva', cli: 'Cliente', ficha: 'Dados do veículo', srv: [['Lavagem simples', 40, 40], ['Lavagem completa', 90, 90], ['Polimento', 180, 250], ['Higienização interna', 120, 180]] },
  outros: { nome: 'Outros serviços', ex: 'Consultoria, assistência técnica, fotografia', cli: 'Cliente', ficha: 'Anotações', srv: [['Atendimento', 60, 100], ['Visita técnica', 90, 150], ['Reunião inicial', 30, 0]] }
};
const FEATS = [
  ['Link de agendamento online', 'O cliente escolhe serviço, profissional e horário livre, sem instalar app.'],
  ['Agenda por profissional', 'Visão do dia e da semana, reagendamento, bloqueio de conflitos de horário.'],
  ['Lembretes pelo WhatsApp', 'Mensagem pronta de lembrete e de aniversário com um toque.'],
  ['Controle de faltas e multas', 'Registre quem faltou, aplique multa e acompanhe o que está pendente.'],
  ['Clientes e fichas', 'Histórico, total gasto, melhores clientes e ficha adaptada ao seu ramo.'],
  ['Financeiro completo', 'Receitas, despesas fixas e variáveis, lucro do mês e meta de faturamento.'],
  ['Equipe e comissões', 'Cadastre profissionais e veja a comissão de cada um calculada no mês.'],
  ['Celular, tablet e computador', 'O mesmo app em qualquer tela, pronto para instalar na tela inicial.']
];
let PLANOS = [   // só os planos pagos: não existe plano grátis, só os 14 dias de teste
  { id: 'profissional', nome: 'Básico', preco: 19.99, pros: 3 },
  { id: 'equipe', nome: 'Equipe', preco: 39.99, pros: 10 }
];

/* ================= estado ================= */
const configured = /^https:\/\/.+/.test(SUPABASE_URL);
const db = configured ? createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: comSessao } }) : null;
let user = null;      // usuário logado
let sessao = null;    // a última sessão recebida, para religar se o navegador apagar a guardada
/* O navegador pode apagar a sessão guardada com o app aberto (visto num iPhone em 31/12/2026). Sem isto, os pedidos
   saíam sem login: gravar dava "Você não tem permissão para isso" e ler voltava vazio, como se a pessoa não tivesse negócio.
   Aqui o app religa a sessão sozinho; se ela acabou mesmo, volta para a tela Entrar. */
const SEM_SESSAO = 'Sua entrada neste aparelho terminou. Entre de novo com seu e-mail e senha.';
async function comSessao(url, op = {}) {
  const u = String(url);
  if (u.includes('/auth/v1/token')) return validadeDaqui(await fetch(url, op));
  if (!user || !/\/(rest|storage)\/v1\/|\/functions\/v1\/assinatura/.test(u)) return fetch(url, op);
  const h = new Headers(op.headers), a = h.get('authorization');
  const envia = t => { h.set('authorization', 'Bearer ' + t); return fetch(url, { ...op, headers: h }); };
  const religa = renova => comSessao.vai ||= religaSessao(renova).finally(() => { comSessao.vai = null; });
  const acabou = () => new Response(JSON.stringify({ code: 'sem_sessao', message: SEM_SESSAO }), { status: 401, headers: { 'content-type': 'application/json' } });
  if (!a || a === 'Bearer ' + SUPABASE_KEY) {
    const t = await religa();
    return t ? envia(t) : acabou();
  }
  const r = await fetch(url, op);
  if (r.status !== 401) return r;
  // o servidor diz que o login venceu, mas o aparelho achava que não (relógio mudado): renova e tenta mais uma vez
  const t = sessao && a !== 'Bearer ' + sessao.access_token ? sessao.access_token : sessao && await religa(true);
  return t ? envia(t) : acabou();
}
/* O servidor manda a hora em que o login vence. Num celular com o relógio adiantado, ele parecia sempre vencido e era
   renovado a cada pedido. Sem essa hora, a biblioteca conta a validade a partir do relógio do próprio aparelho. */
async function validadeDaqui(r) {
  if (!r.ok) return r;
  const d = await r.json(); delete d.expires_at;
  return new Response(JSON.stringify(d), { status: r.status, headers: { 'content-type': 'application/json' } });
}
// devolve a chave da sessão religada, ou vazio se ela acabou; sem internet dá erro de conexão e não tira ninguém da conta
async function religaSessao(renova) {
  if (sessao) {
    const { access_token, refresh_token } = sessao;
    const { data, error } = renova ? await db.auth.refreshSession({ refresh_token }) : await db.auth.setSession({ access_token, refresh_token });
    if (data?.session) return data.session.access_token;
    if (error && ![400, 401, 403, 404].includes(error.status)) throw new TypeError('Failed to fetch');
  }
  sessao = null; ui.sessaoFim = true;
  await db.auth.signOut({ scope: 'local' });   // avisa o app, que mostra a tela Entrar
  return '';
}
let S = null;         // dados do negócio carregados
let semNegocio = false;
let carregando = true;
const ui = { lembAba: 'horarios', msg: null, lembDia: null, dia: today(), modo: 'dia', mes: today().slice(0, 7), busca: '', authModo: 'entrar', eqAba: 'ganhos', eqModo: 'mes', eqDia: today(), eqMes: today().slice(0, 7) };
// convite da equipe: link novo leva o token secreto (?convite=<token>); link antigo levava o e-mail
const conviteParam = new URLSearchParams(location.search).get('convite') || '';
const conviteToken = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conviteParam) ? conviteParam : '';
let conviteEmail = conviteToken ? '' : conviteParam;
// novo acesso: link de uso único que o administrador gera para um funcionário criar senha nova (?acesso=<token>)
const acessoParam = new URLSearchParams(location.search).get('acesso') || '';
const acessoToken = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(acessoParam) ? acessoParam : '';
// link de e-mail do Supabase vencido ou já usado: ele volta com #error=...&error_code=otp_expired
const voltouPagto = new URLSearchParams(location.search).has('assinou');
const linkErro = (() => { const h = new URLSearchParams(location.hash.slice(1)); return h.get('error_code') || h.get('error') || ''; })();
const LS_NEG = 'agendai_negocio';
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
const lsDel = k => { try { localStorage.removeItem(k); } catch (e) { } };
// quem abriu o link de "Esqueci a senha" e ainda não salvou a senha nova (guarda o id da conta)
const LS_SENHA = 'agendai_senha_pendente';

const seg = () => SEG[S?.biz.tipo] || SEG.outros;
// administrador = quem criou o negócio (papel 'dono' no banco); a equipe entra só como funcionário
const dono = () => S.papel === 'dono';
const gestor = dono;
const PAPEL = { dono: 'Administrador', profissional: 'Funcionário' };
const linkConvite = c => `${location.origin}${location.pathname}?convite=${c.token}#cadastro`;
const linkAcesso = t => `${location.origin}${location.pathname}?acesso=${t}`;
const plano = () => PLANOS.find(p => p.id === S.biz.plano) || PLANOS[0];
const byId = (arr, id) => S[arr].find(x => x.id === id);
// Comanda: o atendimento guarda extras (itens), desconto, gorjeta e os pagamentos feitos.
// Comanda aberta = concluído e ainda não pago. Fecha quando os pagamentos cobrem o total.
const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Cartão de débito', credito: 'Cartão de crédito', outro: 'Outro' };
const r2 = v => Math.round((+v || 0) * 100) / 100;
const base = a => +(a.valor ?? byId('servicos', a.srv)?.preco ?? 0);
const somaIt = (a, f = () => true) => (a.itens || []).filter(f).reduce((t, i) => t + (+i.valor || 0) * (+i.qtd || 1), 0);
const bruto = a => base(a) + somaIt(a);
// Vários procedimentos no mesmo horário: o a.srv é o primeiro; os outros são itens do tipo servico com dur (minutos).
// Item sem dur foi acrescentado na comanda: tem valor, mas não ocupa a agenda.
const extrasDe = a => (a.itens || []).filter(i => i.dur);
const nomesSrv = a => [byId('servicos', a.srv)?.nome, ...(a.extras || extrasDe(a).map(i => i.nome))].filter(Boolean).join(' + ');
const durExtras = a => extrasDe(a).reduce((t, i) => t + (+i.dur || 0), 0);
const temSrv = (a, id) => a.srv === id || (a.itens || []).some(i => i.tipo === 'servico' && i.ref === id);
// parte da comanda que é de um serviço, com o desconto dividido; o primeiro fica também com os produtos e avulsos
const valSrv = (a, id) => { const b = bruto(a), k = b ? val(a) / b : 0; return a.srv === id ? val(a) - k * somaIt(a, i => i.tipo === 'servico' && i.ref && i.ref !== id) : k * somaIt(a, i => i.tipo === 'servico' && i.ref === id); };
const val = a => Math.max(0, r2(bruto(a) - (+a.desc || 0)));            // total da comanda, sem gorjeta
const valCom = a => { const b = bruto(a); return b ? (base(a) + somaIt(a, i => i.tipo === 'servico')) * val(a) / b : 0; }; // comissão só sobre serviços, desconto proporcional
// Sinal: parte paga para marcar o horário. Fica fora de pags para "Desfazer" e "Reabrir comanda" não apagarem.
const sinRec = a => +a.sinal > 0 && a.sinEm && !a.sinDev ? +a.sinal : 0;              // recebido e não devolvido
const sinPend = a => a.status === 'marcado' && +a.sinal > 0 && !a.sinEm;              // horário guardado, esperando pagar
const cobraSin = a => sinPend(a) && a.origem === 'link';                              // só quem marcou pelo link recebe mensagem pedindo o sinal
const sinVenceu = a => a.status === 'cancelado' && +a.sinal > 0 && !a.sinEm && !a.sinAv && a.sinAte && new Date(a.sinAte) <= new Date();
const sinFicou = a => a.status === 'falta' || a.status === 'cancelado' ? sinRec(a) : 0; // o cliente não veio e o sinal ficou com o negócio
const pagsV = a => (a.pags || []).reduce((t, x) => t + (+x.valor || 0), 0);
const pagoV = a => pagsV(a) + sinRec(a);
const saldo = a => Math.max(0, r2(val(a) + (+a.gorj || 0) - pagoV(a)));
const aberta = a => a.status === 'concluido' && !a.pago;
const wa = (tel, msg) => { let d = digits(tel); if (d.length <= 11) d = '55' + d; return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`; };
const linkSinal = id => `${location.origin}${location.pathname}?sinal=${id}`;
const linkPublico = () => `${location.origin}${location.pathname}?agendar=${encodeURIComponent(S.biz.slug)}`;
// Aviso no rodapé: o de sucesso some sozinho; o de erro e o de "Desfazer" ficam até a pessoa fechar
function toast(t, op = {}) {
  const e = $('#toast'), fixo = op.erro || op.desfazer; clearTimeout(toast.t); toast.desfazer = op.desfazer || null;
  e.innerHTML = `<span>${esc(t)}</span>${op.desfazer ? '<button type="button" class="tbtn" data-act="desfazer">Desfazer</button>' : ''}${fixo ? '<button type="button" class="tbtn x" data-act="fechatoast" aria-label="Fechar aviso">✕</button>' : ''}`;
  e.className = 'on' + (op.erro ? ' erro' : '');
  if (!fixo) toast.t = setTimeout(fechaToast, 4000);
}
function fechaToast() { const e = $('#toast'); e.className = ''; toast.desfazer = null; setTimeout(() => { if (!e.className) e.innerHTML = ''; }, 250); }
// Erro: aparece dentro do formulário, junto do campo quando dá; fora de formulário vira aviso que fica até ser fechado
function falha(t, campo) {
  const f = falha.form && document.contains(falha.form) ? falha.form : null;
  if (!f) { toast(t, { erro: true }); return; }
  let p = f.querySelector('.ferr');
  if (!p) { p = document.createElement('p'); p.className = 'ferr'; p.id = 'ferr-' + (f.dataset.form || 'f'); p.setAttribute('role', 'alert'); const acts = [...f.querySelectorAll('.acts')].pop(); acts ? acts.before(p) : f.append(p); }
  p.textContent = t;
  limpaFalha(f, true);
  const c = campo && f.querySelector(campo);
  if (c) { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', p.id); c.focus(); }
}
function limpaFalha(f, ficaTexto) { f.querySelectorAll('[aria-invalid]').forEach(x => { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); }); if (!ficaTexto) f.querySelector('.ferr')?.remove(); }

/* ================= marca do negócio: logo, ícone e manifesto ================= */
// transforma a imagem enviada num ícone quadrado de 512px (o mesmo arquivo serve para o app e para o celular)
async function prepararLogo(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Escolha uma imagem (PNG, JPG ou WebP)');
  if (file.size > 10e6) throw new Error('Imagem muito grande: use uma de até 10 MB');
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch (e) { throw new Error('Não consegui abrir essa imagem. Tente PNG ou JPG.'); } finally { URL.revokeObjectURL(url); }
  // 1. desenha num tamanho de trabalho e descobre o fundo (cantos transparentes ou de uma cor só)
  const k0 = Math.min(1, 1024 / Math.max(img.naturalWidth || 512, img.naturalHeight || 512));
  const W = Math.max(1, Math.round((img.naturalWidth || 512) * k0)), H = Math.max(1, Math.round((img.naturalHeight || 512) * k0));
  const src = document.createElement('canvas'); src.width = W; src.height = H;
  const sx = src.getContext('2d', { willReadFrequently: true }); sx.drawImage(img, 0, 0, W, H);
  const px = sx.getImageData(0, 0, W, H).data, at = (x, y) => (y * W + x) * 4;
  const cantos = [at(0, 0), at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1)];
  const transparente = cantos.every(i => px[i + 3] < 40);
  const cor = cantos.reduce((a, i) => [a[0] + px[i] / 4, a[1] + px[i + 1] / 4, a[2] + px[i + 2] / 4], [0, 0, 0]);
  const dist = (i, c) => Math.abs(px[i] - c[0]) + Math.abs(px[i + 1] - c[1]) + Math.abs(px[i + 2] - c[2]);
  const fundoUniforme = !transparente && cantos.every(i => dist(i, cor) < 40);
  const ehFundo = i => px[i + 3] < 40 || (fundoUniforme && dist(i, cor) < 40);
  // 2. recorta a sobra em volta do desenho, para centralizar pelo desenho e não pela imagem
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!ehFundo(at(x, y))) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  let cheio = 0, lum = 0, nl = 0;
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const i = at(x, y); if (!ehFundo(i)) { cheio++; lum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255; nl++; } }
  const cobertura = cheio / (Math.ceil(bw / 2) * Math.ceil(bh / 2));
  // 3. monta o ícone quadrado
  const M = 512, cv = document.createElement('canvas'); cv.width = cv.height = M; const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high';
  const quaseQuadrado = Math.max(bw, bh) / Math.min(bw, bh) < 1.25;
  if (cobertura > 0.88 && quaseQuadrado) {
    // o desenho já é um bloco cheio (ex.: quadrado rosa com a logo dentro): ocupa o ícone todo
    const meio = at(x0 + Math.round(bw / 2), Math.min(y1, y0 + Math.max(2, Math.round(bh * 0.06))));
    cx.fillStyle = `rgb(${px[meio]},${px[meio + 1]},${px[meio + 2]})`; cx.fillRect(0, 0, M, M);
    const lado = Math.min(bw, bh) * 0.94, ox = x0 + (bw - lado) / 2, oy = y0 + (bh - lado) / 2;   // corta um pouquinho das bordas arredondadas
    cx.drawImage(src, ox, oy, lado, lado, 0, 0, M, M);
  } else {
    const fundo = fundoUniforme ? `rgb(${cor.map(Math.round).join(',')})` : nl && lum / nl > 0.82 ? '#1c1917' : '#ffffff';
    const esc2 = Math.min(M * 0.68 / bw, M * 0.68 / bh), dw = bw * esc2, dh = bh * esc2;
    cx.fillStyle = fundo; cx.fillRect(0, 0, M, M);
    cx.drawImage(src, x0, y0, bw, bh, (M - dw) / 2, (M - dh) / 2, dw, dh);
  }
  return await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('Não consegui preparar a imagem')), 'image/png'));
}
const caminhoLogo = u => (u || '').split('/object/public/logos/')[1]?.split('?')[0] || '';
async function enviarLogo(negId, file, antiga) {
  const blob = await prepararLogo(file), path = `${negId}/icone-${Date.now()}.png`;
  const up = await db.storage.from('logos').upload(path, blob, { contentType: 'image/png', cacheControl: '31536000', upsert: false });
  if (up.error) throw up.error;
  const url = db.storage.from('logos').getPublicUrl(path).data.publicUrl;
  const { error } = await db.from('negocios').update({ logo_url: url }).eq('id', negId); if (error) throw error;
  if (caminhoLogo(antiga)) db.storage.from('logos').remove([caminhoLogo(antiga)]);
  return url;
}
// foto do profissional: recorte quadrado no centro, 400px, JPG
async function prepararFoto(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Escolha uma foto (JPG ou PNG)');
  if (file.size > 15e6) throw new Error('Foto muito grande: use uma de até 15 MB');
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch (e) { throw new Error('Não consegui abrir essa foto. Tente JPG ou PNG.'); } finally { URL.revokeObjectURL(url); }
  const w = img.naturalWidth, h = img.naturalHeight, l = Math.min(w, h), M = 400;
  const cv = document.createElement('canvas'); cv.width = cv.height = M; const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high';
  cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, M, M);
  cx.drawImage(img, (w - l) / 2, Math.max(0, (h - l) * 0.35), l, l, 0, 0, M, M);   // um pouco acima do centro: o rosto costuma estar no alto
  return await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('Não consegui preparar a foto')), 'image/jpeg', 0.86));
}
async function enviarFoto(proId, file, antiga) {
  const blob = await prepararFoto(file), path = `${S.biz.id}/pro-${proId}-${Date.now()}.jpg`;
  const up = await db.storage.from('logos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
  if (up.error) throw up.error;
  const url = db.storage.from('logos').getPublicUrl(path).data.publicUrl;
  { const { error } = await db.from('profissionais').update({ foto_url: url }).eq('id', proId); if (error) throw error; }
  if (caminhoLogo(antiga)) db.storage.from('logos').remove([caminhoLogo(antiga)]);
  return url;
}
const marcaHtml = (nome, logo, href) => `<a class="marca" href="${href}">${logo ? `<img src="${esc(logo)}" alt="">` : `<span class="mono" aria-hidden="true">${esc((nome || '?').trim().charAt(0).toUpperCase())}</span>`}<b>${esc(nome)}</b></a>`;
// nome e ícone do app quando instalado no celular (Android/Chrome pelo manifesto; iPhone pelo apple-touch-icon)
let manUrl = null;
function aplicarMarca(nome, logo, inicio) {
  const base = location.origin + location.pathname, abs = f => new URL(f, base).href;
  const curto = nome.length <= 15 ? nome : (nome.split(' ').reduce((t, w) => (t + ' ' + w).trim().length <= 15 ? (t + ' ' + w).trim() : t, '') || nome.slice(0, 15));
  const icons = logo ? [{ src: logo, sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: logo, sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
    : [{ src: abs('icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: abs('icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any maskable' }];
  const man = { id: base + (inicio.startsWith('?') ? inicio : ''), name: nome, short_name: curto, start_url: base + inicio, scope: base, display: 'standalone', background_color: '#f6f5f3', theme_color: '#f6f5f3', icons };
  if (manUrl) URL.revokeObjectURL(manUrl);
  manUrl = URL.createObjectURL(new Blob([JSON.stringify(man)], { type: 'application/manifest+json' }));
  const link = (rel, href) => { let l = document.querySelector(`link[rel="${rel}"]`); if (!l) { l = document.createElement('link'); l.rel = rel; document.head.append(l); } l.href = href; };
  link('manifest', manUrl); link('apple-touch-icon', logo || abs('icon-192.png')); if (logo) link('icon', logo);
  let m = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (!m) { m = document.createElement('meta'); m.name = 'apple-mobile-web-app-title'; document.head.append(m); } m.content = curto;
}

const SENHA_MIN = 8;   // igual ao "Minimum password length" do Supabase (Authentication > Sign In / Providers > Email)
function erroMsg(e) {
  if (!e) return ERRO_GERAL;
  if (e.code === '23P01') return 'Esse profissional já tem um atendimento nesse horário';
  if (e.code === '23505' && /convites/.test(e.message + (e.details || ''))) return 'Este profissional já tem um convite';
  if (e.code === '23505') return 'Já existe um cadastro com esses dados (ex.: mesmo telefone)';
  if (e.code === '42501') return 'Você não tem permissão para isso';
  const m = e.message || String(e);
  if (/negócio está pausado/.test(m)) { assEm = 0; setTimeout(veAssinatura, 0); }
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos';
  if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada)';
  // limites do Supabase: 1 e-mail por minuto para cada pessoa e um total por hora para o projeto
  const seg = m.match(/only request this after (\d+) second/i);
  if (seg) return `Já enviamos um e-mail agora há pouco. Espere ${seg[1]} ${seg[1] === '1' ? 'segundo' : 'segundos'} para pedir outro.`;
  if (e.code === 'over_email_send_rate_limit' || /email rate limit/i.test(m)) return 'Muitos e-mails foram pedidos agora. Tente de novo daqui a uma hora.';
  if (e.status === 429 || /rate limit|too many requests/i.test(m)) return 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';
  if (/User already registered/i.test(m)) return 'Este e-mail já tem conta. Use "Entrar".';
  // "New password should be different" também contém "password should be": tem que vir antes
  if (/should be different|same.*password/i.test(m)) return 'A senha nova precisa ser diferente da antiga';
  if (/Password should be|password.*(short|at least|weak)/i.test(m)) return `A senha precisa ter pelo menos ${SENHA_MIN} caracteres`;
  if (/reauthenticat/i.test(m)) return 'Por segurança, saia da conta, entre de novo e depois troque a senha';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  // mensagens das nossas funções do banco já vêm em português; o resto vira um texto claro
  return /[à-úÀ-Ú]|\b(não|você|horário|já|limite|escolha|informe|tente|plano|agendamentos?|telefone|negócio|comanda)\b/i.test(m) ? m : ERRO_GERAL;
}
const ERRO_GERAL = 'Não foi possível concluir. Confira a internet e tente de novo.';
// Executa uma operação no banco; em caso de erro mostra aviso e devolve null
async function q(p) {
  const { data, error } = await p;
  if (error) { falha(erroMsg(error)); console.error(error); return null; }
  return data ?? true;
}
// Busca todas as linhas (passa do limite de 1000 por requisição)
async function todas(build) {
  const out = []; let from = 0;
  for (;;) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) return out; from += 1000;
  }
}

/* ================= carregar dados ================= */
async function carregarPlanos() {
  const { data } = await db.from('planos').select('*').order('preco_mensal');
  if (data?.length) PLANOS = PLANOS.map(p => { const r = data.find(x => x.id === p.id); return r ? { ...p, nome: r.nome, preco: +r.preco_mensal, pros: r.max_profissionais, fora: r.a_venda === false } : p; });
}
async function carregarNegocio() {
  // aceita convites pendentes para o e-mail desta conta
  const { data: aceitos, error: semAcesso } = await db.rpc('aceitar_convites');
  if (semAcesso?.code === 'sem_sessao') throw semAcesso;
  const { data, error } = await db.from('membros').select('papel, negocios(*)').eq('user_id', user.id);
  if (error) throw error;
  let acessos = data.filter(m => m.negocios);
  if (acessos.length < data.length) { const r = await db.rpc('meus_acessos'); if (r.error) throw r.error; acessos = acessos.concat(r.data || []); }
  const lista = acessos.sort((a, b) => a.negocios.criado_em.localeCompare(b.negocios.criado_em));
  if (!lista.length) { S = null; semNegocio = true; return; }
  semNegocio = false;
  const salvo = lsGet(LS_NEG), m = lista.find(x => x.negocios.id === salvo) || lista[0], n = m.negocios;
  S = {
    biz: { id: n.id, nome: n.nome, tipo: n.tipo, whats: n.whatsapp || '', plano: n.plano_id, status: n.status_assinatura, cortesia: !!n.cortesia, teste: n.teste_ate, abre: n.abre.slice(0, 5), fecha: n.fecha.slice(0, 5), slug: n.slug, fuso: n.fuso, intervalo: n.intervalo_min, dias: n.dias_atendimento,
      fid: { ativa: !!n.fidelidade_ativa, meta: n.fidelidade_meta || 10, premio: n.fidelidade_premio || '', srvs: n.fidelidade_servicos || [], desde: n.fidelidade_desde || '' }, modelos: n.modelos || {}, logo: n.logo_url || '', agendarPor: n.agendar_por || 'servico',
      sinal: { ativo: !!n.sinal_ativo, pct: n.sinal_pct || 50, pix: n.sinal_pix || '', prazo: n.sinal_prazo_min || 240, devolve: n.sinal_devolve_h ?? 24 } },
    papel: m.papel, lista: lista.map(x => ({ id: x.negocios.id, nome: x.negocios.nome, papel: x.papel })),
    meta: +n.meta_mensal || 0, servicos: [], equipe: [], clientes: [], ags: [], despesas: [], convites: []
  };
  aplicarMarca(S.biz.nome, S.biz.logo, '#painel');
  await lerAssinatura();
  if (!S.ass || S.ass.liberado || dono()) await carregarTudo();
  if (aceitos > 0) setTimeout(() => toast(aceitos > 1 ? 'Você entrou em novas equipes' : `Você entrou na equipe de ${S.biz.nome}`), 400);
}
// funcionário: só a própria agenda; valores vêm apenas na comanda dos atendimentos dele já concluídos
const comandaDe = k => !k ? { cmd: false, pago: true } : { cmd: true, pago: k.pago, valor: +k.valor, itens: k.itens || [], desc: +k.desconto || 0, gorj: +k.gorjeta || 0, pags: k.pagamentos || [], pagoEm: k.pago_em || null, sinEm: k.sinal_em || null, sinForma: k.sinal_forma || 'pix', sinDev: k.sinal_devolvido_em || null, sinPor: k.sinal_mudou_por || '' };
async function carregarMinhaAgenda() {
  const { data, error } = await db.rpc('minha_agenda', { p_negocio: S.biz.id }); if (error) throw error;
  const p = data.profissional, l = p ? data.agendamentos : [];
  Object.assign(S, { produtos: p?.produtos || [], catalogo: (p?.catalogo || []).map(s => ({ ...s, preco: +s.preco })), despesas: [], convites: [], meuPro: p?.id || null, meusServ: p?.servicos || [],
    equipe: p ? [{ id: p.id, nome: p.nome, uid: user.id, foto: p.foto_url || '', dias: p.dias?.length ? p.dias : null, abre: p.abre?.slice(0, 5) || '', fecha: p.fecha?.slice(0, 5) || '', servs: [], precos: {} }] : [],
    clientes: l.map(a => ({ id: a.id, nome: a.cliente, tel: a.comanda?.telefone || '' })), servicos: l.map(a => ({ id: a.id, nome: a.servico })),
    ags: l.map(a => ({ id: a.id, cli: a.id, srv: a.id, pro: p.id, ...local(a.inicio), dur: Math.round((new Date(a.fim) - new Date(a.inicio)) / 60000) || null, status: a.status, origem: a.origem, desfaz: a.desfaz, sinal: +a.sinal || 0, sinSit: a.sinal_sit || '', sinEdita: !!a.sinal_edita, horaEdita: !!a.hora_edita, extras: a.extras || [], ...comandaDe(a.comanda) })) });
  S.fechado = p ? (data.cursos || []).map(c => ({ ...diaDe(c), pro: p.id, nome: c.nome })) : [];   // cursos que a pessoa ministra: só nome e horário
  S.bloqs = p ? (data.bloqueios || []).map(b => bloqDe({ ...b, profissional_id: b.todos ? null : p.id })) : []; poeBloqs();
  S.servicos.push(...S.catalogo);   // para achar nome e preço ao acrescentar um serviço na comanda
}
// horários fechados à mão (S.bloqs): dia todo, vários dias ou só um horário; entram em S.fechado, um por pessoa e por dia
const bloqDe = b => ({ id: b.id, pro: b.profissional_id || '', de: b.de, ate: b.ate, ini: b.ini?.slice(0, 5) || '', fim: b.fim?.slice(0, 5) || '', motivo: b.motivo || '', por: b.criado_por_nome || '', abre: gestor() || !!b.abre });
function poeBloqs() {
  const de0 = addD(today(), -200), ate0 = addD(today(), 400);
  for (const b of S.bloqs) for (let x = b.de < de0 ? de0 : b.de; x <= b.ate && x <= ate0; x = addD(x, 1)) for (const p of S.equipe) if (!b.pro || b.pro === p.id)
    S.fechado.push({ data: x, hora: b.ini || '00:00', dur: b.ini ? tm(b.fim) - tm(b.ini) : 1440, pro: p.id, nome: b.motivo, bloq: b.id });
}
const diaDe = d => ({ ...local(d.inicio), dur: Math.round((new Date(d.fim) - new Date(d.inicio)) / 60000) });
async function carregarTudo() {
  if (!gestor()) return carregarMinhaAgenda();
  const n = S.biz.id, de = toISO(addD(today(), -200), '00:00'), ate = toISO(addD(today(), 180), '00:00');
  const semTab = e => { if (['PGRST205', '42P01'].includes(e.code)) return []; throw e; };
  const [sv, pr, cl, ag, dp, cv, pd, au, cu, cd, ca, cp, ce, bq, ep, ei] = await Promise.all([
    todas(() => db.from('servicos').select('*').eq('negocio_id', n).eq('ativo', true).order('nome')),
    todas(() => db.from('profissionais').select('*').eq('negocio_id', n).eq('ativo', true).order('criado_em')),
    todas(() => db.from('clientes').select('*').eq('negocio_id', n).order('nome')),
    todas(() => db.from('agendamentos').select('*').eq('negocio_id', n).gte('inicio', de).lt('inicio', ate).order('inicio')),
    todas(() => db.from('despesas').select('*').eq('negocio_id', n).order('data')),
    todas(() => db.from('convites').select('*').eq('negocio_id', n)),
    todas(() => db.from('produtos').select('*').eq('negocio_id', n).eq('ativo', true).order('nome')).catch(() => []),
    // lembrete automático: só aparece quando o servidor diz que está disponível
    Promise.resolve(db.rpc('lembretes_auto', { p_negocio: n })).then(r => r.data).catch(() => null),
    ...['cursos', 'curso_dias', 'curso_alunos', 'curso_pagamentos', 'curso_despesas', 'bloqueios', 'equipe_pagamentos'].map(x => todas(() => db.from(x).select('*').eq('negocio_id', n).order('id')).catch(semTab)),
    todas(() => db.from('equipe_pagamento_itens').select('*').eq('negocio_id', n).order('agendamento_id').order('profissional_id')).catch(semTab)
  ]);
  S.eqPags = ep.map(x => ({ id: x.id, pro: x.profissional_id, valor: +x.valor, forma: x.forma, data: x.data, em: x.criado_em })).sort((a, b) => (b.data + b.em).localeCompare(a.data + a.em));
  S.eqItens = new Map(ei.map(x => [x.agendamento_id + x.profissional_id, { ag: x.agendamento_id, pro: x.profissional_id, pag: x.pagamento_id, pct: +x.pct, ganho: +x.ganho }]));
  S.cAlunos = ca.map(a => ({ id: a.id, curso: a.curso_id, nome: a.nome, tel: a.telefone || '', valor: +a.valor })).sort((a, b) => a.nome.localeCompare(b.nome));
  S.cPags = cp.map(x => ({ id: x.id, aluno: x.aluno_id, curso: x.curso_id, valor: +x.valor, forma: x.forma, data: x.data, insc: !!x.inscricao }));
  S.cDesp = ce.map(x => ({ id: x.id, curso: x.curso_id, desc: x.descricao, valor: +x.valor, data: x.data }));
  S.cursos = cu.map(c => ({ id: c.id, nome: c.nome, pro: c.profissional_id, valor: +c.valor, vagas: c.vagas, lugar: c.lugar || '', cancelado: c.status === 'cancelado', dias: cd.filter(d => d.curso_id === c.id).map(diaDe).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)) }));
  S.fechado = S.cursos.filter(c => !c.cancelado).flatMap(c => c.dias.map(d => ({ ...d, pro: c.pro, nome: c.nome, curso: c.id })));
  S.auto = au?.disponivel ? au : null;
  S.envios = S.auto ? await todas(() => db.from('mensagens_envios').select('agendamento_id,inicio,status,resposta').eq('negocio_id', n).gte('inicio', toISO(addD(today(), -1), '00:00')).order('inicio')).catch(() => []) : [];
  S.produtos = pd.map(x => ({ id: x.id, nome: x.nome, preco: +x.preco }));
  S.servicos = sv.map(s => ({ id: s.id, nome: s.nome, dur: s.duracao_min, preco: +s.preco, ret: s.retorno_dias || null }));
  S.equipe = pr.map(p => ({ id: p.id, nome: p.nome, com: +p.comissao, uid: p.user_id, foto: p.foto_url || '', apres: p.apresentacao || '', whats: p.whatsapp || '', dias: p.dias?.length ? p.dias : null, abre: p.abre?.slice(0, 5) || '', fecha: p.fecha?.slice(0, 5) || '', servs: p.servicos || [], precos: p.precos || {} }));
  S.bloqs = bq.map(bloqDe).sort((a, b) => (a.de + a.ini).localeCompare(b.de + b.ini)); poeBloqs();
  S.convites = cv.map(c => ({ id: c.id, pro: c.profissional_id, email: c.email, papel: c.papel, aceito: !!c.aceito_em, token: c.token }));
  S.meuPro = S.equipe.find(p => p.uid === user.id)?.id || null;
  S.clientes = cl.map(c => ({ id: c.id, nome: c.nome, tel: c.telefone || '', nasc: c.nascimento || '', ficha: c.ficha || '', notas: c.notas || '', av: !!c.aceita_avisos, avEm: c.aceite_avisos_em || '', avOrig: c.aceite_avisos_origem || '', avL: !!c.aceita_lembrete, avLEm: c.aceite_lembrete_em || '', avLOrig: c.aceite_lembrete_origem || '', resg: c.fidelidade_resgates || 0, token: c.cartao_token, retAv: c.retorno_avisado_em || '' }));
  S.ags = ag.map(a => ({ id: a.id, cli: a.cliente_id, srv: a.servico_id, pro: a.profissional_id, ...local(a.inicio), dur: Math.round((new Date(a.fim) - new Date(a.inicio)) / 60000) || null, status: a.status, pago: a.pago, valor: +a.valor, multa: +a.multa, multaPaga: a.multa_paga, origem: a.origem, itens: a.itens || [], desc: +a.desconto || 0, gorj: +a.gorjeta || 0, pags: a.pagamentos || [], pagoEm: a.pago_em || null, sinal: +a.sinal || 0, sinAte: a.sinal_ate || null, sinAv: a.sinal_avisado_em || null, sinEm: a.sinal_em || null, sinForma: a.sinal_forma || 'pix', sinDev: a.sinal_devolvido_em || null, sinPor: a.sinal_mudou_por || '', horaPor: a.horario_mudou_por || '', marcPor: a.marcado_por || '', log: a.comanda_log || [], lemb: a.lembrete_em, conf: a.confirmado_em, env: S.envios.find(e => e.agendamento_id === a.id && +new Date(e.inicio) === +new Date(a.inicio)) || null }));
  S.despesas = dp.map(d => ({ id: d.id, desc: d.descricao, valor: +d.valor, data: d.data, tipo: d.tipo }));
}
async function recarregar() { let ok = true; try { await carregarTudo(); } catch (e) { ok = false; if (e.code !== 'sem_sessao') falha(erroMsg(e)); } render(); return ok; }

/* ================= regras da agenda ================= */
const durDe = a => a.dur || byId('servicos', a.srv)?.dur || 30;
// minutos fechados dentro do expediente, sem contar duas vezes o que se cruza nem o que já tinha atendimento
function minFechados(de, ate) {
  const g = {}; let t = 0; const A0 = tm(S.biz.abre), F0 = tm(S.biz.fecha);
  for (const x of S.fechado) if (x.data >= de && x.data <= ate && S.biz.dias.includes(parse(x.data).getDay())) (g[x.pro + '|' + x.data] ||= []).push([Math.max(A0, tm(x.hora)), Math.min(F0, tm(x.hora) + x.dur)]);
  for (const k in g) { let m = A0; const [pro, data] = k.split('|'); for (const [i, j] of g[k].sort((a, b) => a[0] - b[0])) { const a = Math.max(i, m); if (j > a) { t += j - a - S.ags.filter(y => y.pro === pro && y.data === data && y.status !== 'cancelado').reduce((s, y) => s + Math.max(0, Math.min(j, tm(y.hora) + durDe(y)) - Math.max(a, tm(y.hora))), 0); m = j; } } }
  return t;
}
// curso e horário fechado à mão tiram o horário da agenda (S.fechado); o curso o banco também barra
const temFechado = (data, pro, ini, dur) => (S.fechado || []).find(x => x.pro === pro && x.data === data && ini < tm(x.hora) + x.dur && ini + dur > tm(x.hora));
const temAg = (data, pro, ini, dur, ign) => S.ags.some(a => a.id !== ign && a.pro === pro && a.data === data && a.status !== 'cancelado' && ini < tm(a.hora) + durDe(a) && ini + dur > tm(a.hora));
const busy = (data, pro, ini, dur, ign) => !!temFechado(data, pro, ini, dur) || temAg(data, pro, ini, dur, ign);
const diaFechado = (data, pro) => S.fechado.some(x => x.pro === pro && x.data === data && x.dur === 1440);
// horário, dias e serviços de cada profissional (vazio = igual ao negócio)
const horaPro = id => { const p = byId('equipe', id); return { abre: p?.abre || S.biz.abre, fecha: p?.fecha || S.biz.fecha, dias: p?.dias || S.biz.dias }; };
const trabalha = (id, data) => horaPro(id).dias.includes(parse(data).getDay());
const fazServico = (id, srv) => { const p = byId('equipe', id); return !p?.servs?.length || p.servs.includes(srv); };
// preço e tempo de cada profissional (vazio = os do serviço)
const ajPro = (pro, srv) => byId('equipe', pro)?.precos?.[srv] || {};
const precoDe = (pro, srv) => { const x = ajPro(pro, srv).preco; return x != null ? +x : (byId('servicos', srv)?.preco || 0); };
const durSrv = (pro, srv) => +ajPro(pro, srv).dur || byId('servicos', srv)?.dur || 30;
const quemFaz = srv => S.equipe.filter(p => fazServico(p.id, srv));
const faixaSrv = s => { const v = quemFaz(s.id).map(p => precoDe(p.id, s.id)); if (!v.length) return brl(s.preco); const a = Math.min(...v), b = Math.max(...v); return a === b ? brl(a) : `${brl(a)} a ${brl(b)}`; };
const faixaDur = s => { const v = quemFaz(s.id).map(p => durSrv(p.id, s.id)); if (!v.length) return `${s.dur} min`; const a = Math.min(...v), b = Math.max(...v); return a === b ? `${a} min` : `${a} a ${b} min`; };
// tabela de serviços com marcar, preço e tempo (perfil do profissional e Meu perfil)
const tabPrecos = p => `<div class="pxp"><div class="pxp-r pxp-h" aria-hidden="true"><span>Serviço</span><span>Preço (R$)</span><span>Tempo (min)</span></div>${S.servicos.map(s => { const aj = p?.precos?.[s.id] || {}, faz = !p || !p.servs.length || p.servs.includes(s.id); return `<div class="pxp-r"><label class="chk" style="margin:0"><input type="checkbox" name="srv_${s.id}" ${faz ? 'checked' : ''}> <span>${esc(s.nome)}</span></label><input name="pp_${s.id}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="${s.preco}" value="${aj.preco ?? ''}" aria-label="Preço de ${esc(s.nome)} em reais"><input name="pd_${s.id}" type="number" min="5" max="720" step="5" inputmode="numeric" placeholder="${s.dur}" value="${aj.dur ?? ''}" aria-label="Tempo de ${esc(s.nome)} em minutos"></div>`; }).join('')}</div>`;
const lerAj = (pr, du) => { const x = {}; pr = String(pr ?? '').replace(',', '.').trim(); du = String(du ?? '').trim(); if (pr !== '' && !isNaN(+pr)) x.preco = Math.max(0, r2(pr)); if (du !== '' && +du >= 5) x.dur = Math.min(720, Math.round(+du)); return x; };
const lerPrecos = (v, ids) => { const o = {}; ids.forEach(id => { const x = lerAj(v['pp_' + id], v['pd_' + id]); if (Object.keys(x).length) o[id] = x; }); return o; };
const linkPro = id => `${linkPublico()}&pro=${id}`;
const avatar = (p, cls = '') => p?.foto ? `<img class="av ${cls}" src="${esc(p.foto)}" alt="">` : `<span class="av mono ${cls}" aria-hidden="true">${esc((p?.nome || '?').trim().charAt(0).toUpperCase())}</span>`;
const resumoHorario = p => { const h = horaPro(p.id), dias = [...h.dias].sort().map(d => DOW[d]).join(', '); return `${dias} · ${h.abre} às ${h.fecha}`; };
function slots(data, pro, dur, ign) {
  if (!trabalha(pro, data)) return [];
  const h = horaPro(pro), out = [], a = tm(h.abre), f = tm(h.fecha), nm = data === today() ? nowMin() : -1, st = S.biz.intervalo || 30;
  for (let m = a; m + dur <= f; m += st) { if (m <= nm) continue; if (!busy(data, pro, m, dur, ign)) out.push(hm(m)); }
  return out;
}
const ICON = {
  up: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>',
  down: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 9v8H9"/></svg>'
};
const quando = d => d === today() ? 'hoje' : d === addD(today(), 1) ? 'amanhã' : `${DOW[parse(d).getDay()].toLowerCase()}, ${dBR(d)}`;
/* ================= modelos de mensagem ================= */
const MODELOS = {
  confirmacao: ['Confirmação do agendamento', 'Sai logo depois que você marca ou remarca um horário.', 'Olá, {nome}! Seu horário em {negocio} está marcado: {servico}, {dia} às {hora}. Qualquer dúvida, é só chamar por aqui.'],
  lembrete: ['Lembrete do horário', 'Sai pela tela Lembretes, na véspera ou no dia.', 'Olá, {nome}! Passando para lembrar do seu horário em {negocio}: {servico}, {dia} às {hora}. Pode confirmar respondendo SIM? Se precisar remarcar, é só avisar.'],
  equipe: ['Lembrete para a profissional', 'Sai pela tela Lembretes, com os atendimentos do dia. Aqui, {nome} é quem atende e {agenda} é a lista de horários.', 'Olá, {nome}! Passando para lembrar dos seus atendimentos em {negocio}, {dia}:\n\n{agenda}\n\nQualquer imprevisto, me avise por aqui.'],
  sinal: ['Pedido de sinal', 'Só para quem marcou pelo link. Quem você marca à mão não recebe pedido de sinal. Aqui, {link} é a página com a chave Pix.', 'Olá, {nome}! Para confirmar seu horário em {negocio} ({servico}, {dia} às {hora}), falta pagar o sinal de {sinal} até {prazo}. A chave Pix está aqui: {link}'],
  retorno: ['Hora de voltar', 'Sai pela lista Hora de voltar, só para quem aceitou receber avisos.', 'Oi, {nome}! Já está na hora de marcar de novo: {servico}, em {negocio}. Escolha o melhor horário por aqui: {link}\n\n{fidelidade}'],
  aniversario: ['Aniversário', 'Sai pelo botão Parabenizar no painel.', 'Feliz aniversário, {nome}! A equipe {negocio} deseja um dia incrível.']
};
const VARS = [['nome', 'primeiro nome'], ['servico', 'serviço'], ['dia', 'dia'], ['hora', 'hora'], ['profissional', 'quem atende'], ['negocio', 'seu negócio'], ['link', 'link de agendamento'], ['fidelidade', 'progresso do cartão'], ['cartao', 'link do cartão'], ['sinal', 'valor do sinal'], ['prazo', 'prazo do sinal'], ['agenda', 'horários da profissional']];
const modelo = k => (S.biz.modelos?.[k] || '').trim() || MODELOS[k][2];
const semAcento = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// troca {nome}, {serviço} etc. pelos dados; espaços que sobrarem vazios somem
const preencher = (t, v) => t.replace(/\{\s*([^{}\s]+)\s*\}/g, (m, k) => (semAcento(k) in v ? v[semAcento(k)] ?? '' : m)).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const primeiro = c => (c?.nome || '').split(' ')[0];
const linkCartao = c => `${location.origin}${location.pathname}?cartao=${c.token}`;
const DOWL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaTxt = d => { const q = quando(d); return q === 'hoje' || q === 'amanhã' ? `${q} (${dBR(d)})` : `${DOWL[parse(d).getDay()]}, ${dBR(d)}`; };
const varsBase = c => ({ nome: primeiro(c), negocio: S.biz.nome, link: linkPublico(), cartao: S.biz.fid.ativa && c?.token ? linkCartao(c) : '', fidelidade: '', servico: '', dia: '', hora: '', profissional: '', sinal: '', prazo: '', agenda: '' });
const varsAg = a => { const c = byId('clientes', a.cli); return { ...varsBase(c), servico: nomesSrv(a) || 'atendimento', dia: diaTxt(a.data), hora: a.hora, profissional: byId('equipe', a.pro)?.nome || '' }; };
const ateTxt = iso => { if (!iso) return ''; const l = local(iso); return `${quando(l.data)} às ${l.hora}`; };
const msgSinal = a => gestor() && !S.biz.sinal.pix ? `Olá, ${primeiro(byId('clientes', a.cli))}! Seu horário em ${S.biz.nome} está guardado: ${nomesSrv(a) || 'atendimento'}, ${quando(a.data)} às ${a.hora}. Para confirmar, o sinal é de ${brl(a.sinal)}. Podemos combinar o pagamento por aqui?` : preencher(modelo('sinal'), { ...varsAg(a), sinal: brl(a.sinal), prazo: ateTxt(a.sinAte) || 'o dia do atendimento', link: linkSinal(a.id) });
const msgLembrete = a => preencher(modelo('lembrete'), varsAg(a));
// lembrete para quem atende: uma mensagem com todos os horários do dia, sem valores
const LS_AVPRO = 'agendai_avisos_equipe';
const agsDoPro = (pro, d) => S.ags.filter(a => a.pro === pro && a.data === d && a.status === 'marcado' && (d !== today() || tm(a.hora) + durDe(a) > nowMin())).sort((a, b) => a.hora.localeCompare(b.hora));
const agendaTxt = l => l.map(a => `${a.hora} às ${hm(tm(a.hora) + durDe(a))}: ${nomesSrv(a) || 'atendimento'}, ${byId('clientes', a.cli)?.nome || 'cliente'}${cobraSin(a) ? ' (aguardando sinal)' : ''}`).join('\n');
const msgEquipe = (p, d, l) => preencher(modelo('equipe'), { ...varsBase(p), dia: diaTxt(d), profissional: p.nome, agenda: agendaTxt(l) });
// guarda neste aparelho o que já foi enviado, para avisar quando a agenda muda depois do lembrete
const avPro = () => { try { return JSON.parse(lsGet(LS_AVPRO)) || {}; } catch (e) { return {}; } };
const assina = l => l.map(a => `${a.id}@${a.hora}`);
function boxLembEquipe(d) {
  const av = avPro(), l = S.equipe.filter(p => p.id !== S.meuPro).map(p => ({ p, l: agsDoPro(p.id, d) })).filter(x => x.l.length);
  if (!l.length) return '';
  return `<div class="box" style="padding:4px 16px"><h3 style="margin:14px 0 4px">Equipe</h3>${l.map(({ p, l }) => {
    const foi = av[`${p.id}|${d}`], novo = foi && (assina(l).some(x => !foi.includes(x)) || foi.some(k => { const a = byId('ags', k.split('@')[0]); return !a || a.status === 'cancelado' || a.data !== d || a.pro !== p.id; })), zap = digits(p.whats).length >= 10;
    return `<div class="row lrow"><span class="t">${l[0].hora}</span><div class="g"><b>${esc(p.nome)}</b><small>${l.length === 1 ? '1 atendimento' : `${l.length} atendimentos`}${zap ? '' : ' · sem WhatsApp cadastrado'}</small></div><div class="acts">${novo ? '<span class="chip marcado">Agenda mudou</span>' : foi ? '<span class="chip">Lembrete enviado</span>' : ''}${zap ? `<button class="btn ${foi && !novo ? 's' : 's p'}" data-act="lembpro" data-id="${p.id}|${d}" aria-label="${foi ? 'Reenviar lembrete' : 'Mandar lembrete'} para ${esc(p.nome)}">${foi ? 'Reenviar' : 'Lembrete'}</button>` : `<button class="btn s" data-act="pro" data-id="${p.id}">Sem WhatsApp</button>`}</div></div>`;
  }).join('')}</div>`;
}
const msgAniv = c => preencher(modelo('aniversario'), varsBase(c));
// cartão fidelidade (contado no servidor, com todo o histórico)
async function cartaoDe(c) {
  if (!S.biz.fid.ativa || !c?.token) return null;
  const { data, error } = await db.rpc('cartao_fidelidade', { p_token: c.token });
  if (error) console.error(error);
  return data || null;
}
const txtFid = (k, c) => {
  if (!k) return '';
  const falta = k.meta - k.selos, pr = k.premio || 'um prêmio';
  return (k.disponiveis > 0 ? `Você já tem ${k.disponiveis > 1 ? k.disponiveis + ' prêmios' : 'um prêmio'} para usar: ${pr}!` : `Faltam ${falta} atendimento${falta > 1 ? 's' : ''} para você ganhar ${pr}.`) + ` Veja seu cartão fidelidade: ${linkCartao(c)}`;
};
const ICON_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const selosHtml = (k, cls = 'selos') => `<div class="${cls}" role="img" aria-label="${k.selos} de ${k.meta} selos">${Array.from({ length: k.meta }, (_, i) => `<span class="${i < k.selos ? 'on' : ''}">${i < k.selos ? ICON_OK : i + 1}</span>`).join('')}</div>`;
// retorno: último atendimento concluído de um serviço com prazo de retorno
// com vários procedimentos, vale o que volta primeiro
const srvRet = a => S.servicos.filter(s => s.ret && temSrv(a, s.id)).sort((x, y) => x.ret - y.ret)[0];
const ultRet = c => S.ags.filter(a => a.cli === c.id && a.status === 'concluido' && srvRet(a)).sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora))[0];
const diasEntre = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
function horaDeVoltar() {
  const t = today(), lim = addD(t, 3), out = [];
  for (const c of S.clientes) {
    const u = ultRet(c); if (!u) continue;
    if (S.ags.some(a => a.cli === c.id && a.status === 'marcado' && a.data >= t)) continue;
    const s = srvRet(u), vence = addD(u.data, s.ret); if (vence > lim) continue;
    const av = c.retAv ? local(c.retAv).data : '';
    out.push({ c, u, s, vence, atraso: diasEntre(vence, t), avisado: av && av >= u.data ? av : '' });
  }
  return out.sort((a, b) => a.vence.localeCompare(b.vence));
}
const temTel = a => digits(byId('clientes', a.cli)?.tel).length >= 10;
const btnLemb = (a, cls = 's') => !temTel(a) ? `<button class="btn ${cls}" data-act="cli" data-id="${a.cli}" title="Cadastre o WhatsApp do cliente">Sem WhatsApp</button>` : `<button class="btn ${cls}" data-act="lemb" data-id="${a.id}">${a.lemb ? 'Reenviar' : 'Lembrete'}</button>`;
const chipLemb = a => a.conf ? '<span class="chip concluido">Confirmou</span>' : a.env?.resposta === 'nao_vai' ? '<span class="chip falta">Não vai poder ir</span>' : a.env?.status === 'falhou' && !a.lemb ? '<span class="chip falta">Automático falhou</span>' : a.lemb ? '<span class="chip">Lembrete enviado</span>' : '';
const proxDiaAberto = () => { let d = addD(today(), 1); for (let i = 0; i < 7 && !S.biz.dias.includes(parse(d).getDay()); i++) d = addD(d, 1); return d; };
const pendLemb = d => S.ags.filter(a => a.data === d && a.status === 'marcado' && !cobraSin(a) && !a.lemb && !a.conf);
const inMes = (d, m) => d.slice(0, 7) === m;
// Ganhos de um profissional numa lista de atendimentos (só concluídos e pagos)
// c = comissão (só serviços), g = gorjetas (100% do profissional, fora do faturamento)
// a comissão de cada atendimento, em centavos exatos; o que já foi acertado fica com a porcentagem do dia do acerto
const comAg = (a, p) => r2(valCom(a) * (S.eqItens?.get(a.id + p.id)?.pct ?? (+p.com || 0)) / 100);
const ganhoAg = (a, p) => r2(comAg(a, p) + (+a.gorj || 0));
const fechada = a => a.status === 'concluido' && a.pago;
const comDe = (ags, p) => { const as = ags.filter(a => a.pro === p.id && fechada(a)), s = f => r2(as.reduce((t, a) => t + f(a), 0)); return { p, n: as.length, v: s(val), c: s(a => comAg(a, p)), g: s(a => +a.gorj || 0) }; };
// Quanto falta pagar a uma pessoa: atendimentos que ainda não entraram em nenhum pagamento (até o dia escolhido)
// mais o que sobrou (ou passou) dos pagamentos anteriores. Se uma comanda já acertada mudar, a diferença aparece na sobra.
function acerto(p, ate = today()) {
  const novos = S.ags.filter(a => a.pro === p.id && fechada(a) && a.data <= ate && !S.eqItens.has(a.id + p.id)).map(a => ({ a, v: ganhoAg(a, p) })).filter(x => x.v > 0);
  const vale = i => { const a = byId('ags', i.ag); return !a || (a.status === 'concluido' && !a.pago) ? i.ganho : a.pro === p.id && fechada(a) ? ganhoAg(a, p) : 0; };
  const pags = S.eqPags.filter(x => x.pro === p.id), novo = r2(novos.reduce((t, x) => t + x.v, 0));
  const sobra = r2([...S.eqItens.values()].filter(i => i.pro === p.id).reduce((t, i) => t + vale(i), 0) - pags.reduce((t, x) => t + x.valor, 0));
  return { p, novos, novo, sobra, total: r2(novo + sobra), ult: pags[0] };
}
const mesAnt = m => { const [y, mo] = m.split('-').map(Number); return ymd(new Date(y, mo - 2, 1)).slice(0, 7); };
function fin(m) {
  const ags = S.ags.filter(a => inMes(a.data, m));
  const rec = ags.filter(a => a.status === 'concluido' && a.pago).reduce((t, a) => t + val(a), 0);
  const mul = ags.filter(a => a.status === 'falta' && a.multaPaga).reduce((t, a) => t + (+a.multa || 0), 0);
  const sin = ags.reduce((t, a) => t + sinFicou(a), 0);
  const desp = S.despesas.filter(d => d.tipo === 'fixa' ? d.data.slice(0, 7) <= m : inMes(d.data, m));
  const dt = desp.reduce((t, d) => t + (+d.valor || 0), 0);
  const com = S.equipe.map(p => comDe(ags, p));
  const ct = com.reduce((t, x) => t + x.c, 0);
  return { ags, rec: rec + mul + sin, mul, sin, desp, dt, com, ct, lucro: rec + mul + sin - dt - ct, faltas: ags.filter(a => a.status === 'falta').length };
}
function cliStats(c) {
  const as = S.ags.filter(a => a.cli === c.id), done = as.filter(a => a.status === 'concluido');
  return { as, vis: done.length, tot: done.reduce((t, a) => t + val(a), 0), falt: as.filter(a => a.status === 'falta').length, ult: done.map(a => a.data).sort().pop() || '', pend: as.filter(a => a.status === 'falta' && a.multa > 0 && !a.multaPaga).reduce((t, a) => t + a.multa, 0) };
}
const vipIds = () => S.clientes.map(c => [c.id, cliStats(c).tot]).sort((a, b) => b[1] - a[1]).slice(0, 3).filter(x => x[1] > 0).map(x => x[0]);

/* ================= página inicial ================= */
const planCard = (p, app) => `<div class="plan ${p.id === 'profissional' ? 'hl' : ''}">${p.id === 'profissional' ? '<span class="tag" style="align-self:flex-start">Recomendado</span>' : ''}<h3 style="margin-top:8px">${p.nome}</h3><div class="pr">${brl(p.preco)}<small> /mês</small></div><ul>${itensPlano(p).map(i => `<li>${i}</li>`).join('')}</ul>${app ? (S.biz.plano === p.id ? '<span class="btn" aria-disabled="true">Plano atual</span>' : `<button class="btn p" data-act="plano" data-id="${p.id}">Escolher ${p.nome}</button>`) : `<a class="btn ${p.id === 'profissional' ? 'p' : ''}" href="#cadastro">Testar grátis por 14 dias</a>`}</div>`;
function renderLand() {
  $('#segs').innerHTML = Object.values(SEG).map(s => `<div class="seg"><b>${s.nome}</b><span>${s.ex}</span></div>`).join('');
  $('#feats').innerHTML = FEATS.map(([a, b]) => `<div class="feat"><b>${a}</b><span>${b}</span></div>`).join('');
  $('#plans-l').innerHTML = planosVenda().map(p => planCard(p, false)).join('');
  $('#land-auth').innerHTML = user ? `<a class="btn s p" href="#painel">Abrir meu painel</a>` : `<a class="btn s" href="#entrar">Entrar</a> <a class="btn s p" href="#cadastro">Criar conta</a>`;
}

/* ================= login / cadastro ================= */
function artAuth(r) {
  const d = new Date(), dia = d.toLocaleDateString('pt-BR', { weekday: 'long' }), mes = d.toLocaleDateString('pt-BR', { month: 'long' });
  const t = r === 'cadastro' ? ['Comece hoje.', 'Crie a conta, cadastre seus serviços e mande seu link. São 14 dias grátis, sem cartão.']
    : r === 'negocio' ? ['Quase lá.', 'Conte o nome e o ramo do seu negócio. O resto você ajusta depois.']
    : ['Bom te ver de novo.', 'Sua agenda de hoje está esperando por você.'];
  const a = $('#aart'); if (!a) return;
  a.innerHTML = `<a class="logo" href="#inicio"><img src="logo.svg" alt=""><span>agenda<em>í</em></span></a><div class="a-leaf"><span>${mes}</span><b>${d.getDate()}</b><i>${dia}</i></div><div class="a-txt"><h2>${t[0]}</h2><p>${t[1]}</p></div>`;
}
const formSenha = () => `<form data-form="novasenha"><label for="ns-1">Senha nova</label><input id="ns-1" name="s1" type="password" required minlength="${SENHA_MIN}" autocomplete="new-password"><p class="mut" style="font-size:13px;margin:4px 0 0">Pelo menos ${SENHA_MIN} caracteres. Evite datas e sequências como 12345678.</p><label for="ns-2">Repita a senha nova</label><input id="ns-2" name="s2" type="password" required minlength="${SENHA_MIN}" autocomplete="new-password"><div class="acts" style="margin-top:16px"><button class="btn p" style="width:100%">Salvar senha nova</button></div></form>`;
function renderAuth(r) {
  const c = $('#authc');
  artAuth(r);
  if (!configured) { c.innerHTML = `<h2>Falta configurar</h2><p>Abra o arquivo <b>config.js</b> e cole a <b>Project URL</b> do Supabase em <code>SUPABASE_URL</code>.</p>`; return; }
  if (r === 'novasenha') {
    c.innerHTML = `<a class="logo a-mlogo" href="#inicio"><img src="logo.svg" alt=""><span>agenda<em>í</em></span></a><h2>Criar senha nova</h2><p class="mut a-sub">Conta ${esc(user?.email || '')}. Escolha a senha que vai usar daqui pra frente.</p>${formSenha()}<p class="msg">Lembrou a senha? <a href="#" data-act="sair">Sair e entrar com ela</a></p>`;
    return;
  }
  // conta criada, falta confirmar: troca o formulário para ninguém clicar em "Criar conta" de novo
  if (ui.confirmar) {
    c.innerHTML = `<a class="logo a-mlogo" href="#inicio"><img src="logo.svg" alt=""><span>agenda<em>í</em></span></a><h2 tabindex="-1">Confirme seu e-mail</h2><p class="a-sub">Enviamos um link para <b style="overflow-wrap:anywhere">${esc(ui.confirmar)}</b>. Abra o e-mail e toque no link para liberar sua conta.</p><p class="mut">Não chegou? Veja também o spam. O remetente é o Supabase, o serviço que cuida do nosso login.</p>
    <div class="acts" style="margin-top:16px"><button type="button" class="btn p" style="width:100%" data-act="authvoltar" data-id="entrar">Já confirmei, entrar</button><button type="button" class="btn" style="width:100%" data-act="reenviar">Enviar de novo</button></div><p class="msg" id="authmsg" role="status"></p><p class="msg"><a href="#" data-act="authvoltar" data-id="cadastro">Usar outro e-mail</a></p>`;
    return;
  }
  if (r === 'negocio') {
    c.innerHTML = `<a class="logo a-mlogo" href="#inicio"><img src="logo.svg" alt=""><span>agenda<em>í</em></span></a><h2>Crie seu negócio</h2><p class="mut" style="margin-top:0">Você será o administrador e ganha 14 dias grátis, com todas as funções.</p>
    <form data-form="onb"><label for="o-nome">Nome do negócio</label><input id="o-nome" name="nome" required placeholder="Ex.: Studio Bella">
    <label for="o-logo">Logo <span class="mut" style="font-weight:400">(opcional)</span></label><div class="logo-up"><span class="logo-prev" id="o-prev" aria-hidden="true"></span><div><label class="btn s" for="o-logo">Escolher imagem<input id="o-logo" class="sr" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label><p class="mut" style="font-size:13px;margin:6px 0 0">Aparece no app e na sua página de agendamento, e vira o ícone quando instalar no celular.</p></div></div>
    <label for="o-tipo">Ramo</label><select id="o-tipo" name="tipo">${Object.entries(SEG).map(([k, s]) => `<option value="${k}">${s.nome}: ${s.ex}</option>`).join('')}</select>
    <label for="o-whats">WhatsApp do negócio</label><input id="o-whats" name="whats" inputmode="tel" placeholder="11 99999-0000">
    <label for="o-pro">Seu nome (primeiro profissional)</label><input id="o-pro" name="pro" required placeholder="Ex.: Ana">
    <div class="acts" style="margin-top:16px"><button class="btn p" style="width:100%">Criar e entrar</button></div></form>
    <div class="box" style="margin-top:18px"><b>Foi convidado para uma equipe?</b><p class="mut" style="margin:6px 0 10px">Peça ao administrador para convidar o e-mail <b>${esc(user?.email)}</b> na tela Equipe. Depois clique abaixo.</p><button class="btn s" data-act="verconvite">Já fui convidado, verificar</button></div>
    <p class="msg"><a href="#" data-act="sair">Sair da conta</a> · <a href="#" data-act="excluirconta">Excluir conta</a></p>`;
    return;
  }
  if (conviteToken && !conviteEmail && !CV.fora) { renderConvite(c); return; }
  const cad = r === 'cadastro';
  c.innerHTML = `<a class="logo a-mlogo" href="#inicio"><img src="logo.svg" alt=""><span>agenda<em>í</em></span></a><h2>${cad ? 'Criar sua conta' : 'Entrar'}</h2><p class="mut a-sub">${cad ? '14 dias grátis. Você não precisa de cartão.' : 'Use o e-mail e a senha da sua conta.'}</p>
  ${!cad && ui.sessaoFim ? `<div class="banner" style="margin-bottom:6px" role="status"><span>${SEM_SESSAO}</span></div>` : ''}
  ${!cad && ui.linkErro ? `<div class="banner" style="margin-bottom:6px" role="status"><span>Esse link do e-mail já foi usado ou venceu. Se era para confirmar a conta, tente entrar com seu e-mail e senha: ela já pode estar pronta. Se era para trocar a senha, só o e-mail mais novo funciona. Faz parte da equipe de um negócio? Peça a quem administra um novo acesso pelo app.</span></div>` : ''}
  ${conviteEmail ? `<div class="banner" style="margin-bottom:6px"><span>Você foi convidado para uma equipe. ${cad ? 'Crie sua conta' : 'Entre'} com o e-mail <b>${esc(conviteEmail)}</b>${cad ? ' (se já tem conta, use <a href="#entrar">Entrar</a>)' : ''}.</span></div>` : ''}
  <form data-form="auth" data-modo="${cad ? 'cadastro' : 'entrar'}"><label for="u-email">E-mail</label><input id="u-email" name="email" type="email" required autocomplete="email" value="${esc(conviteEmail || (!cad && ui.emailAnt) || '')}">
  <label for="u-senha">Senha</label><input id="u-senha" name="senha" type="password" required minlength="${cad ? SENHA_MIN : 6}" autocomplete="${cad ? 'new-password' : 'current-password'}">${cad ? `<p class="mut" style="font-size:13px;margin:4px 0 0">Pelo menos ${SENHA_MIN} caracteres.</p>` : ''}
  ${cad ? '<p class="mut" style="font-size:13px;margin:12px 0 0">Ao criar a conta, você concorda com os <a href="termos.html" target="_blank" rel="noopener">termos de uso</a> e a <a href="privacidade.html" target="_blank" rel="noopener">política de privacidade</a>.</p>' : ''}
  <div class="acts" style="margin-top:16px"><button class="btn p" style="width:100%">${cad ? 'Criar conta' : 'Entrar'}</button></div></form>
  <p class="msg" id="authmsg" role="status"></p>
  <p class="msg">${cad ? 'Já tem conta? <a href="#entrar">Entrar</a>' : 'Não tem conta? <a href="#cadastro">Criar conta</a> · <a href="#" data-act="esqueci">Esqueci a senha</a>'}</p>`;
}

// Tela do link de convite: a pessoa só escolhe a senha; a conta nasce confirmada (função `convite` no Supabase)
const CV = { estado: null, carregando: false, fora: false };
async function conviteChama(corpo) {
  const { data, error } = await db.functions.invoke('convite', { body: { token: conviteToken, ...corpo } });
  if (error) { let j = null; try { j = await error.context?.json(); } catch (e) { } return j || { erro: 'Sem conexão com o servidor. Tente de novo.' }; }
  return data || {};
}
function renderConvite(c) {
  const topo = `<a class="logo a-mlogo" href="#inicio"><img src="logo.svg" alt=""><span>agenda<em>í</em></span></a>`;
  if (!CV.estado) {
    c.innerHTML = `${topo}<h2>Convite para a equipe</h2><p class="mut a-sub">Abrindo o convite…</p>`;
    if (!CV.carregando) { CV.carregando = true; conviteChama({ acao: 'ver' }).then(j => { CV.estado = j; CV.carregando = false; if (j.situacao === 'existe' || j.situacao === 'aceito') { conviteEmail = j.email; location.hash = 'entrar'; } render(); }); }
    return;
  }
  const j = CV.estado;
  if (j.situacao !== 'nova') {
    c.innerHTML = `${topo}<h2>Convite indisponível</h2><p class="a-sub">${j.erro ? esc(j.erro) : 'Este convite foi cancelado ou não existe mais. Peça um link novo a quem te convidou.'}</p><p class="msg"><a href="#entrar" data-act="cvsair">Entrar com e-mail e senha</a></p>`;
    return;
  }
  c.innerHTML = `${topo}<h2>Entrar na equipe</h2><p class="a-sub">Você foi convidado para a equipe de <b>${esc(j.negocio)}</b>. Crie sua senha para entrar.</p>
  <form data-form="aceitarconvite"><label for="cv-mail">E-mail</label><input id="cv-mail" type="email" value="${esc(j.email)}" readonly autocomplete="username">
  <label for="cv-s1">Crie uma senha</label><input id="cv-s1" name="s1" type="password" required minlength="${SENHA_MIN}" autocomplete="new-password"><p class="mut" style="font-size:13px;margin:4px 0 0">Pelo menos ${SENHA_MIN} caracteres. Evite datas e sequências como 12345678.</p>
  <label for="cv-s2">Repita a senha</label><input id="cv-s2" name="s2" type="password" required minlength="${SENHA_MIN}" autocomplete="new-password">
  <p class="mut" style="font-size:13px;margin:12px 0 0">Ao entrar, você concorda com os <a href="termos.html" target="_blank" rel="noopener">termos de uso</a> e a <a href="privacidade.html" target="_blank" rel="noopener">política de privacidade</a>.</p>
  <div class="acts" style="margin-top:16px"><button class="btn p" style="width:100%">Criar senha e entrar</button></div></form><p class="msg" id="authmsg" role="status"></p>
  <p class="msg">Já tem conta no Agendaí? <a href="#entrar" data-act="cvconta">Entrar com sua senha</a></p>`;
}

// Tela do link de novo acesso: o funcionário cria a senha nova (função `convite`, tipo 'acesso')
const AC = { estado: null, carregando: false, fora: false };
async function acessoChama(corpo) {
  const { data, error } = await db.functions.invoke('convite', { body: { tipo: 'acesso', token: acessoToken, ...corpo } });
  if (error) { let j = null; try { j = await error.context?.json(); } catch (e) { } return j || { erro: 'Sem conexão com o servidor. Tente de novo.' }; }
  return data || {};
}
function renderAcesso(c) {
  const topo = `<a class="logo a-mlogo" href="#inicio"><img src="logo.svg" alt=""><span>agenda<em>í</em></span></a>`;
  if (!AC.estado) {
    c.innerHTML = `${topo}<h2>Novo acesso</h2><p class="mut a-sub">Abrindo o link…</p>`;
    if (!AC.carregando) { AC.carregando = true; acessoChama({ acao: 'ver' }).then(j => { AC.estado = j; AC.carregando = false; render(); }); }
    return;
  }
  const j = AC.estado;
  if (j.situacao !== 'ok') {
    c.innerHTML = `${topo}<h2>Link indisponível</h2><p class="a-sub">${j.erro ? esc(j.erro) : 'Este link já foi usado, venceu (vale por 24 horas) ou foi trocado por um mais novo. Peça outro a quem administra o negócio.'}</p><p class="msg"><a href="#entrar" data-act="acsair">Entrar com e-mail e senha</a></p>`;
    return;
  }
  c.innerHTML = `${topo}<h2>Criar senha nova</h2><p class="a-sub">Conta <b style="overflow-wrap:anywhere">${esc(j.email)}</b>, na equipe de <b>${esc(j.negocio)}</b>. Escolha a senha que vai usar daqui pra frente.</p>
  <form data-form="novoacesso"><input type="email" value="${esc(j.email)}" autocomplete="username" hidden>
  <label for="ac-s1">Senha nova</label><input id="ac-s1" name="s1" type="password" required minlength="${SENHA_MIN}" autocomplete="new-password"><p class="mut" style="font-size:13px;margin:4px 0 0">Pelo menos ${SENHA_MIN} caracteres. Evite datas e sequências como 12345678.</p>
  <label for="ac-s2">Repita a senha nova</label><input id="ac-s2" name="s2" type="password" required minlength="${SENHA_MIN}" autocomplete="new-password">
  <div class="acts" style="margin-top:16px"><button class="btn p" style="width:100%">Salvar senha e entrar</button></div></form><p class="msg" id="authmsg" role="status"></p>`;
}

/* ================= app (painel) ================= */
const NAV = () => gestor() ? [['painel', 'Painel'], ['agenda', 'Agenda'], ['lembretes', 'Lembretes'], ['clientes', seg().cli + 's'], ['servicos', 'Serviços'], ['equipe', 'Equipe'], ['financeiro', 'Financeiro'], ['cursos', 'Cursos'], ['ajustes', 'Ajustes']]
  : [['agenda', 'Minha agenda'], ['ajustes', 'Minha conta']];
/* ================= cápsula: menu do celular =================
   Fica montada entre uma tela e outra (só muda o que precisa) para a bolha e a gaveta poderem se mover. */
const DICO = {
  painel: '<rect x="4" y="4" width="7" height="9" rx="2"/><rect x="13" y="4" width="7" height="5" rx="2"/><rect x="13" y="11" width="7" height="9" rx="2"/><rect x="4" y="15" width="7" height="5" rx="2"/>',
  agenda: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  clientes: '<circle cx="9" cy="8.5" r="3.5"/><path d="M3 19.5c.6-3.4 3-5 6-5s5.4 1.6 6 5M15.5 5.3a3.5 3.5 0 0 1 0 6.4M17.5 15c2 .7 3.2 2.2 3.5 4.5"/>',
  lembretes: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4"/>',
  servicos: '<path d="M4.5 4.5H11l8.5 8.5-7 7L4 11.5z"/><circle cx="8.3" cy="8.7" r="1.2"/>',
  equipe: '<rect x="5" y="6" width="14" height="14" rx="3"/><path d="M10 3.5h4V8h-4z"/><circle cx="12" cy="12.3" r="1.8"/><path d="M8.8 17c.6-1.5 1.7-2.2 3.2-2.2s2.6.7 3.2 2.2"/>',
  financeiro: '<path d="M16 7.5V5H5.5a1.5 1.5 0 0 0 0 3H18a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6.5M16 13.5h.1"/>',
  cursos: '<path d="M3 9.5 12 5l9 4.5-9 4.5z"/><path d="M7 11.7V16c1.4 1.4 3 2 5 2s3.6-.6 5-2v-4.3M21 9.5V15"/>',
  ajustes: '<path d="M4 8h8M17 8h3M4 16h3M12 16h8"/><circle cx="14.5" cy="8" r="2.3"/><circle cx="9.5" cy="16" r="2.3"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17"/>',
  recarrega: '<path d="M19 12a7 7 0 1 1-2.05-4.95L19 9M19 4.5V9h-4.5"/>',
  trocar: '<path d="M5 9h13l-3.5-3.5M19 15H6l3.5 3.5"/>',
  sair: '<path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M14.5 8l4 4-4 4M18 12H9.5"/>', seta: '<path d="M7 10l5 5 5-5"/>',
  mais: '<path d="M4 7h16M4 12h16M4 17h10"/>', soma: '<path d="M12 5v14M5 12h14"/>',
  fechar: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  comanda: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5"/>'
};
const dic = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${DICO[k]}</svg>`;
const DC = { p: 0, engole: false, assin: '', rota: '', fixos: [], y: 0 };
const noCelular = matchMedia('(max-width:900px)'), menosMov = matchMedia('(prefers-reduced-motion: reduce)');
const dPoe = v => { DC.p = v; $('#doca').style.setProperty('--dp', v); };
function dAbre(v, foco) {
  const g = $('#d-gav'), m = $('#d-mais'), d = $('#doca'); if (!g) { $('#view').inert = false; return; }
  dPoe(v ? 1 : 0); d.classList.toggle('ab', v); if (v) { d.classList.remove('enc'); dNovo(false); }
  g.inert = !v; $('#view').inert = v; m.setAttribute('aria-expanded', String(v));
  if (foco) (v ? g.querySelector('a,button') : m)?.focus();
}
function dNovo(v, foco) {
  const n = $('#d-novo'), b = $('#d-soma'); if (!n) return;
  if (v) fechaToast();   // o aviso com Desfazer cobriria as opções
  n.classList.toggle('on', v); n.inert = !v; b.setAttribute('aria-expanded', String(v));
  if (foco) (v ? n.querySelector('button') : b).focus();
}
// segue o dedo pela janela inteira, mesmo quando ele sai do menu
function rastro(el, ini, move, fim) {
  el.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary) return; ini(e);
    const c = new AbortController(), o = { signal: c.signal }, id = e.pointerId, f = ok => v => { if (v.pointerId === id) { c.abort(); fim(v, ok); } };
    addEventListener('pointermove', v => { if (v.pointerId === id && move(v) === false) c.abort(); }, o);
    addEventListener('pointerup', f(true), o); addEventListener('pointercancel', f(false), o);
  });
}
const dSoltou = () => { DC.engole = true; setTimeout(() => { DC.engole = false; }, 30); };
// puxar para cima abre a gaveta, empurrar para baixo fecha
function dPuxa(el) {
  let s;
  rastro(el, e => { s = { x: e.clientX, y: e.clientY, p: DC.p, on: false, u: 0, t: e.timeStamp, v: 0 }; }, e => {
    const dx = e.clientX - s.x, d = s.y - e.clientY;
    if (!s.on) {
      if (Math.hypot(dx, d) < 8) return;
      if (Math.abs(dx) > Math.abs(d) || (s.p < .5 ? d < 0 : d > 0)) return false;
      s.on = true; $('#doca').classList.add('arr'); dNovo(false);
    }
    const dt = e.timeStamp - s.t; if (dt > 0) s.v = (d - s.u) / dt; s.u = d; s.t = e.timeStamp;
    dPoe(Math.max(0, Math.min(1, s.p + d / 260)));
  }, (e, ok) => {
    if (!s.on) return; dSoltou(); const c = $('#doca'); c.classList.remove('arr'); void c.offsetWidth;
    dAbre(!ok ? s.p > .5 : s.v > .35 ? true : s.v < -.35 ? false : DC.p > .5);
  });
}
// deslizar pela cápsula: a bolha acompanha o dedo e a tela troca ao soltar
function dDesliza(P) {
  let s; const casas = () => [...P.querySelectorAll('a,button')];
  const onde = e => { const r = P.getBoundingClientRect(), k = casas().length; return Math.max(0, Math.min(k - 1, (e.clientX - r.left - 5) / ((r.width - 10) / k) - .5)); };
  rastro(P, e => { s = { x: e.clientX, y: e.clientY, on: false }; }, e => {
    const dx = Math.abs(e.clientX - s.x), dy = Math.abs(e.clientY - s.y);
    if (!s.on) { if (Math.hypot(dx, dy) < 8) return; if (dy > dx) return false; s.on = true; P.classList.add('risca'); dNovo(false); }
    const i = onde(e); P.style.setProperty('--di', i); casas().forEach((b, n) => b.classList.toggle('at', n === Math.round(i)));
  }, (e, ok) => {
    if (!s.on) return; dSoltou(); P.classList.remove('risca'); void P.offsetWidth;
    const b = casas()[Math.round(onde(e))]; dSinc();
    if (!ok) return;
    if (b.id === 'd-mais') dAbre(true); else if (b.dataset.act) setTimeout(() => b.click(), 40); else { dAbre(false); dVai(b.dataset.ir); }
  });
}
const dVai = k => { if (location.hash === '#' + k) scrollTo({ top: 0, behavior: menosMov.matches ? 'auto' : 'smooth' }); else location.hash = k; };
// marca a tela atual; quando ela está na gaveta, o "Mais" mostra o nome dela
function dSinc() {
  const r = DC.rota, i = DC.fixos.indexOf(r);
  document.querySelectorAll('#doca [data-ir]').forEach(b => { const on = b.dataset.ir === r; b.classList.toggle('at', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const m = $('#d-mais');
  if (m) { const nome = NAV().find(([k]) => k === r)?.[1]; m.innerHTML = i < 0 ? `${dic(r)}<span>${nome}</span>` : `${dic('mais')}<span>Mais</span>`; m.setAttribute('aria-label', i < 0 ? `${nome}, abrir mais telas` : 'Mais telas'); m.classList.toggle('at', i < 0); }
  $('#d-pil').style.setProperty('--di', i < 0 ? DC.fixos.length : i);
}
// o ícone escolhido se desenha e a bolha estica no caminho
const MOLA = 'cubic-bezier(.2,0,0,1)';
const estica = (bolha, forma) => bolha.animate([{ scale: '1 1' }, { scale: forma, offset: .35 }, { scale: '1 1' }], { duration: 400, easing: MOLA });
const desenha = q => document.querySelectorAll(q).forEach((x, n) => { x.setAttribute('pathLength', 1); x.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1, opacity: .2 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 1 }], { duration: 380, delay: n * 45, easing: MOLA, fill: 'backwards' }).onfinish = () => x.removeAttribute('pathLength'); });
function dAnima() {
  if (!noCelular.matches || menosMov.matches) return;
  estica($('.d-bolha'), '1.32 .8'); desenha('#d-pil .at svg > *');
  $('#view').animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 180, easing: 'ease-out' });
}
const boxVersao = () => `<div class="box" id="aj-versao"><h3 tabindex="-1">Versão do app</h3><p class="mut" style="margin-top:0">Você está na versão ${nVer(VERSAO)}. Para receber as novidades, toque em Atualizar. Não precisa instalar de novo.</p><div class="acts"><button class="btn" data-act="attapp">Atualizar o app</button></div></div>`;
function renderDoca(r) {
  const g = gestor(), nav = NAV(), varios = S.lista.length > 1, fixos = g ? ['painel', 'agenda', 'clientes'] : nav.map(([k]) => k);
  const assin = JSON.stringify([S.biz.id, S.papel, nav, varios, linkPublico()]), nova = assin !== DC.assin, trocou = DC.rota !== r;
  DC.rota = r; DC.fixos = fixos;
  if (nova) {
    DC.assin = assin; const nome = Object.fromEntries(nav), resto = nav.filter(([k]) => !fixos.includes(k));
    const casa = k => `<a href="#${k}" data-ir="${k}" draggable="false" aria-label="${nome[k]}">${dic(k)}<span>${nome[k]}</span></a>`;
    const troca = `data-act="trocarneg"`;
    $('#doca').innerHTML = `${g ? `<div class="d-veu"></div><div class="d-gav" id="d-gav" inert><div class="d-grade">${resto.map(([k, t], n) => `<a class="d-it" href="#${k}" data-ir="${k}" draggable="false" style="--dn:${n >> 1}">${dic(k)}${t}</a>`).join('')}<a class="d-it" href="${esc(linkPublico())}" target="_blank" rel="noopener" draggable="false" style="--dn:2">${dic('link')}Link de agendamento</a>${varios ? `<button type="button" class="d-it" ${troca} style="--dn:3">${dic('trocar')}Trocar de negócio</button>` : ''}<button type="button" class="d-it" data-act="attapp" style="--dn:3">${dic('recarrega')}Atualizar o app</button></div></div>
    <div class="d-novo" id="d-novo" inert><button type="button" class="d-it" data-act="novo">${dic('agenda')}Novo agendamento</button><button type="button" class="d-it" data-act="balcao">${dic('comanda')}Nova comanda</button><button type="button" class="d-it" data-act="fecharag">${dic('fechar')}Fechar horário</button></div>` : ''}
    <div class="d-barra"><div class="d-pil${g ? '' : ' solo'}" id="d-pil" style="--dk:${fixos.length + (g || varios ? 1 : 0)}"><div class="d-bolha"></div>${fixos.map(casa).join('')}${g ? '<button type="button" id="d-mais" aria-expanded="false" aria-controls="d-gav"></button>' : varios ? `<button type="button" ${troca} aria-label="Trocar de negócio">${dic('trocar')}<span>Trocar</span></button>` : ''}</div>${g ? `<button type="button" class="d-soma" id="d-soma" aria-expanded="false" aria-controls="d-novo" aria-label="Criar">${dic('soma')}</button>` : ''}</div>`;
    dDesliza($('#d-pil')); if (g) { dPuxa($('#d-pil')); dPuxa($('#d-gav')); }
  }
  if (nova || trocou) { dAbre(false); dNovo(false); $('#doca').classList.remove('enc'); }
  dSinc(); if (trocou && !nova) dAnima();
}
$('#doca').addEventListener('dragstart', e => e.preventDefault());
$('#doca').addEventListener('click', e => { if (DC.engole) { e.preventDefault(); e.stopPropagation(); } }, true);
$('#doca').addEventListener('click', e => {
  if (e.target.closest('.d-veu')) return dAbre(false);
  const b = e.target.closest('a,button'); if (!b) return; const tecla = e.detail === 0;
  if (b.id === 'd-mais') dAbre(DC.p < .5, tecla);
  else if (b.id === 'd-soma') { const v = b.getAttribute('aria-expanded') !== 'true'; if (DC.p > .5) dAbre(false); dNovo(v, tecla); }
  else {
    // a janela que abrir devolve o foco para o botão que continua na tela
    if (b.closest('#d-novo')) $('#d-soma').focus({ preventScroll: true }); else if (b.closest('#d-gav') && b.dataset.act) $('#d-mais').focus({ preventScroll: true });
    if ($('#d-gav')) dAbre(false); dNovo(false);
    if (b.dataset.ir && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); dVai(b.dataset.ir); }
  }
});
document.addEventListener('pointerdown', e => { if ($('#d-novo.on') && !e.target.closest('#d-novo,#d-soma')) dNovo(false); });
addEventListener('keydown', e => { if (e.key !== 'Escape' || !$('#modal').hidden) return; if (DC.p > .5) dAbre(false, true); else if ($('#d-novo.on')) dNovo(false, true); });
noCelular.addEventListener('change', () => { if ($('#d-gav')) dAbre(false); dNovo(false); });
// ao rolar para baixo a cápsula encolhe; para cima, volta
addEventListener('scroll', () => {
  const y = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight)); if (Math.abs(y - DC.y) < 8) return;
  if (DC.p === 0) $('#doca').classList.toggle('enc', y > DC.y && y > 40); DC.y = y;
}, { passive: true });

/* ================= cápsula lateral: menu do computador =================
   Irmã da cápsula do celular. Também fica montada entre as telas, para a bolha poder deslizar. */
const LAT = { assin: '', rota: '' };
function sFecha(foco) {
  document.querySelectorAll('#side .s-pop.on').forEach(p => { p.classList.remove('on'); p.inert = true; const b = p.previousElementSibling; b.setAttribute('aria-expanded', 'false'); if (foco) b.focus(); });
}
function renderSide(r) {
  const g = gestor(), nav = NAV(), varios = S.lista.length > 1, { nome, logo } = S.biz;
  const assin = JSON.stringify([S.biz.id, nome, logo, S.papel, nav, varios, linkPublico(), g && plano().nome, !!S.ass?.assinatura]), nova = assin !== LAT.assin, trocou = LAT.rota !== r;
  LAT.rota = r;
  if (nova) {
    LAT.assin = assin;
    $('#side').innerHTML = `<div class="s-anc"><button type="button" class="s-neg" aria-expanded="false" aria-controls="s-conta" aria-label="${esc(nome)}, opções da conta">${logo ? `<img src="${esc(logo)}" alt="">` : `<span class="mono" aria-hidden="true">${esc((nome || '?').trim().charAt(0).toUpperCase())}</span>`}<b>${esc(nome)}</b>${dic('seta')}</button>
    <div class="s-pop" id="s-conta" inert><p>${g ? `${seg().nome}${S.ass && !S.ass.assinatura ? '' : `, plano ${plano().nome}`}` : PAPEL[S.papel]}</p>${varios ? `<button type="button" class="s-op" data-act="trocarneg">${dic('trocar')}Trocar de negócio</button>` : ''}<button type="button" class="s-op" data-act="attapp">${dic('recarrega')}Atualizar o app</button><button type="button" class="s-op" data-act="sair">${dic('sair')}Sair</button><a class="feito" href="#inicio">feito com agenda<em>í</em></a></div></div>
    ${g ? `<div class="s-anc"><button type="button" class="s-criar" aria-expanded="false" aria-controls="s-novo">${dic('soma')}Criar</button><div class="s-pop" id="s-novo" inert><button type="button" class="s-op" data-act="novo">${dic('agenda')}Novo agendamento</button><button type="button" class="s-op" data-act="balcao">${dic('comanda')}Nova comanda</button><button type="button" class="s-op" data-act="fecharag">${dic('fechar')}Fechar horário</button></div></div>` : ''}
    <nav class="s-pil" aria-label="Telas"><div class="s-bolha"></div>${nav.map(([k, t]) => `<a href="#${k}" data-ir="${k}">${dic(k)}<span>${t}</span></a>`).join('')}</nav>
    ${g ? `<a class="s-link" href="${esc(linkPublico())}" target="_blank" rel="noopener">${dic('link')}Link de agendamento</a>` : ''}`;
  }
  if (nova || trocou) sFecha();
  document.querySelectorAll('#side [data-ir]').forEach(b => { if (b.dataset.ir === r) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#side .s-pil').style.setProperty('--si', nav.findIndex(([k]) => k === r));
  if (trocou && !nova && !noCelular.matches && !menosMov.matches) { estica($('.s-bolha'), '.94 1.22'); desenha('#side [aria-current] svg > *'); }
}
$('#side').addEventListener('click', e => {
  const b = e.target.closest('a,button'); if (!b) return;
  if (b.matches('.s-neg,.s-criar')) {
    const abre = b.getAttribute('aria-expanded') !== 'true', p = b.nextElementSibling; sFecha(); if (!abre) return;
    p.inert = false; p.classList.add('on'); b.setAttribute('aria-expanded', 'true');
    if (e.detail === 0) p.querySelector('button').focus();
  } else {
    // a janela que abrir devolve o foco para o botão que continua na tela
    if (b.closest('.s-pop') && b.dataset.act) b.closest('.s-anc').firstElementChild.focus({ preventScroll: true });
    sFecha();
  }
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('#side .s-anc')) sFecha(); });
$('#side').addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('#side .s-anc')) sFecha(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').hidden) sFecha(true); });
noCelular.addEventListener('change', () => sFecha());

const ICO = {
  esq: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  dir: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>',
  atualizar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>'
};
const head = (t, extra = '') => `<div class="vh"><h1 tabindex="-1">${t}</h1>${extra}</div>`;

function vPainel() {
  const t = today(), m = t.slice(0, 7), f = fin(m), hj = S.ags.filter(a => a.data === t && a.status !== 'cancelado');
  const prox = S.ags.filter(a => a.status === 'marcado' && (a.data > t || (a.data === t && tm(a.hora) >= nowMin() - 30))).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)).slice(0, 7);
  const mm = t.slice(5, 7), aniv = S.clientes.filter(c => c.nasc && c.nasc.slice(5, 7) === mm).sort((a, b) => a.nasc.slice(8).localeCompare(b.nasc.slice(8)));
  const pct = Math.min(100, Math.round(f.rec / (S.meta || 1) * 100));
  const dias = Math.ceil((parse(S.biz.teste) - parse(t)) / 864e5);
  const vazio = !S.ags.length;
  const ld = proxDiaAberto(), pl = pendLemb(ld), plHoje = pendLemb(t).filter(a => tm(a.hora) > nowMin());
  const caixaLemb = (pl.length || plHoje.length) ? `<div class="banner lemb"><span><b>Lembretes:</b> ${pl.length ? `${pl.length} ${pl.length > 1 ? 'clientes' : 'cliente'} de ${quando(ld)} ainda sem lembrete` : ''}${pl.length && plHoje.length ? ' e ' : ''}${plHoje.length ? `${plHoje.length} de hoje` : ''}. Leva um toque cada.</span><a class="btn s" href="#lembretes">Enviar agora</a></div>` : '';
  const D = dash();
  const delta = (x, y) => { if (!y) return x ? '<small class="up">primeiro mês com dados</small>' : ''; const d = Math.round((x - y) / y * 100); return `<small class="${d >= 0 ? 'up' : 'down'}" title="Comparado com os dias 1 a ${D.diaHoje} de ${MES[D.mesAnt]}">${d >= 0 ? ICON.up : ICON.down} ${Math.abs(d)}% vs 1–${D.diaHoje} ${MES[D.mesAnt].slice(0, 3)}</small>`; };
  const curto = v => v >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl(v);
  const colunas = (vals, labels, hi, fmtv, parcial = -1) => { const mx = Math.max(1, ...vals), top = vals.indexOf(Math.max(...vals)); return `<div class="vb">${vals.map((v, i) => `<div class="c"><i class="${i === hi ? 'hi' : ''} ${i === parcial ? 'parcial' : ''}" style="height:${Math.max(v ? 3 : 0, v / mx * 100)}%" tabindex="0" data-tip="${labels[i]}: ${fmtv(v)}" aria-label="${labels[i]}: ${fmtv(v)}">${(i === top || i === hi) && v ? `<em>${curto(v)}</em>` : ''}</i><span>${labels[i]}</span></div>`).join('')}</div>`; };
  const semDados = '<p class="mut" style="margin:0">Aparece assim que houver atendimentos concluídos.</p>';
  return head(`Olá, ${esc(S.biz.nome)}`, `<div class="ctl"><button class="btn" data-act="balcao">Nova comanda</button><button class="btn p" data-act="novo">Novo agendamento</button></div>`) +
    (S.ass ? avisoAss() : S.biz.status === 'teste' && dono() ? `<div class="banner"><span>${dias > 0 ? `Teste grátis do plano ${plano().nome}: faltam ${dias} dias.` : 'Seu teste grátis terminou.'}</span><a class="btn s" href="#ajustes">Ver planos</a></div>` : '') +
    caixaLemb + boxSinais() + boxAbertas() + (vazio ? `<div class="box"><h3>Primeiros passos</h3><p style="margin:0">1. Confira seus <a href="#servicos">serviços e preços</a>. 2. Cadastre sua <a href="#equipe">equipe</a>. 3. Envie seu <a href="${esc(linkPublico())}" target="_blank" rel="noopener">link de agendamento</a> aos ${seg().cli.toLowerCase()}s. Os números abaixo se preenchem sozinhos conforme você marca os atendimentos como concluídos.</p></div>` : '') +
    `<h2 class="sec">Seu ${MES[+mm - 1]} até hoje</h2>
  <div class="kpis">
   <div class="kpi"><span>Faturamento</span><b>${brl(D.rec)}</b>${delta(D.rec, D.recAnt)}<div class="meter" title="Meta ${brl(S.meta)}"><i style="width:${pct}%"></i></div><small>${S.meta ? `${pct}% da meta de ${brl(S.meta)}` : '<a href="#financeiro">Definir meta do mês</a>'}</small></div>
   <div class="kpi"><span>Ticket médio</span><b>${brl(D.ticket)}</b>${delta(D.ticket, D.ticketAnt)}<small>quanto cada atendimento rende</small></div>
   <div class="kpi"><span>Atendimentos</span><b>${D.n}</b>${delta(D.n, D.nAnt)}<small>${D.cliNovos} ${seg().cli.toLowerCase()}${D.cliNovos === 1 ? '' : 's'} novo${D.cliNovos === 1 ? '' : 's'} · ${D.cliVoltaram} voltaram</small></div>
   <div class="kpi"><span>Lucro do mês</span><b style="color:${f.lucro < 0 ? 'var(--red)' : 'inherit'}">${brl(f.lucro)}</b><small>faturamento menos despesas e comissões</small></div>
  </div>
  <div class="kpis">
   <div class="kpi"><span>Previsão para o mês</span><b>${brl(D.projecao)}</b><small>${brl(D.previsto)} já marcados até dia ${D.ultimoDia}</small></div>
   <div class="kpi"><span>A receber</span><b style="color:${D.aReceber ? 'var(--red)' : 'inherit'}">${brl(D.aReceber)}</b><small>${D.aReceberN ? `${D.aReceberN} atendimento${D.aReceberN > 1 ? 's' : ''} ou multa${D.aReceberN > 1 ? 's' : ''} sem pagamento` : 'nada pendente'}</small></div>
   <div class="kpi"><span>Ocupação da agenda</span><b>${D.ocup}%</b><div class="meter"><i style="width:${Math.min(100, D.ocup)}%;background:var(--sl)"></i></div><small>das horas disponíveis no mês</small></div>
   <div class="kpi"><span>Faltas</span><b>${f.faltas}</b><small>${D.perdido ? `${brl(D.perdido)} deixaram de entrar` : 'nenhum prejuízo com faltas'}</small></div>
  </div>
  ${D.dicas.length ? `<div class="box dicas"><h3>O que os números dizem</h3>${D.dicas.map(t => `<p>${t}</p>`).join('')}</div>` : ''}
  <div class="cols"><div class="box"><h3>Faturamento dos últimos 6 meses</h3>${D.m6.some(x => x.v) ? colunas(D.m6.map(x => x.v), D.m6.map(x => x.l), -1, brl, 5) + '<p class="mut nota">A barra clara é o mês atual, que ainda não terminou.</p>' : semDados}</div>
  <div class="box"><h3>Dias mais fortes</h3>${D.dow.some(v => v) ? colunas(D.dow, DOW, D.dow.indexOf(Math.max(...D.dow)), brl) + '<p class="mut nota">Faturamento por dia da semana nos últimos 90 dias.</p>' : semDados}</div></div>
  <div class="cols"><div class="box"><h3>Próximos atendimentos <a class="btn s" href="#agenda">Abrir agenda</a></h3>${prox.length ? prox.map(rowAg).join('') : '<p class="mut">Nenhum horário marcado. Compartilhe seu link de agendamento.</p>'}</div>
  <div class="box"><h3>Chame de volta</h3>${D.hv ? `<div class="banner lemb" style="margin:0 0 12px"><span><b>${D.hv}</b> ${D.hv > 1 ? `${seg().cli.toLowerCase()}s estão` : `${seg().cli.toLowerCase()} está`} no prazo de retorno do serviço.</span><button class="btn s" data-act="veravoltar">Ver lista</button></div>` : ''}<p class="mut" style="margin-top:0;font-size:14px">${seg().cli}s que não aparecem há mais de ${D.diasSumido} dias e não têm horário marcado${S.servicos.some(s => s.ret) ? ' (quem fez serviço com prazo de retorno aparece em Hora de voltar)' : ''}.</p>${D.sumidos.length ? D.sumidos.map(x => `<div class="row"><div class="g"><b>${esc(x.c.nome)}</b><small>última visita ${dBR(x.ult)}/${x.ult.slice(2, 4)} · ${brl(x.tot)} no total</small></div>${x.c.tel ? `<a class="btn s" target="_blank" rel="noopener" href="${wa(x.c.tel, `Oi, ${x.c.nome.split(' ')[0]}! Sentimos sua falta aqui em ${S.biz.nome}. Que tal marcar um horário? É só escolher por aqui: ${linkPublico()}`)}">Chamar</a>` : ''}</div>`).join('') : '<p class="mut">Ninguém sumido por enquanto.</p>'}${D.retornoBase ? `<p class="mut nota">${D.retornoPct}% dos ${seg().cli.toLowerCase()}s novos dos últimos meses voltaram uma segunda vez (${D.retornoSim} de ${D.retornoBase}).</p>` : ''}</div></div>
  <div class="cols"><div class="box"><h3>Serviços que mais faturam no mês</h3>${D.porS.length ? `<div class="bars">${D.porS.map(x => `<div class="br"><span>${esc(x.s.nome)}</span><div><i style="width:${x.v / D.porS[0].v * 100}%"></i></div><b>${brl(x.v)}</b></div>`).join('')}</div>` : semDados}</div>
  ${S.equipe.length > 1 ? `<div class="box"><h3>Equipe no mês</h3><div class="bars">${D.porP.map(x => `<div class="br"><span>${esc(x.p.nome)}</span><div><i style="width:${D.porP[0].v ? x.v / D.porP[0].v * 100 : 0}%"></i></div><b>${brl(x.v)}</b></div>`).join('')}</div><p class="mut nota">Atendimentos concluídos e pagos. Comissões na tela <a href="#equipe">Equipe</a>.</p></div>` : `<div class="box"><h3>Aniversariantes de ${MES[+mm - 1]}</h3>${aniv.length ? aniv.map(c => `<div class="row"><div class="g"><b>${esc(c.nome)}</b><small>dia ${c.nasc.slice(8)}</small></div>${digits(c.tel).length >= 10 ? `<button class="btn s" data-act="aniv" data-id="${c.id}">Parabenizar</button>` : ''}</div>`).join('') : '<p class="mut">Ninguém faz aniversário este mês.</p>'}</div>`}</div>
  <div class="cols">${S.equipe.length > 1 ? `<div class="box"><h3>Aniversariantes de ${MES[+mm - 1]}</h3>${aniv.length ? aniv.map(c => `<div class="row"><div class="g"><b>${esc(c.nome)}</b><small>dia ${c.nasc.slice(8)}</small></div>${digits(c.tel).length >= 10 ? `<button class="btn s" data-act="aniv" data-id="${c.id}">Parabenizar</button>` : ''}</div>`).join('') : '<p class="mut">Ninguém faz aniversário este mês.</p>'}</div>` : ''}
  <div class="box"><h3>Seu link de agendamento</h3><p class="mut" style="margin-top:0;overflow-wrap:anywhere">${esc(linkPublico())}</p><div class="acts"><a class="btn p s" href="${esc(linkPublico())}" target="_blank" rel="noopener">Abrir</a><button class="btn s" data-act="copylink">Copiar link</button></div></div></div>`;
}

/* ================= números do painel ================= */
function dash() {
  const t = today(), m = t.slice(0, 7), dia = +t.slice(8), [y, mo] = m.split('-').map(Number);
  const dAnt = new Date(y, mo - 2, 1), mAnt = ymd(dAnt).slice(0, 7), fimAnt = Math.min(dia, new Date(y, mo - 1, 0).getDate());
  const entre = (a, de, ate) => a.data >= de && a.data <= ate;
  const pagos = (de, ate) => S.ags.filter(a => entre(a, de, ate) && a.status === 'concluido' && a.pago);
  const multas = (de, ate) => S.ags.filter(a => entre(a, de, ate) && a.status === 'falta' && a.multaPaga).reduce((s, a) => s + (+a.multa || 0), 0);
  const sinais = (de, ate) => S.ags.filter(a => entre(a, de, ate)).reduce((s, a) => s + sinFicou(a), 0);
  const soma = l => l.reduce((s, a) => s + val(a), 0);
  const ini = m + '-01', iniA = mAnt + '-01', fimA = `${mAnt}-${pad(fimAnt)}`;
  const pg = pagos(ini, t), pgA = pagos(iniA, fimA);
  const rec = soma(pg) + multas(ini, t) + sinais(ini, t), recAnt = soma(pgA) + multas(iniA, fimA) + sinais(iniA, fimA);
  const ticket = pg.length ? soma(pg) / pg.length : 0, ticketAnt = pgA.length ? soma(pgA) / pgA.length : 0;
  // previsão: marcados de agora até o fim do mês
  const ultimoDia = new Date(y, mo, 0).getDate(), fimMes = `${m}-${pad(ultimoDia)}`, agora = nowMin();
  const futuros = S.ags.filter(a => a.status === 'marcado' && a.data <= fimMes && (a.data > t || (a.data === t && tm(a.hora) >= agora)));
  const previsto = soma(futuros);
  // a receber
  const devendo = S.ags.filter(a => (a.status === 'concluido' && !a.pago) || (a.status === 'falta' && a.multa > 0 && !a.multaPaga));
  const aReceber = devendo.reduce((s, a) => s + (a.status === 'falta' ? +a.multa : saldo(a)), 0);
  // ocupação: minutos ocupados / minutos abertos (dias de atendimento até hoje)
  let aberto = 0; const porDia = tm(S.biz.fecha) - tm(S.biz.abre);
  for (let d = 1; d <= dia; d++) if (S.biz.dias.includes(new Date(y, mo - 1, d).getDay())) aberto += porDia;
  aberto *= Math.max(1, S.equipe.length);
  const ocupados = S.ags.filter(a => entre(a, ini, t) && a.status !== 'cancelado').reduce((s, a) => s + durDe(a), 0);
  aberto = Math.max(0, aberto - minFechados(ini, t));   // hora de curso ou fechada não conta como agenda vazia
  const ocup = aberto ? Math.min(100, Math.round(ocupados / aberto * 100)) : 0;
  const perdido = S.ags.filter(a => entre(a, ini, t) && a.status === 'falta').reduce((s, a) => s + Math.max(0, val(a) - (a.multaPaga ? +a.multa || 0 : 0) - sinFicou(a)), 0);
  // primeira visita de cada cliente
  const concl = S.ags.filter(a => a.status === 'concluido').sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  const primeira = {}; for (const a of concl) primeira[a.cli] ||= a.data;
  const noMes = [...new Set(concl.filter(a => entre(a, ini, t)).map(a => a.cli))];
  const cliNovos = noMes.filter(c => primeira[c] >= ini).length, cliVoltaram = noMes.length - cliNovos;
  // retorno: quem veio pela primeira vez entre 90 e 30 dias atrás voltou?
  const d90 = addD(t, -90), d30 = addD(t, -30);
  const base = Object.entries(primeira).filter(([, d]) => d >= d90 && d <= d30).map(([c]) => c);
  const voltou = base.filter(c => S.ags.some(a => a.cli === c && a.data > primeira[c] && (a.status === 'concluido' || a.status === 'marcado')));
  // clientes sumidos
  const diasSumido = 45, corte = addD(t, -diasSumido);
  const sumidos = S.clientes.map(c => { const st = cliStats(c); return { c, ult: st.ult, tot: st.tot }; })
    .filter(x => x.ult && x.ult < corte && !ultRet(x.c) && !S.ags.some(a => a.cli === x.c.id && a.status === 'marcado' && a.data >= t))
    .sort((a, b) => b.tot - a.tot).slice(0, 5);
  // 6 meses e dias da semana
  const m6 = Array.from({ length: 6 }, (_, i) => { const d = new Date(y, mo - 6 + i, 1), k = ymd(d).slice(0, 7), fim = `${k}-${pad(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())}`; return { l: MES[d.getMonth()].slice(0, 3), v: soma(pagos(k + '-01', fim)) + multas(k + '-01', fim) }; });
  const dow = [0, 0, 0, 0, 0, 0, 0]; for (const a of pagos(d90, t)) dow[parse(a.data).getDay()] += val(a);
  const porS = S.servicos.map(s => ({ s, v: pg.reduce((t, a) => t + valSrv(a, s.id), 0), n: pg.filter(a => temSrv(a, s.id)).length })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 6);
  const porP = S.equipe.map(p => ({ p, v: soma(pg.filter(a => a.pro === p.id)) })).sort((a, b) => b.v - a.v);
  // frases automáticas
  const dicas = [], abertos = DOW.map((_, i) => i).filter(i => S.biz.dias.includes(i));
  if (recAnt && rec) { const d = Math.round((rec - recAnt) / recAnt * 100); if (Math.abs(d) >= 10) dicas.push(d > 0 ? `Você está faturando <b>${d}% a mais</b> que no mesmo período de ${MES[dAnt.getMonth()]}.` : `O faturamento está <b>${-d}% abaixo</b> do mesmo período de ${MES[dAnt.getMonth()]}. Vale chamar de volta quem sumiu e divulgar seu link.`); }
  const dowAb = abertos.filter(i => dow[i] > 0);
  if (dowAb.length >= 3) { const mx = dowAb.reduce((a, b) => dow[a] >= dow[b] ? a : b), mn = dowAb.reduce((a, b) => dow[a] <= dow[b] ? a : b); if (dow[mx] >= dow[mn] * 2) dicas.push(`<b>${DOW[mx]}</b> rende ${Math.round(dow[mx] / dow[mn])}x mais que <b>${DOW[mn]}</b>. Uma promoção no dia mais fraco pode encher a agenda.`); }
  if (base.length >= 3) dicas.push(`${Math.round(voltou.length / base.length * 100)}% dos ${seg().cli.toLowerCase()}s novos voltaram uma segunda vez.${voltou.length / base.length < .5 ? ' Uma mensagem alguns dias depois do primeiro atendimento ajuda a trazer de volta.' : ''}`);
  if (sumidos.length) dicas.push(`<b>${sumidos.length} ${seg().cli.toLowerCase()}${sumidos.length > 1 ? 's' : ''}</b> que já gastaram ${brl(sumidos.reduce((s, x) => s + x.tot, 0))} com você não aparece${sumidos.length > 1 ? 'm' : ''} há mais de ${diasSumido} dias. Veja em "Chame de volta".`);
  if (aReceber > 0) dicas.push(`Tem <b>${brl(aReceber)}</b> de atendimentos ou multas sem pagamento registrado.`);
  if (ocup && ocup < 50 && dia >= 7) dicas.push(`A agenda está ${ocup}% ocupada: há espaço para mais ${seg().cli.toLowerCase()}s. Compartilhe seu link no Instagram e no WhatsApp.`);
  return { diaHoje: dia, rec, recAnt, ticket, ticketAnt, n: pg.length, nAnt: pgA.length, mesAnt: dAnt.getMonth(), previsto, projecao: rec + previsto, ultimoDia, aReceber, aReceberN: devendo.length, ocup, perdido, cliNovos, cliVoltaram, retornoBase: base.length, retornoSim: voltou.length, retornoPct: base.length ? Math.round(voltou.length / base.length * 100) : 0, sumidos, diasSumido, hv: horaDeVoltar().filter(x => !x.avisado).length, m6, dow, porS, porP, dicas: dicas.slice(0, 4) };
}
function rowAg(a) {
  const c = byId('clientes', a.cli), s = byId('servicos', a.srv), p = byId('equipe', a.pro);
  return `<div class="row"><span class="t">${a.data === today() ? a.hora : dBR(a.data) + '<br>' + a.hora}</span><div class="g"><b>${esc(c?.nome)}</b><small>${esc(s?.nome)} · ${esc(p?.nome)}${a.origem === 'link' ? ' · pelo link' : ''}</small></div>${chipLemb(a)}${btnLemb(a)}</div>`;
}
const txtSinal = a => !a.sinal ? '' : sinPend(a) ? ` · sinal de ${brl(a.sinal)}${a.sinAv ? ' para conferir' : a.sinAte ? ` até ${ateTxt(a.sinAte)}` : ''}` : a.sinDev ? ` · sinal de ${brl(a.sinal)} devolvido` : sinFicou(a) ? ` · sinal de ${brl(a.sinal)} ficou com você` : sinRec(a) && !a.pago ? ` · sinal de ${brl(a.sinal)} pago` : '';
// o que o funcionário mudou na comanda (só o administrador recebe este registro)
const txtEquipe = a => { const l = a.log || [], v = l.filter(x => x.valor_de != null), f = a.pago && l.at(-1)?.fechou && l.at(-1); return (v.length && r2(v[0].valor_de) !== r2(a.valor) ? ` · valor era ${brl(v[0].valor_de)}, mudado por ${esc(v.at(-1).por.split(' ')[0])}` : '') + (f ? ` · comanda fechada por ${esc(f.por.split(' ')[0])}` : ''); };
const logTxt = x => [x.servico_de && `trocou ${esc(x.servico_de)} por ${esc(x.servico)}`, x.valor_de != null && `mudou o valor de ${brl(x.valor_de)} para ${brl(x.valor)}`, x.desconto_de != null && `desconto de ${brl(x.desconto_de)} para ${brl(x.desconto)}`, x.itens && 'mudou os itens', x.sinal_de != null && `sinal de ${brl(x.sinal_de)} para ${brl(x.sinal)}`, x.recebeu && `recebeu ${brl(x.recebeu)}`, x.fechou && 'fechou a comanda'].filter(Boolean).join(', ');
const boxLog = a => !gestor() || !a.log?.length ? '' : `<h3 style="margin-top:16px">O que a equipe fez nesta comanda</h3>${[...a.log].reverse().map(x => { const q = local(x.em), t = logTxt(x); return `<div class="row"><div class="g"><b>${esc(x.por)}</b><small>${dBR(q.data)} às ${q.hora} · ${t}</small></div></div>`; }).join('')}`;
const bloqDia = b => b.de === b.ate ? dBR(b.de) : `${dBR(b.de)} a ${dBR(b.ate)}`, bloqHora = b => b.ini ? `${b.ini} às ${b.fim}` : 'o dia todo';
const bloqQuem = b => !b.pro ? 'toda a equipe' : byId('equipe', b.pro)?.nome || '';
function bloqCard(x) {
  const b = byId('bloqs', x.bloq), por = gestor() ? (b.por && b.por !== byId('equipe', S.meuPro)?.nome && b.por !== 'Administrador' ? `fechado por ${b.por.split(' ')[0]}` : '') : b.abre ? '' : 'fechado pelo administrador';
  const inf = [b.motivo, !b.pro && S.equipe.length > 1 ? 'toda a equipe' : '', b.de !== b.ate ? bloqDia(b) : '', por].filter(Boolean).join(' · ');
  return `<div class="ag curso"><div class="h"><b>${b.ini ? bloqHora(b) : 'O dia todo'}</b><span class="chip">Fechado</span></div>${inf ? `<div class="mut" style="font-size:14px">${esc(inf)}</div>` : ''}${b.abre && b.ate >= today() ? `<div class="acts"><button class="btn s" data-act="abrirag" data-id="${b.id}">Abrir agenda</button></div>` : ''}</div>`;
}
const cursoCard = x => x.bloq ? bloqCard(x) : `<div class="ag curso"><div class="h"><b>${x.hora} às ${hm(tm(x.hora) + x.dur)}</b><span class="chip">Curso</span></div><div class="mut" style="font-size:14px">${esc(x.nome)} · agenda fechada</div>${x.curso ? `<div class="acts"><button class="btn s" data-act="curso" data-id="${x.curso}">Ver curso</button><button class="btn s" data-act="editacurso" data-id="${x.curso}">Editar</button></div>` : ''}</div>`;
function agCard(a) {
  const c = byId('clientes', a.cli), avul = (a.itens || []).length - extrasDe(a).length;
  const mudaSin = (gestor() ? sinRec(a) && a.status === 'marcado' : a.sinEdita) ? `<button class="btn s" data-act="sinal" data-id="${a.id}">Mudar sinal</button>` : '', mudaHora = a.horaEdita ? `<button class="btn s" data-act="hora" data-id="${a.id}">Mudar horário</button>` : '';
  if (!gestor()) return `<div class="ag ${a.status}"><div class="h"><b>${a.hora} · ${esc(c?.nome)}</b>${a.cmd && aberta(a) ? '<span class="chip marcado">Comanda aberta</span>' : `<span class="chip ${a.status}">${ST[a.status]}</span>`}</div><div class="mut" style="font-size:14px">${esc(nomesSrv(a))} · ${durDe(a)} min${a.origem === 'link' ? ' · pelo link' : ''}${a.sinal && a.status !== 'cancelado' ? ` · sinal ${brl(a.sinal)} ${{ recebido: 'pago', devolvido: 'devolvido', avisado: 'em conferência' }[a.sinSit] || 'ainda não pago'}` : ''}</div>${a.status === 'marcado' ? `<div class="acts"><button class="btn s" data-act="marcar" data-id="${a.id}:concluido">Concluir</button><button class="btn s" data-act="marcar" data-id="${a.id}:falta">Faltou</button>${mudaHora}${mudaSin}</div>` : a.cmd ? `<div class="acts"><button class="btn s${aberta(a) ? ' p' : ''}" data-act="comanda" data-id="${a.id}">${aberta(a) ? 'Fechar comanda' : 'Ver comanda'}</button></div>` : a.desfaz ? `<div class="acts"><button class="btn s" data-act="marcar" data-id="${a.id}:marcado">Desfazer</button>${mudaHora}${mudaSin}</div>` : mudaHora || mudaSin ? `<div class="acts">${mudaHora}${mudaSin}</div>` : ''}</div>`;
  const act = sinPend(a) ? `<button class="btn s p" data-act="sinal" data-id="${a.id}">Conferir sinal</button>${temTel(a) && cobraSin(a) ? `<button class="btn s" data-act="cobrasinal" data-id="${a.id}">Pedir o sinal</button>` : ''}${a.data <= today() ? `<button class="btn s" data-act="done" data-id="${a.id}">Concluir</button><button class="btn s" data-act="falta" data-id="${a.id}">Faltou</button>` : ''}<button class="btn s" data-act="edit" data-id="${a.id}">Editar</button><button class="btn s" data-act="cancel" data-id="${a.id}">Cancelar</button>`
    : sinVenceu(a) ? `<button class="btn s" data-act="sinal" data-id="${a.id}">Recebi o sinal</button><button class="btn s" data-act="reabrir" data-id="${a.id}">Desfazer</button>`
    : a.status === 'marcado' ? `<button class="btn s" data-act="done" data-id="${a.id}">Concluir</button><button class="btn s" data-act="falta" data-id="${a.id}">Faltou</button>${btnLemb(a)}${a.lemb && !a.conf ? `<button class="btn s" data-act="conf" data-id="${a.id}">Confirmou</button>` : ''}<button class="btn s" data-act="edit" data-id="${a.id}">Editar</button>${mudaSin}<button class="btn s" data-act="cancel" data-id="${a.id}">Cancelar</button>`
    : a.status === 'falta' && a.multa > 0 && !a.multaPaga ? `<button class="btn s" data-act="multapaga" data-id="${a.id}">Multa de ${brl(a.multa)} paga</button>` : aberta(a) ? `<button class="btn s p" data-act="comanda" data-id="${a.id}">Fechar comanda</button><button class="btn s" data-act="reabrir" data-id="${a.id}">Desfazer</button>` : a.status === 'concluido' ? `<button class="btn s" data-act="comanda" data-id="${a.id}">Ver comanda</button><button class="btn s" data-act="reabrir" data-id="${a.id}">Desfazer</button>` : `<button class="btn s" data-act="reabrir" data-id="${a.id}">Desfazer</button>`;
  return `<div class="ag ${a.status}"><div class="h"><b>${a.hora} · ${esc(c?.nome)}</b><span>${a.status === 'marcado' ? chipLemb(a) : ''} ${sinPend(a) ? `<span class="chip marcado">${a.sinAv ? 'Disse que pagou' : 'Aguardando sinal'}</span>` : sinVenceu(a) ? '<span class="chip cancelado">Sinal não pago</span>' : aberta(a) ? '<span class="chip marcado">Comanda aberta</span>' : `<span class="chip ${a.status}">${ST[a.status]}</span>`}</span></div><div class="mut" style="font-size:14px">${esc(nomesSrv(a) || 'Serviço removido')}${avul ? ` + ${avul} ite${avul > 1 ? 'ns' : 'm'}` : ''} · ${durDe(a)} min · ${brl(val(a))}${aberta(a) && pagoV(a) ? ` · falta ${brl(saldo(a))}` : ''}${txtSinal(a)}${a.horaPor && a.status !== 'cancelado' && a.horaPor !== (byId('equipe', S.meuPro)?.nome || 'Administrador') ? ` · horário mudado por ${esc(a.horaPor.split(' ')[0])}` : ''}${a.marcPor ? ` · ${a.origem === 'balcao' ? 'aberta' : 'marcado'} por ${esc(a.marcPor.split(' ')[0])}` : ''}${txtEquipe(a)}${a.origem === 'link' ? ' · pelo link' : a.origem === 'balcao' ? ' · sem horário marcado' : ''}${a.status === 'falta' && a.multa ? ` · multa ${brl(a.multa)}${a.multaPaga ? ' paga' : ' pendente'}` : ''}</div><div class="acts">${act}</div></div>`;
}
document.addEventListener('toggle', e => { if (e.target.matches?.('details.abertas')) ui[e.target.dataset.k || 'abertas'] = e.target.open; }, true);
// horários guardados que ainda dependem do sinal; quem avisou que pagou vem primeiro
function boxSinais() {
  const l = S.ags.filter(sinPend).sort((a, b) => (!a.sinAv - !b.sinAv) || (a.data + a.hora).localeCompare(b.data + b.hora)), av = l.filter(a => a.sinAv).length;
  if (!l.length) return '';
  return `<details class="box abertas" data-k="sinais"${ui.sinais ?? !!av ? ' open' : ''}><summary><span class="ab-t"><b>${l.length === 1 ? '1 horário aguardando sinal' : l.length + ' horários aguardando sinal'}</b>${av ? `<span class="mut">${av === 1 ? '1 pessoa disse que pagou' : av + ' pessoas disseram que pagaram'}</span>` : ''}</span><span class="ab-ver">Ver</span></summary>${l.slice(0, 8).map(a => `<div class="row"><span class="t">${a.data === today() ? a.hora : dBR(a.data)}</span><div class="g"><b>${esc(byId('clientes', a.cli)?.nome)}</b><small>${esc(nomesSrv(a))} · ${a.sinAv ? 'disse que pagou, confira no banco' : a.sinAte ? `guardado até ${ateTxt(a.sinAte)}` : 'sem prazo'}</small></div><b style="white-space:nowrap">${brl(a.sinal)}</b><button class="btn s" data-act="sinal" data-id="${a.id}" aria-label="Conferir sinal de ${esc(byId('clientes', a.cli)?.nome || 'cliente')}">Conferir</button></div>`).join('')}${l.length > 8 ? `<p class="mut nota">E mais ${l.length - 8}. Aparecem todos na agenda de cada dia.</p>` : ''}</details>`;
}
function boxAbertas() {
  const l = S.ags.filter(aberta).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  if (!l.length) return '';
  const tot = l.reduce((t, a) => t + saldo(a), 0);
  return `<details class="box abertas"${ui.abertas ? ' open' : ''}><summary><span class="ab-t"><b>${l.length === 1 ? '1 comanda em aberto' : l.length + ' comandas em aberto'}</b><span class="mut">${brl(tot)} a receber</span></span><span class="ab-ver">Ver</span></summary>${l.slice(0, 8).map(a => `<div class="row"><span class="t">${a.data === today() ? a.hora : dBR(a.data)}</span><div class="g"><b>${esc(byId('clientes', a.cli)?.nome)}</b><small>${esc(nomesSrv(a))}${gestor() ? ' · ' + esc(byId('equipe', a.pro)?.nome || '') : ''}${pagoV(a) ? ` · já pagou ${brl(pagoV(a))}` : ''}</small></div><b style="white-space:nowrap">${brl(saldo(a))}</b><button class="btn s" data-act="comanda" data-id="${a.id}" aria-label="Fechar comanda de ${esc(byId('clientes', a.cli)?.nome || 'cliente')}">Fechar</button></div>`).join('')}${l.length > 8 ? `<p class="mut nota">E mais ${l.length - 8}. Aparecem todas na agenda de cada dia.</p>` : ''}</details>`;
}
function caixaDo(d) {
  const formas = {}, conta = a => (a.pags || []).forEach(x => { if (x.em && local(x.em).data === d) formas[x.forma] = (formas[x.forma] || 0) + (+x.valor || 0); });
  S.ags.forEach(conta);
  // sinal entra no dia em que foi confirmado e sai no dia em que foi devolvido
  let sinais = 0, devolvidos = 0;
  S.ags.filter(a => +a.sinal > 0 && a.sinEm).forEach(a => {
    if (local(a.sinEm).data === d) { sinais += a.sinal; formas[a.sinForma] = (formas[a.sinForma] || 0) + a.sinal; }
    if (a.sinDev && local(a.sinDev).data === d) { devolvidos += a.sinal; formas[a.sinForma] = (formas[a.sinForma] || 0) - a.sinal; }
  });
  const fechadas = S.ags.filter(a => a.pago && a.pagoEm && local(a.pagoEm).data === d);
  const semForma = S.ags.filter(a => a.pago && !a.pags?.length && !sinRec(a) && a.data === d).reduce((t, a) => t + val(a), 0);
  const gorj = fechadas.reduce((t, a) => t + (+a.gorj || 0), 0), total = Object.values(formas).reduce((t, v) => t + v, 0) + semForma;
  const abertas = S.ags.filter(a => aberta(a) && a.data === d);
  return { formas, semForma, gorj, total, sinais, devolvidos, fechadas: fechadas.length, abertas };
}
function boxCaixa() {
  const d = ui.caixa || today(), c = caixaDo(d), ks = Object.keys(FORMAS).filter(k => c.formas[k]);
  return `<div class="box"><h3>Caixa do dia <input type="date" id="caixadia" value="${d}" aria-label="Dia do caixa" style="max-width:180px"></h3>
  ${c.total || c.sinais || c.devolvidos ? `<div class="bars">${ks.map(k => `<div class="br"><span>${FORMAS[k]}</span><div><i style="width:${c.total > 0 ? Math.min(100, Math.max(0, c.formas[k] / c.total * 100)) : 0}%"></i></div><b>${brl(c.formas[k])}</b></div>`).join('')}${c.semForma ? `<div class="br"><span>Sem forma registrada</span><div><i style="width:${c.semForma / c.total * 100}%"></i></div><b>${brl(c.semForma)}</b></div>` : ''}</div>
  <dl class="dl" style="margin-top:12px"><dt>Total recebido</dt><dd><b>${brl(c.total)}</b></dd>${c.gorj ? `<dt>Gorjetas (repassar à equipe)</dt><dd>${brl(c.gorj)}</dd>` : ''}${c.sinais ? `<dt>Dentro disso, sinais</dt><dd>${brl(c.sinais)}</dd>` : ''}${c.devolvidos ? `<dt>Sinais devolvidos</dt><dd>− ${brl(c.devolvidos)}</dd>` : ''}<dt>Comandas fechadas</dt><dd>${c.fechadas}</dd></dl>` : '<p class="mut" style="margin:0">Nenhum pagamento recebido neste dia.</p>'}
  ${c.abertas.length ? `<p class="mut nota">${c.abertas.length} comanda${c.abertas.length > 1 ? 's' : ''} deste dia ainda em aberto: ${brl(c.abertas.reduce((t, a) => t + saldo(a), 0))}.</p>` : ''}
  <p class="mut nota">Confira com a gaveta e a maquininha no fim do dia. Pagamentos em partes entram no dia em que foram recebidos.</p></div>`;
}
// Horários livres de cada profissional: períodos corridos, sem fatiar de tantos em tantos minutos
function livresDe(pro, data) {
  const h = horaPro(pro), f = tm(h.fecha), out = [];
  let m = Math.max(tm(h.abre), data === today() ? Math.ceil((nowMin() + 1) / 5) * 5 : 0);
  const oc = S.ags.filter(a => a.pro === pro && a.data === data && a.status !== 'cancelado').map(a => [tm(a.hora), tm(a.hora) + durDe(a)]).concat(S.fechado.filter(x => x.pro === pro && x.data === data).map(x => [tm(x.hora), tm(x.hora) + x.dur]));
  for (const [i, j] of oc.sort((x, y) => x[0] - y[0])) { if (Math.min(i, f) > m) out.push([m, Math.min(i, f)]); m = Math.max(m, j); }
  if (f > m) out.push([m, f]);
  return out;
}
const LV_DIAS = 62;
function boxLivres() {
  const L = ui.livres ||= { de: ui.dia < today() ? today() : ui.dia, ate: ui.dia < today() ? today() : ui.dia, srv: '', pro: '', passo: 'srv' }, max = addD(today(), 179);
  if (L.srv && !byId('servicos', L.srv)) L.srv = ''; if (L.pro && !byId('equipe', L.pro)) L.pro = '';
  const op = (l, v) => l.map(x => `<option value="${x.id}" ${x.id === v ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
  return `<div class="box lv-f"><div><label for="lv-de">De</label><input id="lv-de" type="date" value="${L.de}" min="${today()}" max="${max}"></div><div><label for="lv-ate">Até</label><input id="lv-ate" type="date" value="${L.ate}" min="${today()}" max="${max}"></div>
  <div><label for="lv-srv">Serviço</label><select id="lv-srv"><option value="">Qualquer serviço</option>${op(S.servicos, L.srv)}</select></div><div><label for="lv-pro">Profissional</label><select id="lv-pro"><option value="">Toda a equipe</option>${op(S.equipe, L.pro)}</select></div>
  <div class="lv-i"><label for="lv-passo">Intervalo entre os horários</label><select id="lv-passo" aria-describedby="lv-pd"><option value="srv" ${L.passo === 'srv' ? 'selected' : ''}>O tempo de cada profissional</option>${Array.from({ length: 32 }, (_, i) => (i + 1) * 15).map(m => `<option value="${m}" ${String(m) === L.passo ? 'selected' : ''}>De ${durTxt(m)} em ${durTxt(m)}</option>`).join('')}<option value="livre" ${L.passo === 'livre' ? 'selected' : ''}>Sem intervalo (tempo corrido)</option></select></div>
  <p class="mut" id="lv-pd">A conta vai da hora em que cada profissional começa até a hora em que termina, e recomeça depois de cada atendimento marcado.</p></div><div id="lv-r" aria-live="polite">${listaLivres()}</div>`;
}
// horários de cada pessoa em cada dia: [começo, fim do tempo livre]; null = folga
function dadosLivres() {
  const L = ui.livres, max = addD(today(), 179), de = !L.de || L.de < today() ? today() : L.de > max ? max : L.de, pedido = !L.ate || L.ate < de ? de : L.ate;
  const ate = [pedido, addD(de, LV_DIAS - 1), max].sort()[0], dias = []; for (let x = de; x <= ate; x = addD(x, 1)) dias.push(x);
  const gente = S.equipe.filter(p => (!L.pro || p.id === L.pro) && (!L.srv || fazServico(p.id, L.srv))).map(p => {
    const min = L.srv ? durSrv(p.id, L.srv) : Math.min(...S.servicos.filter(s => fazServico(p.id, s.id)).map(s => durSrv(p.id, s.id)), 720), fixo = +L.passo || 0;
    const passo = fixo || min, cabe = L.srv ? min : passo;   // sem serviço escolhido, o próprio intervalo precisa caber
    return { p, min, passo, dias: dias.map(x => {
      if (!trabalha(p.id, x)) return { x, l: null };
      const l = []; for (let [i, j] of livresDe(p.id, x)) {
        if (L.passo === 'livre') { if (j - i >= min) l.push([i, j]); continue; }
        if (x === today() && i % 30 && i - nowMin() <= 5) i = Math.ceil(i / 30) * 30;   // hoje, a contagem não começa em hora quebrada
        for (; i + cabe <= j; i += passo) l.push([i, j]);
      }
      return { x, l };
    }) };
  });
  return { de, ate, cortou: ate < pedido, corrido: L.passo === 'livre', gente, tem: gente.some(g => g.dias.some(d => d.l?.length)) };
}
function listaLivres() {
  const L = ui.livres, D = dadosLivres(), nd = x => `${DOW[parse(x).getDay()]}, ${dBR(x)}`, um = D.de === D.ate;
  const aviso = D.cortou ? `<p class="mut">A lista mostra até ${dBR(D.ate)}: no máximo ${LV_DIAS} dias por vez e 6 meses à frente.</p>` : '';
  if (!D.gente.length) return aviso + '<div class="box"><p style="margin:0">Ninguém da equipe selecionada faz este serviço.</p></div>';
  return `<div class="lv-c"><p class="mut">${um ? nd(D.de) : `${nd(D.de)} a ${nd(D.ate)}`}. Toque em um horário para marcar.</p>${D.tem ? '<button class="btn p" data-act="livimg">Gerar imagem</button>' : ''}</div>${aviso}<div class="agc">${D.gente.map(({ p, min, passo, dias }) => `<div class="agcol"><b class="agpro">${avatar(p, 'p')}${esc(p.nome)}</b><p class="mut lv-t">${L.srv ? `${esc(byId('servicos', L.srv).nome)} leva ${durTxt(min)}` : D.corrido ? `Serviço mais rápido: ${durTxt(min)}` : `De ${durTxt(passo)} em ${durTxt(passo)}`}</p>${dias.map(({ x, l }) => `<div class="lv-d">${um ? '' : `<b>${nd(x)}</b>`}${l?.length ? `<div class="lv-h">${l.map(([i, j]) => `<button class="btn s" data-act="livre" data-id="${p.id}|${x}|${hm(i)}|${hm(j)}" aria-label="Marcar com ${esc(p.nome)}, ${nd(x)}, ${D.corrido ? `livre das ${hm(i)} às ${hm(j)}` : `às ${hm(i)}`}">${D.corrido ? `${hm(i)} às ${hm(j)} <span class="mut">${durTxt(j - i)}</span>` : hm(i)}</button>`).join('')}</div>` : `<span class="mut">${l ? 'Sem horário livre' : 'Folga'}</span>`}</div>`).join('')}</div>`).join('')}</div>`;
}
// imagem com os horários para mandar à cliente: sem preço e sem nome de quem já marcou
async function imagemLivres() {
  const D = dadosLivres(), L = ui.livres, W = 1080, M = 64, LIM = 4600, INK = '#1c1917', MUT = '#57534e', F = '"Hanken Grotesk",system-ui,sans-serif';
  const gente = D.gente.map(g => ({ ...g, dias: g.dias.filter(d => d.l?.length) })).filter(g => g.dias.length);
  if (!gente.length) throw new Error('Não há horário livre neste período.');
  await Promise.all(['400', '600', '700', '800'].map(w => document.fonts.load(`${w} 40px "Hanken Grotesk"`))).catch(() => {});
  const logo = S.biz.logo ? await fetch(S.biz.logo, { cache: 'reload' }).then(x => x.ok ? x.blob() : null).then(b => b && createImageBitmap(b)).catch(() => null) : null;
  const cols = D.corrido ? 3 : 4, gap = 18, pw = (W - 2 * M - 48 - gap * (cols - 1)) / cols, ph = 82, linhas = d => Math.ceil(d.l.length / cols), hDia = d => 76 + 24 + linhas(d) * (ph + gap) - gap + 24, varios = gente.length > 1;
  const sub = [L.srv && byId('servicos', L.srv)?.nome, !varios && `com ${gente[0].p.nome}`].filter(Boolean).join(' '), topo = 360 + (sub ? 56 : 0);
  const H = topo + gente.reduce((t, g) => t + (varios ? 84 : 0) + g.dias.reduce((n, d) => n + hDia(d) + 24, 0) + (varios ? 16 : 0), 0) + 150;
  if (H > LIM) throw new Error('São muitos horários para uma imagem só. Escolha menos dias ou um profissional só.');
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const cx = (x, y, w, h, raio, cor, borda) => { c.beginPath(); c.roundRect(x, y, w, h, raio); if (cor) { c.fillStyle = cor; c.fill(); } if (borda) { c.strokeStyle = borda; c.lineWidth = 2; c.stroke(); } };
  const tx = (t, x, y, peso, tam, cor, larg, al = 'left') => { do c.font = `${peso} ${tam}px ${F}`; while (larg && c.measureText(t).width > larg && (tam -= 2) > 20); c.fillStyle = cor; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(t, x, y, larg || undefined); };
  c.fillStyle = '#f6f5f3'; c.fillRect(0, 0, W, H);
  c.save(); cx(M, M, 112, 112, 28, '#ff8da1'); if (logo) { c.clip(); c.drawImage(logo, M, M, 112, 112); } else tx(S.biz.nome.trim().charAt(0).toUpperCase(), M + 56, M + 60, 800, 60, INK, 0, 'center'); c.restore();
  tx(S.biz.nome, M + 140, M + 58, 700, 42, INK, W - 2 * M - 140);
  tx('Horários disponíveis', M, 262, 800, 84, INK, W - 2 * M);
  if (sub) tx(sub, M, 344, 600, 40, MUT, W - 2 * M);
  let y = topo - 24;
  for (const g of gente) {
    if (varios) { tx(g.p.nome, M, y + 34, 700, 46, INK, W - 2 * M); y += 84; }
    for (const d of g.dias) {
      const h = hDia(d); cx(M, y, W - 2 * M, h, 32, '#fff', '#e7e5e4'); cx(M, y, W - 2 * M, 76, [32, 32, 0, 0], '#ff8da1');
      const n = DOWL[parse(d.x).getDay()]; tx(`${n[0].toUpperCase()}${n.slice(1)}, ${parse(d.x).getDate()} de ${MES[parse(d.x).getMonth()].toLowerCase()}`, M + 28, y + 40, 700, 38, INK, W - 2 * M - 56);
      d.l.forEach(([i, j], k) => { const px = M + 24 + (k % cols) * (pw + gap), py = y + 100 + Math.floor(k / cols) * (ph + gap); cx(px, py, pw, ph, 41, '#f6f5f3', '#d6d3d1'); tx(D.corrido ? `${hm(i)} às ${hm(j)}` : hm(i), px + pw / 2, py + ph / 2 + 2, 700, D.corrido ? 34 : 42, INK, pw - 24, 'center'); });
      y += h + 24;
    }
    if (varios) y += 16;
  }
  tx('Responda esta mensagem para marcar o seu.', M, H - 112, 600, 36, INK, W - 2 * M);
  const ag = local(new Date().toISOString()); tx(`Horários livres em ${dBR(ag.data)} às ${ag.hora}. Podem mudar.`, M, H - 62, 400, 30, MUT, W - 2 * M);
  return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('Não deu para gerar a imagem. Tente de novo.')), 'image/png'));
}
const arqLivres = () => new File([ui.livImg], `horarios-${today()}.png`, { type: 'image/png' });
function mLivImg() {
  if (ui.livUrl) URL.revokeObjectURL(ui.livUrl); ui.livUrl = URL.createObjectURL(ui.livImg);
  const toque = matchMedia('(pointer:coarse)').matches, manda = toque && navigator.canShare?.({ files: [arqLivres()] }), copia = !manda && !!(window.ClipboardItem && navigator.clipboard?.write);
  modal(`<h2>Horários para enviar</h2><p class="mut" style="margin-top:-6px">${manda ? 'Toque em Enviar e escolha o WhatsApp.' : copia ? 'Copie e cole na conversa do WhatsApp, ou baixe o arquivo.' : 'Baixe a imagem e envie pelo WhatsApp.'}</p><img class="lv-img" src="${ui.livUrl}" alt="Imagem com os horários livres mostrados na lista"><div class="acts" style="margin-top:16px"><button class="btn" data-act="close">Voltar</button><a class="btn${manda || copia ? '' : ' p'}" href="${ui.livUrl}" download="horarios-${today()}.png">Baixar</a>${manda ? '<button class="btn p" data-act="livenvia">Enviar</button>' : copia ? '<button class="btn p" data-act="livcopia">Copiar imagem</button>' : ''}</div>`);
}
// só a lista é refeita: refazer os campos atrapalharia quem está digitando a data
function mudaLivres(t) {
  const L = ui.livres, k = { 'lv-de': 'de', 'lv-ate': 'ate', 'lv-srv': 'srv', 'lv-pro': 'pro', 'lv-passo': 'passo' }[t.id]; if (!L || !k) return;
  L[k] = t.value; if (k === 'de' && L.de > L.ate) { L.ate = L.de; $('#lv-ate').value = L.de; }
  $('#lv-r').innerHTML = listaLivres();
}
const cabDia = t => `<div class="ag-dia"><p class="mut">${t}</p><button class="btn s" data-act="fecharag">Fechar horário</button></div>`;
function vAgenda() {
  const d = ui.dia, dt = parse(d);
  const ctl = `<div class="ctl agctl"><span class="grp nav-dia"${ui.modo === 'livres' ? ' hidden' : ''}><button class="btn s" data-act="dia" data-id="-1" aria-label="Dia anterior">${ICO.esq}</button><input type="date" id="dia" value="${d}" aria-label="Dia"><button class="btn s" data-act="dia" data-id="1" aria-label="Próximo dia">${ICO.dir}</button><button class="btn s" data-act="hoje">Hoje</button></span><span class="grp"><span class="seg2"><button class="${ui.modo === 'dia' ? 'on' : ''}" aria-pressed="${ui.modo === 'dia'}" data-act="modo" data-id="dia">Dia</button><button class="${ui.modo === 'sem' ? 'on' : ''}" aria-pressed="${ui.modo === 'sem'}" data-act="modo" data-id="sem">Semana</button>${gestor() ? `<button class="${ui.modo === 'livres' ? 'on' : ''}" aria-pressed="${ui.modo === 'livres'}" data-act="modo" data-id="livres">Livres</button>` : ''}</span><button class="btn s ico" data-act="atualizar" aria-label="Atualizar agenda" title="Atualizar agenda">${ICO.atualizar}</button></span>${gestor() ? '<span class="grp acoes"><button class="btn" data-act="balcao">Nova comanda</button><button class="btn p" data-act="novo">Novo agendamento</button></span>' : S.meusServ.length ? '<span class="grp acoes">' + (S.catalogo.length ? '<button class="btn" data-act="balcao">Nova comanda</button>' : '') + '<button class="btn p" data-act="meunovo">Novo horário</button></span>' : ''}</div>`;
  if (!gestor() && !S.meuPro) return head('Minha agenda') + '<div class="box"><p style="margin:0">Seu acesso ainda não está ligado a um profissional. Fale com o administrador.</p></div>';
  if (ui.modo === 'livres' && gestor()) return head('Agenda', ctl) + avisoAss(true) + boxLivres();
  let body;
  if (ui.modo === 'dia') {
    body = cabDia(`${DOW[dt.getDay()]}, ${dt.getDate()} de ${MES[dt.getMonth()]}`) + `<div class="agc">${S.equipe.map(p => { const as = S.ags.filter(a => a.data === d && a.pro === p.id).sort((a, b) => a.hora.localeCompare(b.hora)); const cs = S.fechado.filter(x => x.data === d && x.pro === p.id), tudo = [...as.map(a => [a.hora, agCard(a)]), ...cs.map(x => [x.hora, cursoCard(x)])].sort((a, b) => a[0].localeCompare(b[0])); return `<div class="agcol"><b class="agpro">${avatar(p, 'p')}${esc(p.nome)} <span class="mut" style="font-weight:400">· ${((n) => n === 1 ? '1 horário' : n + ' horários')(as.filter(a => a.status !== 'cancelado').length)}</span></b>${tudo.length ? tudo.map(x => x[1]).join('') : `<p class="mut" style="font-size:14px">${trabalha(p.id, d) ? 'Agenda livre' : 'Folga neste dia'}</p>`}</div>`; }).join('')}</div>`;
  } else {
    const ini = addD(d, -dt.getDay());
    body = cabDia(`${dBR(ini)} a ${dBR(addD(ini, 6))}`) + `<div class="wk">${[0, 1, 2, 3, 4, 5, 6].map(i => { const x = addD(ini, i), as = S.ags.filter(a => a.data === x && a.status !== 'cancelado').concat(S.fechado.filter((c, k, l) => c.data === x && !(c.bloq && l.findIndex(o => o.bloq === c.bloq && o.data === x) !== k)).map(c => ({ ...c, ehCurso: true }))).sort((a, b) => a.hora.localeCompare(b.hora)); return `<div class="d ${x === today() ? 'hoje' : ''}" data-act="verdia" data-id="${x}"><b>${DOW[i]} ${dBR(x)}</b>${as.map(a => a.bloq ? (b => `<div class="e curso fech">${b.ini ? bloqHora(b) + ' fechado' : 'Fechado'}${gestor() && S.equipe.length > 1 ? `: ${esc(b.pro ? bloqQuem(b).split(' ')[0] : 'toda a equipe')}` : b.ini ? '' : ' o dia todo'}</div>`)(byId('bloqs', a.bloq)) : a.ehCurso ? `<div class="e curso">${a.hora} às ${hm(tm(a.hora) + a.dur)} Curso: ${esc(a.nome)}</div>` : `<div class="e" style="${a.status === 'falta' ? 'border-left-color:var(--red)' : ''}">${a.hora} ${esc(byId('clientes', a.cli)?.nome.split(' ')[0])}</div>`).join('') || '<span class="mut" style="font-size:12px">Livre</span>'}</div>`; }).join('')}</div>`;
  }
  return head(gestor() ? 'Agenda' : 'Minha agenda', ctl) + avisoAss(true) + body + (gestor() ? boxSinais() : '') + boxAbertas();
}
const abasLemb = () => { const n = horaDeVoltar().filter(x => !x.avisado).length; return `<div class="seg2 abas" role="tablist"><button role="tab" aria-selected="${ui.lembAba !== 'voltar'}" class="${ui.lembAba !== 'voltar' ? 'on' : ''}" data-act="lembaba" data-id="horarios">Horários marcados</button><button role="tab" aria-selected="${ui.lembAba === 'voltar'}" class="${ui.lembAba === 'voltar' ? 'on' : ''}" data-act="lembaba" data-id="voltar">Hora de voltar${n ? ` <span class="n">${n}</span>` : ''}</button></div>`; };
function vLembretes() {
  if (ui.lembAba === 'voltar') return vVoltar();
  const d = ui.lembDia || proxDiaAberto(), dt = parse(d);
  const lista = S.ags.filter(a => a.data === d && a.status === 'marcado').sort((a, b) => a.hora.localeCompare(b.hora));
  const enviados = lista.filter(a => a.lemb || a.conf).length, conf = lista.filter(a => a.conf).length;
  const prox = lista.find(a => !a.lemb && !a.conf && temTel(a)), equipe = boxLembEquipe(d);
  const ctl = `<div class="ctl"><span class="seg2"><button class="${d === today() ? 'on' : ''}" aria-pressed="${d === today()}" data-act="lembdia" data-id="${today()}">Hoje</button><button class="${d === proxDiaAberto() ? 'on' : ''}" aria-pressed="${d === proxDiaAberto()}" data-act="lembdia" data-id="${proxDiaAberto()}">${proxDiaAberto() === addD(today(), 1) ? 'Amanhã' : 'Próximo dia'}</button></span><input type="date" id="lembdia" value="${d}" aria-label="Dia"></div>`;
  return head('Lembretes', abasLemb()) + ctl + `<p class="mut">${DOW[dt.getDay()]}, ${dt.getDate()} de ${MES[dt.getMonth()]} · ${S.auto?.ligado ? 'o lembrete da véspera sai sozinho, das 9h às 20h, para quem aceitou receber. Para os outros, mande com um toque.' : 'as mensagens saem do seu próprio WhatsApp, sem custo.'}</p>
  ${lista.length ? `<div class="box"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>${enviados} de ${lista.length} lembretes enviados</b><span class="mut">${conf} ${conf === 1 ? 'confirmou' : 'confirmaram'}</span></div><div class="meter" style="height:10px"><i style="width:${Math.round(enviados / lista.length * 100)}%;background:var(--ok)"></i></div>
  ${prox ? `<button class="btn p" style="width:100%;margin-top:14px" data-act="lemb" data-id="${prox.id}">Enviar próximo: ${esc(byId('clientes', prox.cli)?.nome)} às ${prox.hora}</button>` : enviados === lista.length ? '<p style="margin:12px 0 0"><b>Tudo enviado.</b> Quando o cliente responder, toque em "Confirmou".</p>' : ''}</div>
  ${equipe}<div class="box" style="padding:4px 16px">${equipe ? `<h3 style="margin:14px 0 4px">${seg().cli}s</h3>` : ''}${lista.map(a => { const c = byId('clientes', a.cli), p = byId('equipe', a.pro); return `<div class="row lrow ${prox && a.id === prox.id ? 'prox' : ''}"><span class="t">${a.hora}</span><div class="g"><b>${esc(c?.nome)}</b><small>${esc(nomesSrv(a))}${S.equipe.length > 1 ? ' · ' + esc(p?.nome) : ''}${temTel(a) ? '' : ' · sem WhatsApp cadastrado'}</small></div><div class="acts">${chipLemb(a)}${btnLemb(a, a.lemb ? 's' : 's p')}${a.lemb && !a.conf ? `<button class="btn s" data-act="conf" data-id="${a.id}">Confirmou</button>` : a.conf ? `<button class="btn s" data-act="desconf" data-id="${a.id}">Desfazer</button>` : ''}</div></div>`; }).join('')}</div>` : `<div class="box"><p style="margin:0">Nenhum horário marcado para este dia.</p></div>`}
  <p class="mut" style="font-size:14px">Como funciona: toque em <b>Lembrete</b>, o WhatsApp abre com a mensagem pronta e você só aperta enviar. O app marca quem já recebeu. Quando o cliente responder, toque em <b>Confirmou</b>.</p>`;
}
function vVoltar() {
  const hv = horaDeVoltar(), pend = hv.filter(x => !x.avisado), feitos = hv.filter(x => x.avisado), temPrazo = S.servicos.some(s => s.ret);
  const prazo = x => x.atraso > 0 ? `venceu há ${x.atraso} dia${x.atraso > 1 ? 's' : ''}` : x.atraso === 0 ? 'vence hoje' : `vence em ${-x.atraso} dia${x.atraso < -1 ? 's' : ''}`;
  const botao = (x, cls) => !digits(x.c.tel) || digits(x.c.tel).length < 10 ? `<button class="btn s" data-act="cli" data-id="${x.c.id}">Sem WhatsApp</button>` : !x.c.av ? `<button class="btn s" data-act="cli" data-id="${x.c.id}" title="Só mande avisos de retorno para quem aceitou">Sem aceite</button>` : `<button class="btn s ${cls}" data-act="voltar" data-id="${x.c.id}">${x.avisado ? 'Chamar de novo' : 'Chamar'}</button>`;
  const linha = (x, cls) => `<div class="row lrow"><span class="t">${dBR(x.vence)}</span><div class="g"><b>${esc(x.c.nome)}</b><small>${esc(x.s.nome)} em ${dBR(x.u.data)} · ${x.avisado ? `chamado em ${dBR(x.avisado)}` : prazo(x)}</small></div><div class="acts">${botao(x, cls)}</div></div>`;
  const semAceite = pend.filter(x => !x.c.av).length;
  return head('Lembretes', abasLemb()) + `<p class="mut">${seg().cli}s com o prazo de retorno vencido ou vencendo nos próximos 3 dias, sem horário marcado. O prazo de cada serviço fica em <a href="#servicos">Serviços</a>.</p>
  ${!temPrazo ? `<div class="box"><h3>Defina os prazos de retorno</h3><p style="margin-top:0">Em <b>Serviços</b>, diga depois de quantos dias cada serviço precisa ser refeito (ex.: manutenção do gel, 21 dias; corte, 30 dias). O app passa a avisar aqui quem está na hora de voltar.</p><a class="btn p s" href="#servicos">Abrir Serviços</a></div>`
    : `<div class="box" style="padding:4px 16px"><h3 style="margin:14px 0 4px">Para chamar <span class="mut" style="font-weight:400">· ${pend.length}</span></h3>${pend.length ? pend.map(x => linha(x, 'p')).join('') : '<p class="mut">Ninguém na hora de voltar agora.</p>'}</div>
  ${feitos.length ? `<div class="box" style="padding:4px 16px"><h3 style="margin:14px 0 4px">Já chamados <span class="mut" style="font-weight:400">· ${feitos.length}</span></h3>${feitos.map(x => linha(x, '')).join('')}</div>` : ''}`}
  <p class="mut" style="font-size:14px">Toque em <b>Chamar</b>: o WhatsApp abre com a mensagem pronta${S.biz.fid.ativa ? ', com o progresso do cartão fidelidade' : ''} e o link para agendar. Aviso de retorno é mensagem de divulgação, por isso só vai para quem aceitou receber${semAceite ? `. ${semAceite} ${semAceite > 1 ? 'pessoas ainda não aceitaram' : 'pessoa ainda não aceitou'}: dá para registrar o aceite na ficha, se ela concordar` : ''}.</p>`;
}
function vClientes() {
  const vip = vipIds(), qq = ui.busca.toLowerCase();
  const list = S.clientes.filter(c => !qq || c.nome.toLowerCase().includes(qq) || (digits(qq) && digits(c.tel).includes(digits(qq))));
  return head(seg().cli + 's', `<div class="ctl"><input id="busca" type="search" aria-label="Buscar ${seg().cli.toLowerCase()}" placeholder="Nome ou telefone" value="${esc(ui.busca)}" style="width:260px"><button class="btn p" data-act="cli">Novo ${seg().cli.toLowerCase()}</button></div>`) +
    `<div class="box" style="padding:6px 12px"><table class="stack"><thead><tr><th>Nome</th><th>WhatsApp</th><th>Visitas</th><th>Total gasto</th><th>Faltas</th><th>Última visita</th></tr></thead><tbody>${list.map(c => { const s = cliStats(c); return `<tr class="click" data-act="cli" data-id="${c.id}"><td><button type="button" class="lnk" data-act="cli" data-id="${c.id}">${esc(c.nome)}</button> ${vip.includes(c.id) ? '<span class="chip vip">Top cliente</span>' : ''}</td><td>${esc(c.tel)}</td><td>${s.vis}</td><td>${brl(s.tot)}</td><td>${s.falt}${s.pend ? ` <span class="chip falta">${brl(s.pend)} pendente</span>` : ''}</td><td>${s.ult ? dBR(s.ult) + '/' + s.ult.slice(2, 4) : '—'}</td></tr>`; }).join('') || `<tr><td colspan="6" class="mut">${qq ? `Nenhum ${seg().cli.toLowerCase()} com “${esc(ui.busca)}”. Confira a busca ou cadastre um novo.` : `Nenhum ${seg().cli.toLowerCase()} ainda. Cadastre o primeiro em “Novo ${seg().cli.toLowerCase()}”, ou eles aparecem aqui quando agendarem pelo link.`}</td></tr>`}</tbody></table></div>`;
}
function vServicos() {
  return head('Serviços', `<button class="btn p" data-act="srv">Novo serviço</button>`) + `<div class="box" style="padding:6px 12px"><table class="stack"><thead><tr><th>Serviço</th><th>Duração</th><th>Preço</th><th>Retorno</th><th>Feitos no mês</th></tr></thead><tbody>${S.servicos.map(s => `<tr class="click" data-act="srv" data-id="${s.id}"><td><button type="button" class="lnk" data-act="srv" data-id="${s.id}">${esc(s.nome)}</button></td><td>${faixaDur(s)}</td><td>${faixaSrv(s)}</td><td>${s.ret ? `a cada ${s.ret} dias` : '—'}</td><td>${S.ags.filter(a => temSrv(a, s.id) && a.status === 'concluido' && inMes(a.data, today().slice(0, 7))).length}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhum serviço.</td></tr>'}</tbody></table></div><p class="mut">Os serviços e preços aparecem no seu link de agendamento. Quando cada profissional cobra um valor, aparece a faixa de preço; abra o serviço para ver quem faz e quanto cobra.</p>
  <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:12px">Produtos <button class="btn s" data-act="prod">Novo produto</button></h2>
  <div class="box" style="padding:6px 12px"><table class="stack"><thead><tr><th>Produto</th><th>Preço</th><th>Vendidos no mês</th></tr></thead><tbody>${S.produtos.map(x => `<tr class="click" data-act="prod" data-id="${x.id}"><td><button type="button" class="lnk" data-act="prod" data-id="${x.id}">${esc(x.nome)}</button></td><td>${brl(x.preco)}</td><td>${S.ags.filter(a => a.pago && inMes(a.data, today().slice(0, 7))).reduce((t, a) => t + (a.itens || []).filter(i => i.ref === x.id).reduce((u, i) => u + (+i.qtd || 1), 0), 0)}</td></tr>`).join('') || '<tr><td colspan="3" class="mut">Nenhum produto. Cadastre o que você vende no balcão (shampoo, esmalte, ração...) para lançar na comanda com um toque.</td></tr>'}</tbody></table></div><p class="mut">Produtos não aparecem no link de agendamento e não entram na comissão da equipe.</p>`;
}
const abasEq = () => `<div class="seg2 abas" role="tablist">${[['ganhos', 'Ganho geral'], ['pagar', 'Pagamentos']].map(([k, t]) => `<button role="tab" aria-selected="${ui.eqAba === k}" class="${ui.eqAba === k ? 'on' : ''}" data-act="eqaba" data-id="${k}">${t}</button>`).join('')}</div>`;
const txtPagar = v => v < 0 ? `${brl(-v)} adiantado` : brl(v);
function vEqPagar() {
  const l = S.equipe.filter(p => p.uid !== user.id || p.com > 0).map(p => acerto(p)), tot = l.reduce((t, x) => t + Math.max(0, x.total), 0), h = S.eqPags.slice(0, ui.eqMais ? 500 : 10);
  const linha = x => `<tr><td><div class="pcel">${avatar(x.p)}<div><b>${esc(x.p.nome)}</b><small class="mut">${x.p.com ? `${x.p.com}% de comissão` : 'Sem porcentagem definida'}</small></div></div></td><td>${x.ult ? dBR(x.ult.data) : 'Nenhum ainda'}</td><td>${x.novos.length}</td><td><b>${txtPagar(x.total)}</b></td><td><button type="button" class="btn s ${x.total > 0 ? 'p' : ''}" data-act="eqpagar" data-id="${x.p.id}" aria-label="Pagar ${esc(x.p.nome)}">Pagar</button></td></tr>`;
  return head('Equipe', '<div class="ctl"><button class="btn p" data-act="pro">Novo profissional</button></div>') + abasEq() + `<h2 class="sec" style="margin-top:20px">Falta pagar</h2>${l.length ? `<div class="box" style="padding:6px 12px;overflow-x:auto"><table class="stack"><thead><tr><th>Profissional</th><th>Último pagamento</th><th>Atendimentos</th><th>A pagar</th><th></th></tr></thead><tbody>${l.map(linha).join('')}${l.length > 1 ? `<tr><td><b>Total a pagar</b></td><td></td><td><b>${l.reduce((t, x) => t + x.novos.length, 0)}</b></td><td><b>${brl(tot)}</b></td><td></td></tr>` : ''}</tbody></table></div><p class="mut nota">Conta as comandas fechadas desde o último pagamento. Quando você anota um pagamento, a conta recomeça. O Ganho geral não muda.</p>` : '<div class="box"><p class="mut" style="margin:0">Cadastre um profissional e a porcentagem dele para acompanhar os pagamentos aqui.</p></div>'}
  <h2 class="sec" style="margin-top:24px">Pagamentos feitos</h2><div class="box" style="padding:6px 12px;overflow-x:auto"><table class="stack"><thead><tr><th>Dia</th><th>Profissional</th><th>Forma</th><th>Valor</th><th></th></tr></thead><tbody>${h.map(x => `<tr><td>${dBR(x.data)}/${x.data.slice(0, 4)}</td><td>${esc(nomePro(x.pro))}</td><td>${FORMAS[x.forma]}</td><td><b>${brl(x.valor)}</b></td><td><button type="button" class="btn s" data-act="eqver" data-id="${x.id}" aria-label="Ver pagamento de ${esc(nomePro(x.pro))} em ${dBR(x.data)}">Ver</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhum pagamento anotado ainda.</td></tr>'}</tbody></table></div>${S.eqPags.length > h.length ? '<div class="acts"><button type="button" class="btn" data-act="eqmais">Ver todos</button></div>' : ''}
  <p class="mut nota">O pagamento da equipe não entra em Despesas: o Financeiro já desconta a comissão do lucro.</p>`;
}
const nomePro = id => byId('equipe', id)?.nome || 'Fora da equipe';
const linhasGanho = l => `<div class="pg-l">${l.map(([a, v]) => `<div class="row"><div class="g"><b>${a ? esc(nomesSrv(a) || 'Atendimento') : 'Atendimento antigo'}</b><small>${a ? `${dBR(a.data)} · ${esc(byId('clientes', a.cli)?.nome || 'Cliente sem cadastro')}` : 'fora do período que o app mostra'}</small></div><b>${brl(v)}</b></div>`).join('')}</div>`;
// "Já paguei" só anota: o dinheiro sai por fora (Pix no banco, dinheiro na mão)
function mPagar(id) {
  const p = byId('equipe', id); if (!p) return;
  modal(`<h2>Pagar ${esc(p.nome)}</h2><form data-form="eqpagar" data-id="${id}" data-pg="${uuid()}"><label for="pg-ate">Contar atendimentos até</label><input id="pg-ate" name="ate" type="date" required max="${today()}" value="${today()}"><div id="pg-conta" aria-live="polite"></div>${camposPag('', 'Valor pago (R$)')}<p id="pg-falta" class="mut" style="margin:10px 0 0" aria-live="polite"></p><p class="mut" style="font-size:13px;margin:10px 0 0">O app só anota. Faça o Pix ou entregue o dinheiro antes de tocar em "Já paguei".</p><div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn p">Já paguei</button></div></form>`);
  poePagar(true);
}
function poePagar(conta) {
  const f = $('#mbox form[data-form=eqpagar]'); if (!f) return;
  const x = acerto(byId('equipe', f.dataset.id), f.ate.value || today());
  if (conta) {
    const ab = S.ags.filter(a => a.pro === x.p.id && a.status === 'concluido' && !a.pago && a.data <= (f.ate.value || today())).length;
    $('#pg-conta').innerHTML = `<dl class="dl pg-dl"><dt>${x.novos.length === 1 ? '1 atendimento' : `${x.novos.length} atendimentos`}</dt><dd>${brl(x.novo)}</dd>${x.sobra ? `<dt>${x.sobra > 0 ? 'Faltou de antes' : 'Já adiantado'}</dt><dd>${x.sobra < 0 ? '− ' : ''}${brl(Math.abs(x.sobra))}</dd>` : ''}<dt><b>A pagar</b></dt><dd><b>${brl(Math.max(0, x.total))}</b></dd></dl>${ab ? `<p class="mut" style="font-size:13px;margin:0 0 8px">${ab === 1 ? '1 comanda ainda está aberta e entra' : `${ab} comandas ainda estão abertas e entram`} no próximo pagamento.</p>` : ''}${x.novos.length ? `<details><summary>Ver atendimentos</summary>${linhasGanho(x.novos.map(n => [n.a, n.v]))}</details>` : ''}`;
    if (!f.dataset.mexeu) f.pago.value = x.total > 0 ? x.total : '';
  }
  const d = r2(x.total - r2(f.pago.value)); $('#pg-falta').textContent = !r2(f.pago.value) ? '' : d > 0 ? `Ficam faltando ${brl(d)} para o próximo pagamento.` : d < 0 ? `Passa ${brl(-d)} do que falta pagar. O app desconta no próximo.` : 'Depois deste pagamento, a conta recomeça.';
}
document.addEventListener('input', e => { const f = e.target.form; if (f?.dataset.form !== 'eqpagar') return; if (e.target.name === 'pago') f.dataset.mexeu = '1'; poePagar(e.target.name === 'ate'); });
function mPagto(id) {
  const x = S.eqPags.find(y => y.id === id); if (!x) return;
  const l = [...S.eqItens.values()].filter(i => i.pag === id).map(i => [byId('ags', i.ag), i.ganho]).sort((a, b) => (a[0]?.data || '').localeCompare(b[0]?.data || ''));
  modal(`<h2>Pagamento de ${esc(nomePro(x.pro))}</h2><dl class="dl pg-dl"><dt>Dia</dt><dd>${dBR(x.data)}/${x.data.slice(0, 4)}</dd><dt>Forma</dt><dd>${FORMAS[x.forma]}</dd><dt><b>Valor pago</b></dt><dd><b>${brl(x.valor)}</b></dd></dl><h3>${l.length ? 'Atendimentos deste pagamento' : 'Sem atendimentos: foi um adiantamento ou o que faltava de antes'}</h3>${linhasGanho(l)}<div class="acts"><button type="button" class="btn perigo" data-act="eqdel" data-id="${id}" style="margin-right:auto">Excluir pagamento</button><button type="button" class="btn" data-act="close">Fechar</button></div>`);
}
function vEquipe() {
  if (ui.eqAba === 'pagar') return vEqPagar();
  const f = fin(today().slice(0, 7)), p = plano();
  const acesso = pr => {
    if (pr.uid === user.id) return '<span class="chip concluido">Você</span>';
    const c = S.convites.find(x => x.pro === pr.id);
    const txt = !c ? (pr.uid ? 'Com acesso' : 'Sem acesso') : c.aceito ? 'Com acesso' : 'Reenviar convite';
    return `<button class="btn s" data-act="acesso" data-id="${pr.id}">${txt}</button>`;
  };
  const dia = ui.eqModo === 'dia', ags = S.ags.filter(a => dia ? a.data === ui.eqDia : inMes(a.data, ui.eqMes));
  const com = S.equipe.map(x => comDe(ags, x)), tot = com.reduce((t, x) => ({ n: t.n + x.n, v: t.v + x.v, c: t.c + x.c + x.g }), { n: 0, v: 0, c: 0 });
  const per = dia ? (ui.eqDia === today() ? 'hoje' : `em ${dBR(ui.eqDia)}`) : `em ${MES[+ui.eqMes.slice(5) - 1]}`;
  const ctl = `<div class="ctl"><span class="seg2"><button class="${dia ? 'on' : ''}" aria-pressed="${dia}" data-act="eqmodo" data-id="dia">Dia</button><button class="${dia ? '' : 'on'}" aria-pressed="${!dia}" data-act="eqmodo" data-id="mes">Mês</button></span>${dia ? `<input type="date" id="eqdia" value="${ui.eqDia}" aria-label="Dia">` : `<input type="month" id="eqmes" value="${ui.eqMes}" aria-label="Mês">`}<button class="btn p" data-act="pro">Novo profissional</button></div>`;
  return head('Equipe', ctl) + abasEq() + `<p class="mut">${S.ass ? `${S.equipe.length} de ${S.ass.limite} pessoas na equipe.` : `Plano ${p.nome}: ${S.equipe.length} de ${p.pros} profissionais.`}${dono() ? ' Dê acesso ao app para cada funcionário cuidar da própria agenda e das comandas dos atendimentos dele pelo celular. Ele não vê comissão, financeiro nem os atendimentos dos outros.' : ''}</p><h2 class="sec">Números ${per}</h2><div class="box" style="padding:6px 12px;overflow-x:auto"><table class="stack"><thead><tr><th>Profissional</th><th>Comissão</th><th>Atendimentos</th><th>Gerado</th><th>Ganho</th>${dono() ? '<th>Acesso ao app</th>' : ''}</tr></thead><tbody>${com.map(x => `<tr class="click" data-act="pro" data-id="${x.p.id}"><td><div class="pcel">${avatar(x.p)}<div><button type="button" class="lnk" data-act="pro" data-id="${x.p.id}">${esc(x.p.nome)}</button><small class="mut">${esc(x.p.apres || resumoHorario(x.p))}</small></div></div></td><td>${x.p.com}%</td><td>${x.n}</td><td>${brl(x.v)}</td><td>${brl(x.c + x.g)}${x.g ? `<small class="mut" style="display:block">com ${brl(x.g)} de gorjetas</small>` : ''}</td>${dono() ? `<td>${acesso(x.p)}</td>` : ''}</tr>`).join('')}${S.equipe.length > 1 ? `<tr><td><b>Total da equipe</b></td><td></td><td><b>${tot.n}</b></td><td><b>${brl(tot.v)}</b></td><td><b>${brl(tot.c)}</b></td>${dono() ? '<td></td>' : ''}</tr>` : ''}</tbody></table></div>
  <p class="mut nota">Conta só comandas fechadas. O ganho é a comissão sobre os serviços. Abra um profissional para ver o dia a dia dele no mês. O ganho geral não zera quando você paga: o que falta pagar está em Pagamentos.</p>`;
}
function vFin() {
  const m = ui.mes, f = fin(m), [y, mo] = m.split('-').map(Number), nd = new Date(y, mo, 0).getDate();
  const porD = Array.from({ length: nd }, (_, i) => { const d = `${m}-${pad(i + 1)}`; return f.ags.filter(a => a.data === d && a.status === 'concluido' && a.pago).reduce((t, a) => t + val(a), 0); });
  const mx = Math.max(1, ...porD), best = porD.indexOf(Math.max(...porD));
  const porS = S.servicos.map(s => ({ s, v: f.ags.filter(a => a.status === 'concluido' && a.pago).reduce((t, a) => t + valSrv(a, s.id), 0) })).sort((a, b) => b.v - a.v); const ms = Math.max(1, ...porS.map(x => x.v));
  const pct = Math.min(100, Math.round(f.rec / (S.meta || 1) * 100));
  return head('Financeiro', `<div class="ctl"><input type="month" id="mes" value="${m}" aria-label="Mês"><button class="btn p" data-act="desp">Nova despesa</button></div>`) +
    `<div class="kpis"><div class="kpi"><span>Receitas</span><b>${brl(f.rec)}</b><small>${f.mul || f.sin ? `inclui ${[f.mul && `${brl(f.mul)} de multas`, f.sin && `${brl(f.sin)} de sinais de quem não veio`].filter(Boolean).join(' e ')}` : 'atendimentos pagos'}</small></div><div class="kpi"><span>Despesas</span><b>${brl(f.dt)}</b><small>fixas e variáveis</small></div><div class="kpi"><span>Comissões</span><b>${brl(f.ct)}</b><small>da equipe</small></div><div class="kpi"><span>Lucro</span><b style="color:${f.lucro < 0 ? 'var(--red)' : 'inherit'}">${brl(f.lucro)}</b><small>${f.rec ? Math.round(f.lucro / f.rec * 100) : 0}% de margem</small></div></div>
  ${boxCaixa()}
  <div class="box"><h3>Meta do mês <button class="btn s" data-act="meta">Alterar meta</button></h3><div style="display:flex;justify-content:space-between;font-size:14px"><span>${brl(f.rec)} de ${brl(S.meta)}</span><b>${pct}%</b></div><div class="meter" style="height:12px"><i style="width:${pct}%"></i></div></div>
  <div class="cols"><div class="box"><h3>Faturamento por dia</h3><div class="colch">${porD.map((v, i) => `<i class="${i === best && v > 0 ? 'hi' : ''}" style="height:${v / mx * 100}%" title="Dia ${i + 1}: ${brl(v)}"></i>`).join('')}</div><div style="display:flex;justify-content:space-between;font-size:13px" class="mut"><span>1</span><span>${porD[best] > 0 ? `Melhor dia: ${best + 1}, ${brl(porD[best])}` : ''}</span><span>${nd}</span></div></div>
  <div class="box"><h3>Por serviço</h3><div class="bars">${porS.map(x => `<div class="br"><span>${esc(x.s.nome)}</span><div><i style="width:${x.v / ms * 100}%"></i></div><b>${brl(x.v)}</b></div>`).join('')}</div></div></div>
  <div class="box" style="padding-bottom:6px"><h3>Despesas do mês</h3><table class="stack"><thead><tr><th>Descrição</th><th>Tipo</th><th>Valor</th><th></th></tr></thead><tbody>${f.desp.map(d => `<tr><td>${esc(d.desc)}</td><td>${d.tipo === 'fixa' ? 'Fixa (todo mês)' : 'Variável'}</td><td>${brl(d.valor)}</td><td><button class="btn s perigo" data-act="deldesp" data-id="${d.id}" aria-label="Excluir despesa ${esc(d.desc)}">Excluir</button></td></tr>`).join('') || '<tr><td colspan="4" class="mut">Nenhuma despesa.</td></tr>'}</tbody></table></div>${S.cursos.length ? '<p class="mut nota">O dinheiro dos cursos não entra aqui. Veja em <a href="#cursosfin">Financeiro dos cursos</a>.</p>' : ''}`;
}
function boxFid() {
  const f = S.biz.fid;
  return `<div class="box" id="aj-fid"><h3 tabindex="-1">Cartão fidelidade</h3><p class="mut" style="margin-top:0">Cada atendimento concluído vira um selo. Ao completar a cartela, o ${seg().cli.toLowerCase()} ganha o prêmio. Cada pessoa tem um link para ver o próprio cartão, e o progresso vai junto na mensagem de retorno.</p>
  <form data-form="fid"><label class="chk"><input type="checkbox" name="ativa" ${f.ativa ? 'checked' : ''}> <span>Usar cartão fidelidade</span></label>
  <div class="grid2"><div><label for="fi-meta">Selos para ganhar</label><input id="fi-meta" name="meta" type="number" min="2" max="50" required value="${f.meta}"></div><div><label for="fi-premio">Prêmio</label><input id="fi-premio" name="premio" maxlength="80" placeholder="Ex.: uma esmaltação em gel grátis" value="${esc(f.premio)}"></div></div>
  <label>Quais serviços valem selo</label><p class="mut" style="font-size:13px;margin:0 0 6px">Nenhum marcado = todos valem.</p><div class="chks">${S.servicos.map(sv => `<label class="chk"><input type="checkbox" name="srv_${sv.id}" ${f.srvs.includes(sv.id) ? 'checked' : ''}> <span>${esc(sv.nome)}</span></label>`).join('')}</div>
  <label for="fi-desde">Contar atendimentos a partir de</label><input id="fi-desde" name="desde" type="date" value="${f.desde || today()}" style="max-width:220px"><p class="mut" style="font-size:13px;margin:4px 0 0">Use uma data antiga se quiser que os atendimentos que já aconteceram também contem.</p>
  <div class="acts" style="margin-top:14px"><button class="btn p">Salvar cartão</button></div></form></div>`;
}
const PRAZOS_SINAL = [[60, '1 hora'], [120, '2 horas'], [240, '4 horas'], [480, '8 horas'], [720, '12 horas'], [1440, '24 horas']], DEVOLVE = [[12, '12 horas antes'], [24, '24 horas antes'], [48, '48 horas antes'], [0, 'Não devolvo']];
function boxSinal() {
  const x = S.biz.sinal, op = (l, v, u) => (l.some(([k]) => k === v) ? l : [...l, [v, u]]).map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
  return `<div class="box" id="aj-sinal"><h3 tabindex="-1">Sinal para marcar</h3><p class="mut" style="margin-top:0">O ${seg().cli.toLowerCase()} escolhe o horário e paga uma parte por Pix, direto na sua conta. Você confere no banco e toca em "Sinal recebido". Sem pagar no prazo, o horário volta a ficar livre. Vale só para quem marca pelo seu link: quem você ou a equipe marca à mão não recebe pedido de sinal. Se combinar um sinal por fora, anote dentro do agendamento.</p>
  <form data-form="sinalcfg"><label class="chk"><input type="checkbox" name="ativo" ${x.ativo ? 'checked' : ''}> <span>Pedir sinal para marcar pelo link</span></label>
  <div class="grid2"><div><label for="si-pct">Quanto pedir (% do valor)</label><input id="si-pct" name="pct" type="number" min="1" max="100" required inputmode="numeric" value="${x.pct}"></div><div><label for="si-pix">Sua chave Pix</label><input id="si-pix" name="pix" maxlength="140" autocomplete="off" value="${esc(x.pix)}" aria-describedby="si-pd"></div>
  <div><label for="si-prazo">Prazo para pagar</label><select id="si-prazo" name="prazo">${op(PRAZOS_SINAL, x.prazo, durTxt(x.prazo))}</select></div><div><label for="si-dev">Devolver se a pessoa cancelar até</label><select id="si-dev" name="devolve">${op(DEVOLVE, x.devolve, x.devolve + ' horas antes')}</select></div></div>
  <p class="mut" id="si-pd" style="font-size:13px;margin:8px 0 0">Quem marcar um horário vê a sua chave. Se ela for o seu CPF, prefira criar uma chave aleatória no app do banco.${digits(S.biz.whats).length < 10 ? ' Cadastre também o WhatsApp do negócio, em Dados do negócio, para receber os comprovantes.' : ''}</p>
  <div class="acts" style="margin-top:14px"><button class="btn p">Salvar sinal</button></div></form></div>`;
}
function boxAuto() {
  const a = S.auto; if (!a) return '';
  const aceitos = S.clientes.filter(c => c.avL).length, cli = seg().cli.toLowerCase();
  return `<div class="box" id="aj-auto"><h3 tabindex="-1">Lembrete automático</h3><p class="mut" style="margin-top:0">Na véspera, das 9h às 20h, o Agendaí manda o lembrete pelo WhatsApp em nome de <b>${esc(S.biz.nome)}</b>. A pessoa confirma com um toque e a sua agenda já mostra.</p>
  <form data-form="auto"><label class="chk"><input type="checkbox" name="ligado" ${a.ligado ? 'checked' : ''}> <span>Mandar o lembrete da véspera sozinho</span></label>
  <p class="mut" style="font-size:13px;margin:8px 0 0">Só recebe quem aceitou, na página de agendamento ou na ficha. ${aceitos === 0 ? 'Ninguém aceitou ainda.' : `${aceitos} ${aceitos > 1 ? cli + 's já aceitaram' : cli + ' já aceitou'}.`} Os avisos saem do número do Agendaí, não do seu.</p>
  <p style="margin:12px 0 0"><b>${a.enviados} de ${a.limite}</b> lembretes usados neste mês.${a.enviados >= a.limite ? ' O limite acabou: até o mês virar, mande com um toque em Lembretes.' : ''}</p>${a.teste ? '<p class="mut" style="font-size:13px;margin:4px 0 0">Em teste: por enquanto só os telefones de teste recebem.</p>' : ''}
  <div class="acts" style="margin-top:14px"><button class="btn p">Salvar</button></div></form></div>`;
}
function boxModelos() {
  return `<div class="box" id="aj-msg"><h3 tabindex="-1">Mensagens prontas</h3><p class="mut" style="margin-top:0">O texto que já vem escrito quando você manda uma mensagem pelo app. Dá para ajustar cada envio na hora. Toque num campo e depois numa etiqueta para colocar o dado no lugar.</p>
  <div class="vars">${VARS.map(([k, t]) => `<button type="button" data-act="insvar" data-id="${k}" title="${t}">{${k}}</button>`).join('')}</div>
  <form data-form="modelos">${Object.entries(MODELOS).map(([k, [nome, quando]]) => `<label for="mod-${k}">${nome}</label><p class="mut" style="font-size:13px;margin:0 0 6px">${quando}</p><textarea id="mod-${k}" name="${k}" rows="5" style="width:100%;resize:vertical">${esc(modelo(k))}</textarea><p style="font-size:13px;margin:4px 0 8px"><button type="button" class="lnk sub" data-act="modpadrao" data-id="${k}">Voltar ao texto padrão</button></p>`).join('')}
  <div class="acts" style="margin-top:6px"><button class="btn p">Salvar mensagens</button></div></form></div>`;
}
// O celular guarda o ícone do dia da instalação e não troca sozinho (caso visto num iPhone em 31/12/2026)
function mIcone() {
  const iph = /iPhone|iPad/.test(navigator.userAgent), and = /Android/.test(navigator.userAgent), site = esc(location.host);
  const passos = (tit, l) => `${iph || and ? '' : `<h3 style="margin-top:16px">${tit}</h3>`}<ol class="ic-p">${l.map(x => `<li>${x}</li>`).join('')}</ol>`;
  const I = passos('iPhone', ['Segure o ícone antigo do app na tela inicial e toque em <b>Remover App</b> ou <b>Excluir Favorito</b>.', `Abra o <b>Safari</b> ou o <b>Chrome</b>, entre em <b>${site}</b> com seu e-mail e senha e espere a sua logo aparecer no alto da tela.`, 'No Safari, toque em <b>•••</b> ou no menu da página e em <b>Compartilhar</b>. No Chrome, toque em <b>Compartilhar</b>, ao lado do endereço.', 'Toque em <b>Adicionar à Tela de Início</b> (pode estar em <b>Ver Mais</b>) e em <b>Adicionar</b>.']);
  const D = passos('Android', ['Segure o ícone antigo do app na tela inicial e toque em <b>Desinstalar</b> ou <b>Remover</b>.', `Abra o <b>Chrome</b>, entre em <b>${site}</b> com seu e-mail e senha e espere a sua logo aparecer no alto da tela.`, 'Toque nos <b>três pontinhos</b> e em <b>Instalar e criar atalho</b> ou <b>Adicionar à tela inicial</b>.', 'Toque em <b>Instalar</b>.']);
  modal(`<h2>Logo no ícone do celular</h2><p style="margin-top:-6px">A logo já aparece dentro do app. O ícone que já estava na tela inicial não muda sozinho: é preciso instalar de novo. Seus dados não se perdem.</p>${iph ? I : and ? D : I + D}<div class="acts"><button type="button" class="btn p" data-act="close">Entendi</button></div>`);
}
const boxExcluir = () => `<div class="box" id="aj-excluir"><h3 tabindex="-1">Excluir conta</h3><p class="mut" style="margin-top:0">${dono() ? 'Apaga para sempre o seu login, o negócio e todos os dados dele.' : 'Apaga para sempre o seu login. Os atendimentos que você fez continuam com o negócio.'}</p><div class="acts"><button class="btn perigo" data-act="excluirconta">Excluir conta</button></div></div>`;
function vAjustes() {
  const b = S.biz;
  if (!gestor()) return head('Minha conta') + `<div class="box"><h3>Equipe</h3><p style="margin-top:0">Você faz parte da equipe de <b>${esc(b.nome)}</b> como ${PAPEL[S.papel].toLowerCase()}. Você marca horários na sua agenda, registra o que foi concluído e cuida das comandas dos seus atendimentos: valores, itens, descontos e pagamentos. O administrador vê o que você mudou. O restante fica com ele.</p></div><div class="box"><h3>Conta</h3><p class="mut" style="margin-top:0">${esc(user?.email)}</p><div class="acts">${S.lista.length > 1 ? '<button class="btn" data-act="trocarneg">Trocar de negócio</button>' : ''}<button class="btn" data-act="trocasenha">Trocar senha</button><button class="btn" data-act="sair">Sair</button></div></div>` + boxVersao() + boxExcluir();
  const atalhos = [['aj-dados', 'Negócio'], ['aj-sinal', 'Sinal'], ['aj-fid', 'Fidelidade'], ['aj-msg', 'Mensagens'], ...(S.auto ? [['aj-auto', 'Automático']] : []), ['aj-link', 'Link'], ['aj-plano', 'Plano'], ['aj-conta', 'Conta']];
  return head('Ajustes') + `<nav class="atalhos" aria-label="Seções de Ajustes">${atalhos.map(([id, t]) => `<button type="button" class="btn s" data-act="irpara" data-id="${id}">${t}</button>`).join('')}</nav><div class="box" id="aj-dados"><h3 tabindex="-1">Dados do negócio</h3>
  <div class="logo-up" style="margin-bottom:6px"><span class="logo-prev">${b.logo ? `<img src="${esc(b.logo)}" alt="Logo atual">` : `<span class="mono" aria-hidden="true">${esc(b.nome.charAt(0).toUpperCase())}</span>`}</span><div><b>Logo</b><p class="mut" style="font-size:13px;margin:2px 0 8px">Aparece no app, na página de agendamento e no cartão fidelidade, e vira o ícone quando o app é instalado no celular.</p><div class="acts"><label class="btn s ${b.logo ? '' : 'p'}" for="b-logo">${b.logo ? 'Trocar logo' : 'Colocar logo'}<input id="b-logo" class="sr" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label>${b.logo ? '<button class="btn s" data-act="semlogo">Remover</button><button type="button" class="btn s" data-act="icone">Mudar o ícone do celular</button>' : ''}</div></div></div>
  <form data-form="biz"><div class="grid2"><div><label for="b-nome">Nome</label><input id="b-nome" name="nome" required value="${esc(b.nome)}"></div><div><label for="b-tipo">Ramo</label><select id="b-tipo" name="tipo">${Object.entries(SEG).map(([k, s]) => `<option value="${k}" ${k === b.tipo ? 'selected' : ''}>${s.nome}</option>`).join('')}</select></div><div><label for="b-whats">WhatsApp</label><input id="b-whats" name="whats" inputmode="tel" value="${esc(b.whats)}"></div><div class="grid2"><div><label for="b-abre">Abre</label><input id="b-abre" type="time" name="abre" value="${b.abre}"></div><div><label for="b-fecha">Fecha</label><input id="b-fecha" type="time" name="fecha" value="${b.fecha}"></div></div></div>
  <label for="b-agpor">Na página de agendamento, o cliente escolhe primeiro</label><select id="b-agpor" name="agpor"><option value="servico" ${b.agendarPor !== 'profissional' ? 'selected' : ''}>O serviço (depois com quem)</option><option value="profissional" ${b.agendarPor === 'profissional' ? 'selected' : ''}>O profissional (depois os serviços e preços dele)</option></select>
  <label>Dias de atendimento</label><div class="acts">${DOW.map((d, i) => `<label style="display:flex;gap:6px;align-items:center;font-weight:500;margin:0 10px 0 0"><input type="checkbox" name="dia${i}" ${b.dias.includes(i) ? 'checked' : ''} style="width:20px;min-height:20px">${d}</label>`).join('')}</div>
  <div class="acts" style="margin-top:14px"><button class="btn p">Salvar</button></div></form></div>
  ${boxSinal()}${boxFid()}${boxModelos()}${boxAuto()}
  <div class="box" id="aj-link"><h3 tabindex="-1">Link de agendamento</h3><p class="mut" style="margin-top:0;overflow-wrap:anywhere">${esc(linkPublico())}</p><button class="btn s" data-act="copylink">Copiar link</button></div>
  ${S.ass ? boxPlano() : dono() ? boxPlanoOff() : ''}
  <div class="box" style="margin-top:24px" id="aj-conta"><h3 tabindex="-1">Conta</h3><p class="mut" style="margin-top:0">${esc(user?.email)}</p><div class="acts"><button class="btn" data-act="trocasenha">Trocar senha</button><button class="btn" data-act="sair">Sair</button></div></div>` + boxVersao() + boxExcluir();
}

/* ================= página pública (cliente sem login) ================= */
const proPub = id => P.pros.find(x => x.id === id);
const prosDo = srv => P.pros.filter(x => !x.servicos?.length || x.servicos.includes(srv));
// preço e tempo de um profissional num serviço (vazio = os do serviço)
const ppub = (x, s) => { const a = x?.precos?.[s.id] || {}; return { preco: a.preco != null ? +a.preco : +s.preco, dur: +a.dur || s.duracao_min }; };
const precoTxt = v => +v ? brl(v) : 'Sem custo';
const durTxt = m => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
const faixaPub = s => { const v = prosDo(s.id).map(p => ppub(p, s)); if (!v.length) v.push({ preco: +s.preco, dur: s.duracao_min }); const pa = Math.min(...v.map(x => x.preco)), pb = Math.max(...v.map(x => x.preco)), da = Math.min(...v.map(x => x.dur)), db_ = Math.max(...v.map(x => x.dur)); return { pa, pb, da, db: db_ }; };
const infoSrv = s => { const sel = P.pro !== 'any' ? proPub(P.pro) : null; if (sel) { const x = ppub(sel, s); return `${durTxt(x.dur)} · ${precoTxt(x.preco)}`; } const f = faixaPub(s); return `${f.da === f.db ? durTxt(f.da) : durTxt(f.da) + ' a ' + durTxt(f.db)} · ${f.pa === f.pb ? precoTxt(f.pa) : 'a partir de ' + brl(f.pa)}`; };
const avPub = (x, cls = '') => x?.foto ? `<img class="av ${cls}" src="${esc(x.foto)}" alt="">` : `<span class="av mono ${cls}" aria-hidden="true">${esc((x?.nome || '?').charAt(0).toUpperCase())}</span>`;
const P = { fixo: false, proOk: false, slug: null, neg: null, servicos: [], pros: [], srv: null, pro: 'any', data: null, hora: null, slots: [], carregandoSlots: false, ok: null, erro: null };
async function pubIniciar(slug) {
  P.slug = slug;
  const { data, error } = await db.rpc('pagina_publica', { p_slug: slug });
  if (error || !data) { P.erro = 'Não encontramos este link de agendamento.'; renderPub(); return; }
  P.fech = data.fechados || []; P.neg = data.negocio; P.servicos = data.servicos; P.pros = data.profissionais; document.title = P.neg.nome + ' · Agendar';
  const pf = new URLSearchParams(location.search).get('pro');
  if (pf && P.pros.some(x => x.id === pf)) { P.pro = pf; P.fixo = true; }
  aplicarMarca(P.neg.nome, P.neg.logo || '', '?agendar=' + encodeURIComponent(slug));
  renderPub();
}
async function pubSlots() {
  if (!P.srv || !P.data) return;
  P.carregandoSlots = true; P.hora = null; renderPub();
  const { data, error } = await db.rpc('horarios_livres', { p_slug: P.slug, p_servico: P.srv, p_dia: P.data, p_profissional: P.pro === 'any' ? null : P.pro });
  P.carregandoSlots = false;
  P.slots = error ? [] : [...new Set(data.map(x => x.horario.slice(0, 5)))].sort();
  if (error) falha(erroMsg(error));
  renderPub();
}
// se o profissional não trabalha no dia escolhido, limpa o dia
// dia em que pelo menos uma das pessoas atende e não fechou a agenda
const pubAberto = (d, pros) => pros.some(x => (x.dias || P.neg.dias_atendimento).includes(parse(d).getDay()) && !P.fech.some(b => (!b.pro || b.pro === x.id) && d >= b.de && d <= b.ate));
function pubAjustaDia() {
  if (P.data && !pubAberto(P.data, pubPros())) { P.data = null; P.hora = null; P.slots = []; }
}
const pubPros = () => P.pro !== 'any' ? [proPub(P.pro)].filter(Boolean) : P.srv ? prosDo(P.srv) : P.pros;
function renderPub() {
  const el = $('#pub');
  if (P.erro) { el.innerHTML = `<div class="ph"><h1>Agendaí</h1></div><p>${esc(P.erro)}</p>`; return; }
  if (!P.neg) { el.innerHTML = '<div class="loading">Carregando…</div>'; return; }
  const g = SEG[P.neg.tipo] || SEG.outros;
  const headH = `<div class="ph">${P.neg.logo ? `<img class="ph-logo" src="${esc(P.neg.logo)}" alt="">` : ''}<h1>${esc(P.neg.nome)}</h1><p>${g.nome} · atendimento das ${P.neg.abre.slice(0, 5)} às ${P.neg.fecha.slice(0, 5)}</p></div>`;
  if (P.ok) {
    el.innerHTML = headH + `<h2>Horário confirmado</h2><p style="font-size:18px">${esc(P.ok.servico)} com ${esc(P.ok.profissional)}<br><b>${DOW[parse(P.ok.data).getDay()]}, ${dBR(P.ok.data)} às ${P.ok.hora}</b>${P.ok.valor != null ? `<br><span class="mut" style="font-size:16px">Valor: ${precoTxt(P.ok.valor)}</span>` : ''}</p>${digits(P.neg.whatsapp).length >= 10 ? `<a class="btn p" style="width:100%;margin-bottom:10px" target="_blank" rel="noopener" href="${wa(P.neg.whatsapp, `Olá! Acabei de agendar ${P.ok.servico} com ${P.ok.profissional} para ${DOW[parse(P.ok.data).getDay()].toLowerCase()}, ${dBR(P.ok.data)} às ${P.ok.hora}. Meu nome é ${P.ok.nome}.`)}">Confirmar pelo WhatsApp</a>` : ''}<p class="mut">Guarde esta mensagem. Se precisar remarcar, fale com o estabelecimento.</p><button class="btn" data-act="pubnovo">Agendar outro horário</button>`; return;
  }
  const fx = P.fixo ? proPub(P.pro) : null, sn = P.neg.sinal;
  // "profissional primeiro": o cliente escolhe com quem e vê só os serviços e preços dessa pessoa
  const proPrim = !fx && P.neg.agendar_por === 'profissional' && P.pros.length > 1;
  const sel = P.pro !== 'any' ? proPub(P.pro) : null;
  const servs = (fx || (proPrim && sel)) ? P.servicos.filter(x => !(fx || sel).servicos?.length || (fx || sel).servicos.includes(x.id)) : P.servicos.filter(x => prosDo(x.id).length);
  const s = servs.find(x => x.id === P.srv);
  const aptos = s ? prosDo(s.id) : [];
  let n = 0; const tit = t => `<h3>${++n}. ${t}</h3>`;
  const optPro = (p, comPreco) => `<button class="opt optpro ${P.pro === p.id ? 'on' : ''}" data-act="ppro" data-id="${p.id}">${avPub(p)}<span><b>${esc(p.nome)}</b>${comPreco && s ? `<small>${durTxt(ppub(p, s).dur)} · ${precoTxt(ppub(p, s).preco)}</small>` : ''}${p.apresentacao ? `<small>${esc(p.apresentacao)}</small>` : ''}</span></button>`;
  const optQualquer = `<button class="opt ${P.pro === 'any' && (P.proOk || !proPrim) ? 'on' : ''}" data-act="ppro" data-id="any"><b>Qualquer profissional</b><small>primeiro horário livre</small></button>`;
  const blocoSrv = () => tit('Escolha o serviço') + (servs.length ? `<div class="opts">${servs.map(x => `<button class="opt ${P.srv === x.id ? 'on' : ''}" data-act="psrv" data-id="${x.id}"><b>${esc(x.nome)}</b><small>${infoSrv(x)}</small></button>`).join('')}</div>` : '<p class="mut">Nenhum serviço disponível.</p>');
  const blocoPro = () => proPrim ? tit('Com quem?') + `<div class="opts">${optQualquer}${P.pros.map(p => optPro(p, false)).join('')}</div>`
    : s && !fx ? tit('Com quem?') + `<div class="opts">${aptos.length > 1 ? optQualquer : ''}${aptos.map(p => optPro(p, true)).join('')}</div>` : '';
  const fs = s ? faixaPub(s) : null;
  const resumo = !s ? '' : sel ? `<p class="mut">${esc(s.nome)} com ${esc(sel.nome)}: <b>${precoTxt(ppub(sel, s).preco)}</b> · ${durTxt(ppub(sel, s).dur)}</p>` : fs.pa !== fs.pb ? `<p class="mut">O valor depende de quem atender: de ${brl(fs.pa)} a ${brl(fs.pb)}.</p>` : '';
  // o cliente sabe do sinal antes de marcar
  const pcts = !sn || !s ? null : sel ? [ppub(sel, s).preco] : [fs.pa, fs.pb], temSin = !!pcts && pcts[1 % pcts.length] > 0;
  const avisoSin = !temSin ? '' : `<div class="sn-av"><b>${pcts.length > 1 && pcts[0] !== pcts[1] ? `Sinal de ${sn.pct}% do valor` : `Sinal de ${brl(r2(pcts[0] * sn.pct / 100))}`} por Pix</b><p>O horário fica guardado por ${durTxt(sn.prazo_min)} e é confirmado depois do pagamento. O restante você paga no atendimento. ${regraSin(sn.devolve_h)}</p></div>`;
  const dias = Array.from({ length: P.fech.length ? 60 : 28 }, (_, i) => addD(today(), i)).filter(d => pubAberto(d, pubPros())).slice(0, 14);
  const cartaoPro = x => `<div class="pcard">${avPub(x, 'g')}<div><b>${esc(x.nome)}</b>${x.apresentacao ? `<small>${esc(x.apresentacao)}</small>` : ''}</div></div>`;
  el.innerHTML = headH + `
  ${fx ? `<div class="fixo">${cartaoPro(fx)}<button class="btn s" data-act="psoltar">Ver outros profissionais</button></div>` : ''}
  ${proPrim ? blocoPro() + (P.proOk ? blocoSrv() : '') : blocoSrv() + blocoPro()}
  ${s ? `${tit('Escolha o dia')}${dias.length ? `<div class="days">${dias.map(d => `<button class="opt ${P.data === d ? 'on' : ''}" data-act="pdata" data-id="${d}"><small>${DOW[parse(d).getDay()]}</small><b>${dBR(d)}</b></button>`).join('')}</div>` : '<p class="mut">Nenhum dia disponível nas próximas semanas.</p>'}` : ''}
  ${s && P.data ? `${tit('Horários livres')}${P.carregandoSlots ? '<p class="mut">Buscando horários…</p>' : P.slots.length ? `<div class="slots">${P.slots.map(h => `<button class="opt ${P.hora === h ? 'on' : ''}" data-act="phora" data-id="${h}">${h}</button>`).join('')}</div>` : '<p class="mut">Sem horários livres neste dia. Escolha outro.</p>'}` : ''}
  ${P.hora ? `${tit('Seus dados')}${resumo}${avisoSin}<form data-form="pub"><div class="grid2"><div><label for="p-nome">Nome</label><input id="p-nome" name="nome" required autocomplete="name"></div><div><label for="p-tel">WhatsApp</label><input id="p-tel" name="tel" required inputmode="tel" autocomplete="tel" placeholder="11 99999-0000"></div></div>
  <label class="chk" style="margin-top:14px"><input type="checkbox" name="aceite"> <span>Quero receber pelo WhatsApp avisos de retorno e promoções de ${esc(P.neg.nome)}. Posso cancelar quando quiser respondendo SAIR.</span></label>
  ${P.neg.lembrete_auto ? `<label class="chk" style="margin-top:10px"><input type="checkbox" name="lembrete"> <span>Quero receber pelo WhatsApp um lembrete na véspera dos meus horários, enviado pelo Agendaí em nome de ${esc(P.neg.nome)}. Posso parar respondendo SAIR.</span></label>` : ''}
  <p class="mut lgpd">Seu nome e WhatsApp são usados por ${esc(P.neg.nome)} para este agendamento e para lembrar você do horário, como prevê a Lei Geral de Proteção de Dados (LGPD). Avisos de retorno e promoções só chegam se você marcar a caixinha acima. <a href="privacidade.html" target="_blank" rel="noopener">Política de privacidade</a>.</p><div class="acts" style="margin-top:16px"><button class="btn p" style="width:100%">${temSin ? 'Guardar' : 'Confirmar'} ${esc(s.nome)} em ${dBR(P.data)} às ${P.hora}</button></div></form>` : ''}`;
}

/* ================= sinal do cliente (sem login): ?sinal=<id do agendamento> ================= */
const SN = { id: new URLSearchParams(location.search).get('sinal'), d: null, erro: null };
const regraSin = h => h ? `Se você cancelar até ${h} horas antes, o sinal é devolvido.` : 'Se você cancelar ou faltar, o sinal não é devolvido.';
async function sinalIniciar() {
  const { data, error } = await db.rpc('sinal_publico', { p_id: SN.id });
  if (error || !data) { if (!SN.d) SN.erro = 'Não encontramos este horário. Fale com o estabelecimento.'; }
  else { SN.erro = null; SN.d = data; document.title = `Seu horário · ${data.negocio.nome}`; }
  renderSinal();
}
function renderSinal() {
  const el = $('#pub');
  if (SN.erro) { el.innerHTML = `<div class="ph"><h1>Seu horário</h1></div><p style="margin-top:20px">${esc(SN.erro)}</p>`; return; }
  if (!SN.d) { el.innerHTML = '<div class="loading">Carregando…</div>'; return; }
  const k = SN.d, n = k.negocio, [dia, hora] = k.quando.split(' '), zap = digits(n.whatsapp).length >= 10, ate = k.ate ? k.ate.split(' ') : null;
  const falar = t => zap ? `<a class="btn" target="_blank" rel="noopener" href="${wa(n.whatsapp, t)}">Falar no WhatsApp</a>` : '', eu = `Olá! Sou ${k.cliente}. É sobre ${k.servico}, ${diaTxt(dia)} às ${hora}.`;
  const novo = `<a class="btn p" href="?agendar=${encodeURIComponent(n.slug)}">Escolher outro horário</a>`;
  const T = {
    aguardando: ['Falta pagar o sinal', `<div class="sn-card"><span>Sinal</span><strong>${brl(k.sinal)}</strong>${ate ? `<p>Pague até <b>${quando(ate[0])} às ${ate[1]}</b>. Depois disso o horário volta a ficar livre.</p>` : ''}
      <span id="sn-l">Chave Pix</span><div class="sn-pix"><code aria-labelledby="sn-l">${esc(k.pix)}</code><button class="btn s" data-act="copiapix">Copiar chave</button></div></div>
      <p>${+k.valor - k.sinal > 0 ? `O restante, ${brl(k.valor - k.sinal)}, você paga no atendimento. ` : ''}${regraSin(k.devolve_h)}</p>
      <button class="btn p sn-ok" data-act="sinalpago">${zap ? 'Já paguei, enviar comprovante' : 'Já paguei'}</button><p class="mut">Toque só depois de fazer o Pix.${zap ? ' O WhatsApp abre para você anexar o comprovante.' : ''} Esta página fica salva neste endereço.</p>`],
    avisado: ['Pagamento em conferência', `<p>${esc(n.nome)} vai conferir o Pix de <b>${brl(k.sinal)}</b> e confirmar. Seu horário continua guardado.</p><div class="acts">${zap ? `<a class="btn" target="_blank" rel="noopener" href="${wa(n.whatsapp, msgComprovante(k))}">Enviar comprovante de novo</a>` : ''}</div>`],
    confirmado: ['Horário confirmado', `${k.sinal > 0 ? `<p>Sinal de <b>${brl(k.sinal)}</b> recebido.${+k.valor - k.sinal > 0 ? ` Falta pagar ${brl(k.valor - k.sinal)} no atendimento.` : ''}</p><p class="mut">${regraSin(k.devolve_h)}</p>` : ''}<div class="acts">${falar(eu)}</div>`],
    vencido: ['O prazo do sinal venceu', `<p>O horário voltou a ficar livre. Se você já pagou, fale com ${esc(n.nome)}.</p><div class="acts">${novo}${falar(eu + ' Eu já paguei o sinal.')}</div>`],
    cancelado: ['Horário cancelado', `<div class="acts">${novo}${falar(eu)}</div>`],
    passou: ['Este horário já passou', `<div class="acts">${novo}${falar(eu)}</div>`]
  }[k.situacao];
  el.innerHTML = `<div class="ph">${n.logo ? `<img class="ph-logo" src="${esc(n.logo)}" alt="">` : ''}<h1>${esc(n.nome)}</h1><p>Olá, ${esc(k.cliente)}!</p></div><div class="sn" aria-live="polite"><h2>${T[0]}</h2><p class="sn-q">${esc(k.servico)} com ${esc(k.profissional)}<br><b>${diaTxt(dia)} às ${hora}</b></p>${T[1]}</div>`;
}
const msgComprovante = k => { const [d, h] = k.quando.split(' '); return `Olá! Sou ${k.cliente}. Paguei o sinal de ${brl(k.sinal)} para ${k.servico}, ${diaTxt(d)} às ${h}. Segue o comprovante:`; };
// quem foi ao app do banco e voltou vê a situação atual
document.addEventListener('visibilitychange', () => { if (SN.id && SN.d && !document.hidden) sinalIniciar(); });

/* ================= cartão fidelidade do cliente (sem login) ================= */
const K = { token: new URLSearchParams(location.search).get('cartao'), d: null, erro: null };
async function cartaoIniciar() {
  const { data, error } = await db.rpc('cartao_fidelidade', { p_token: K.token });
  if (error || !data) K.erro = 'Este cartão não está disponível. Fale com o estabelecimento.';
  else { K.d = data; document.title = `Cartão fidelidade · ${data.negocio.nome}`; aplicarMarca(data.negocio.nome, data.negocio.logo || '', '?cartao=' + encodeURIComponent(K.token)); }
  renderCartao();
}
function renderCartao() {
  const el = $('#pub');
  if (K.erro) { el.innerHTML = `<div class="ph"><h1>Cartão fidelidade</h1></div><p style="margin-top:20px">${esc(K.erro)}</p>`; return; }
  if (!K.d) { el.innerHTML = '<div class="loading">Carregando…</div>'; return; }
  const k = K.d, falta = k.meta - k.selos, pr = k.premio || 'um prêmio';
  const prox = k.proximo ? k.proximo.split(' ') : null;
  const zap = digits(k.negocio.whatsapp).length >= 10;
  el.innerHTML = `<div class="ph">${k.negocio.logo ? `<img class="ph-logo" src="${esc(k.negocio.logo)}" alt="">` : ''}<h1>${esc(k.negocio.nome)}</h1><p>Cartão fidelidade</p></div>
  <div class="cartao">
   <p class="k-oi">Olá, ${esc(k.cliente)}!</p>
   ${k.disponiveis ? `<div class="k-premio"><b>Você tem ${k.disponiveis > 1 ? k.disponiveis + ' prêmios' : 'um prêmio'} para usar</b><span>${esc(pr.charAt(0).toUpperCase() + pr.slice(1))}. Avise no próximo atendimento.</span></div>` : ''}
   <div class="k-card"><div class="k-top"><span>Seus selos</span><b>${k.selos} de ${k.meta}</b></div>${selosHtml(k, 'k-selos')}
   <p class="k-falta">${falta === 1 ? 'Falta <b>1 atendimento</b>' : `Faltam <b>${falta} atendimentos</b>`} para você ganhar <b>${esc(pr)}</b>.</p></div>
   ${k.servicos.length ? `<p class="mut">Valem selo: ${k.servicos.map(esc).join(', ')}.</p>` : ''}
   ${prox ? `<p class="k-prox">Seu próximo horário: <b>${DOW[parse(prox[0]).getDay()].toLowerCase()}, ${dBR(prox[0])} às ${prox[1]}</b></p>` : ''}
   <div class="acts k-acts"><a class="btn p" href="?agendar=${encodeURIComponent(k.negocio.slug)}">${prox ? 'Agendar outro horário' : 'Agendar meu horário'}</a>${zap ? `<a class="btn" target="_blank" rel="noopener" href="${wa(k.negocio.whatsapp, `Olá! Sou ${k.cliente} e estou vendo meu cartão fidelidade.`)}">Falar no WhatsApp</a>` : ''}</div>
   <p class="mut lgpd">Cada atendimento concluído vale um selo. O cartão se atualiza sozinho; guarde este link.</p>
  </div>`;
}

/* ================= modais ================= */
function modal(h) {
  const mb = $('#mbox');
  if ($('#modal').hidden) modal.volta = document.activeElement;
  mb.innerHTML = h; $('#modal').hidden = false;
  for (const x of ['app', 'pub', 'land', 'auth', 'bloq']) $('#' + x).inert = true;
  const t = mb.querySelector('h2'); if (t) { t.id = 'mtit'; mb.setAttribute('aria-labelledby', 'mtit'); } else mb.removeAttribute('aria-labelledby');
  mb.scrollTop = 0; mb.querySelector('input:not([type=hidden]):not(.sr),select,textarea,button')?.focus();
}
const close = () => {
  if ($('#modal').hidden) return;
  $('#modal').hidden = true; $('#mbox').innerHTML = '';
  for (const x of ['app', 'pub', 'land', 'auth', 'bloq']) $('#' + x).inert = false;
  const v = modal.volta; modal.volta = null;
  if (v && document.contains(v)) v.focus();
  else if (v?.dataset?.act) { const igual = document.querySelector(`:is(button,a,input,select)[data-act="${v.dataset.act}"]${v.dataset.id ? `[data-id="${v.dataset.id}"]` : ':not([data-id])'}`); (igual || $('#view h1'))?.focus(); }
};
// janela de mensagem: texto pronto para editar e abrir no WhatsApp
function mMsg(o) {
  ui.msg = o;
  modal(`<h2>${esc(o.titulo)}</h2><p class="mut" style="margin-top:0">${o.sub || 'Ajuste o texto do jeito que quiser. O WhatsApp abre com essa mensagem e você só aperta enviar.'}</p>
  <label for="l-txt">Mensagem</label><textarea id="l-txt" rows="8" style="width:100%;resize:vertical">${esc(o.padrao)}</textarea>
  <p class="mut" style="font-size:13px;margin:6px 0 0"><a href="#" data-act="msgpadrao">Voltar ao texto padrão</a>${gestor() ? ' · o texto padrão muda em <a href="#ajustes">Ajustes</a>' : ''}</p>
  <div class="acts" style="margin-top:16px"><button class="btn" data-act="close">${o.nao || 'Cancelar'}</button><button class="btn p" data-act="msgenviar">Abrir no WhatsApp</button></div>`);
  const t = $('#l-txt'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
}
// cartão fidelidade dentro da ficha do cliente
async function preencherFid(c) {
  const el = $('#fidbox'); if (!el) return;
  const k = await cartaoDe(c), box = $('#fidbox'); if (!box) return;
  if (!k) { box.innerHTML = '<p class="mut" style="margin:0">Não foi possível carregar o cartão agora.</p>'; return; }
  const falta = k.meta - k.selos, tel = digits(c.tel).length >= 10;
  box.innerHTML = `<div class="fid-h"><b>Cartão fidelidade</b><span class="mut">${k.selos} de ${k.meta}</span></div>${selosHtml(k)}
  <p style="margin:0">${k.disponiveis ? `<b>${k.disponiveis > 1 ? k.disponiveis + ' prêmios' : '1 prêmio'} para usar:</b> ${esc(k.premio)}` : `Faltam <b>${falta}</b> para ganhar ${esc(k.premio)}.`}</p>
  <div class="acts" style="margin-top:10px">${k.disponiveis ? `<button type="button" class="btn s p" data-act="resgatar" data-id="${c.id}">Registrar prêmio usado</button>` : ''}${tel ? `<button type="button" class="btn s" data-act="enviarcartao" data-id="${c.id}">Enviar cartão</button>` : ''}<button type="button" class="btn s" data-act="copycartao" data-id="${c.id}">Copiar link</button></div>`;
}
const foot = (del, rotulo = 'Excluir') => `<div class="acts">${del ? `<button type="button" class="btn perigo" data-act="${del}" style="margin-right:auto">${rotulo}</button>` : ''}<button type="button" class="btn" data-act="close">Cancelar</button><button class="btn p">Salvar</button></div>`;

// Novo agendamento serve para marcar e para registrar quem já foi atendido sem estar na agenda
const segQuando = ja => `<div class="seg2 ag-q" role="group" aria-label="Quando foi o atendimento"><button type="button" class="${ja ? '' : 'on'}" aria-pressed="${!ja}" data-act="agquando" data-id="vou">Vou atender</button><button type="button" class="${ja ? 'on' : ''}" aria-pressed="${ja}" data-act="agquando" data-id="ja">Já atendi</button></div>`;
const boxOutro = `<div id="a-outra" class="a-outra" hidden><label for="a-livre">Que horas começa?</label><input id="a-livre" name="livre" type="time" aria-describedby="a-fora"><p class="mut" id="a-fora" style="font-size:13px;margin:6px 0 0" aria-live="polite"></p></div>`;
function mAg(id, pre) {
  const a = id ? byId('ags', id) : null, d = a || { data: ui.dia < today() ? today() : ui.dia, pro: S.equipe[0]?.id, srv: S.servicos[0]?.id, cli: '', ...pre };
  if (!S.servicos.length || !S.equipe.length) { toast('Cadastre pelo menos um serviço e um profissional'); return; }
  const sin = sinDe(a);
  ui.procs = a ? extrasDe(a).map(i => ({ srv: i.ref, valor: +i.valor || 0, qtd: +i.qtd || 1, nome: i.nome, dur: +i.dur })) : (pre?.procs || []).map(x => ({ ...x }));
  modal(`<h2>${a ? 'Editar agendamento' : 'Novo agendamento'}</h2>${a ? '' : segQuando(false)}<form data-form="ag" data-id="${a?.id || ''}">
  <label for="a-cli">${seg().cli}</label><select id="a-cli" name="cli"><option value="">+ Novo ${seg().cli.toLowerCase()}</option>${S.clientes.map(c => `<option value="${c.id}" ${c.id === d.cli ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>
  <div id="a-novo" ${d.cli ? 'hidden' : ''} class="grid2"><div><label for="a-nn">Nome</label><input id="a-nn" name="nn" value="${esc(d.nn || '')}"></div><div><label for="a-nt">WhatsApp</label><input id="a-nt" name="nt" inputmode="tel" value="${esc(d.nt || '')}"></div></div>
  <div class="grid2"><div><label for="a-srv">Serviço</label><select id="a-srv" name="srv">${S.servicos.map(s => `<option value="${s.id}" ${s.id === d.srv ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></div><div><label for="a-pro">Profissional</label><select id="a-pro" name="pro">${S.equipe.map(p => `<option value="${p.id}" ${p.id === d.pro ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
  <div id="a-procs" class="procs"></div>
  <div><label for="a-data">Data</label><input id="a-data" type="date" name="data" value="${d.data}" required></div><div><label for="a-hora">Horário livre</label><select id="a-hora" name="hora" required></select></div>
  ${boxOutro}<div><label for="a-valor" id="a-vlab">Valor (R$)</label><input id="a-valor" name="valor" type="number" min="0" step="0.01" inputmode="decimal" aria-describedby="a-info"></div><div><label for="a-sinal">Sinal (R$)</label><input id="a-sinal" name="sinal" type="number" min="0" step="0.01" inputmode="decimal" placeholder="sem sinal" aria-describedby="a-sinfo"></div></div>
  <div id="a-sinp" hidden><label for="a-sinpago">O sinal já foi pago?</label><select id="a-sinpago" name="sinpago"><option value="">Ainda não</option>${Object.entries(FORMAS).map(([k, t]) => `<option value="${k}" ${k === sin.forma ? 'selected' : ''}>Sim · ${t}</option>`).join('')}</select></div><p class="mut" id="a-sinfo" style="font-size:13px;margin:8px 0 0" aria-live="polite"></p><p class="mut" id="a-info" style="font-size:13px;margin:8px 0 0" aria-live="polite"></p>${foot()}</form>`);
  if (sin.valor) $('#a-sinal').value = sin.valor.toFixed(2);
  boxProcs();
  poeValor(a ? base(a) : null);
  fillHoras(d.hora, a?.id);
}
// funcionário marca na própria agenda: digita o nome e o WhatsApp (não vê a lista de clientes nem os preços)
function mMeuAg() {
  modal(`<h2>Novo horário</h2><form data-form="meuag">
  <div class="grid2"><div><label for="m-nn">Nome</label><input id="m-nn" name="nn" required minlength="2" maxlength="120" autocomplete="off"></div><div><label for="m-nt">WhatsApp</label><input id="m-nt" name="nt" type="tel" inputmode="tel" required autocomplete="off" placeholder="DDD e número"></div></div>
  <label for="m-srv">Serviço</label><select id="m-srv" name="srv">${S.meusServ.map(s => `<option value="${s.id}">${esc(s.nome)} · ${durTxt(s.dur)}</option>`).join('')}</select>
  <div class="grid2"><div><label for="m-data">Data</label><input id="m-data" type="date" name="data" value="${ui.dia < today() ? today() : ui.dia}" min="${today()}" max="${addD(today(), 180)}" required></div><div><label for="m-hora">Horário livre</label><select id="m-hora" name="hora"></select></div>${boxOutro}</div>
  <p class="mut" style="font-size:13px;margin:8px 0 0">O horário entra na sua agenda e o administrador vê que foi você quem marcou.</p>
  <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn p">Marcar horário</button></div></form>`);
  fillMeuAg();
}
function fillMeuAg() {
  const f = $('#mbox form[data-form=meuag]'); if (!f) return;
  const d = f.data.value, l = d ? slots(d, S.meuPro, S.meusServ.find(s => s.id === f.srv.value)?.dur || 30) : [], antes = f.hora.value;
  f.hora.innerHTML = (l.length ? l.map(h => `<option ${h === antes ? 'selected' : ''}>${h}</option>`).join('') : `<option value="">${!d ? 'Escolha a data' : diaFechado(d, S.meuPro) ? 'Sua agenda está fechada neste dia' : trabalha(S.meuPro, d) ? 'Sem horários livres' : 'Você está de folga neste dia'}</option>`)
    + (d ? `<option value="outro" ${antes === 'outro' ? 'selected' : ''}>Outro horário…</option>` : '');
  poeOutro();
}
// fechar a agenda: o dia todo (um ou vários dias) ou só um horário
const segFecha = h => `<div class="seg2 ag-q" role="group" aria-label="O que fechar"><button type="button" class="${h ? '' : 'on'}" aria-pressed="${!h}" data-act="fechatipo" data-id="dia">O dia todo</button><button type="button" class="${h ? 'on' : ''}" aria-pressed="${h}" data-act="fechatipo" data-id="hora">Só um horário</button></div>`;
function mFechar() {
  const g = gestor(), d = ui.dia < today() ? today() : ui.dia, max = addD(today(), 366), fut = S.bloqs.filter(b => b.ate >= today()).sort((a, b) => (a.de + a.ini).localeCompare(b.de + b.ini));
  modal(`<h2>Fechar horário</h2>${segFecha(false)}<form data-form="fechar" data-tipo="dia">
  ${g && S.equipe.length > 1 ? `<label for="f-pro">Agenda de quem</label><select id="f-pro" name="pro"><option value="">Toda a equipe</option>${S.equipe.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select>` : ''}
  <div class="grid2" id="f-dias"><div><label for="f-de">Primeiro dia</label><input id="f-de" type="date" name="de" value="${d}" min="${today()}" max="${max}" required></div><div><label for="f-ate">Último dia</label><input id="f-ate" type="date" name="ate" value="${d}" min="${today()}" max="${max}"></div></div>
  <div class="grid2" id="f-horas" hidden><div><label for="f-ini">Das</label><input id="f-ini" type="time" name="ini" value="12:00"></div><div><label for="f-fim">Às</label><input id="f-fim" type="time" name="fim" value="13:00"></div></div>
  <label for="f-mot">Motivo <span class="mut" style="font-weight:400">(opcional, só a equipe vê)</span></label><input id="f-mot" name="motivo" maxlength="80" autocomplete="off" placeholder="Ex.: feriado, médico, almoço">
  <div id="f-inf" class="f-inf" aria-live="polite"></div>
  <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn p">Fechar agenda</button></div></form>
  ${fut.length ? `<h3 style="margin-top:22px">Já fechados</h3>${fut.slice(0, 30).map(b => `<div class="row"><div class="g"><b>${bloqDia(b)}, ${bloqHora(b)}</b><small>${esc([g && S.equipe.length > 1 ? (b.pro ? bloqQuem(b) : 'Toda a equipe') : '', b.motivo, b.abre ? '' : 'fechado pelo administrador'].filter(Boolean).join(' · '))}</small></div>${b.abre ? `<button type="button" class="btn s" data-act="abrirag" data-id="${b.id}" aria-label="Abrir a agenda: ${bloqDia(b)}, ${bloqHora(b)}">Abrir</button>` : ''}</div>`).join('')}` : ''}`);
  infoFecha();
}
// diz em uma frase o que vai fechar e quem já está marcado nesse período
function infoFecha() {
  const f = $('#mbox form[data-form=fechar]'); if (!f) return;
  const h = f.dataset.tipo === 'hora', de = f.de.value, ate = h ? de : f.ate.value || de, pro = f.pro ? f.pro.value : gestor() ? '' : S.meuPro, el = $('#f-inf');
  if (!de || ate < de || (h && !(f.ini.value && f.fim.value > f.ini.value))) { el.innerHTML = ''; return; }
  const quem = !gestor() ? 'Sua agenda' : !pro ? (S.equipe.length > 1 ? 'A agenda de toda a equipe' : 'A agenda') : `A agenda de ${byId('equipe', pro).nome.split(' ')[0]}`;
  const i = h ? tm(f.ini.value) : 0, j = h ? tm(f.fim.value) : 1440, l = S.ags.filter(a => a.status === 'marcado' && a.data >= de && a.data <= ate && (!pro || a.pro === pro) && tm(a.hora) < j && tm(a.hora) + durDe(a) > i && (a.data > today() || tm(a.hora) + durDe(a) > nowMin())).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  el.innerHTML = `<p>${esc(quem)} fica fechada ${de === ate ? `em ${dBR(de)}` : `de ${dBR(de)} a ${dBR(ate)}`}, ${h ? `das ${f.ini.value} às ${f.fim.value}` : 'o dia todo'}. ${h ? 'Esse horário não aparece' : de === ate ? 'Esse dia não aparece' : 'Esses dias não aparecem'} no link.</p>${l.length ? `<div class="f-av"><b>${l.length === 1 ? 'Já tem 1 pessoa marcada nesse período' : `Já tem ${l.length} pessoas marcadas nesse período`}</b><p>${l.slice(0, 4).map(a => `${esc(primeiro(byId('clientes', a.cli) || { nome: '' }))}, ${dBR(a.data)} às ${a.hora}`).join(' · ')}${l.length > 4 ? ` · e mais ${l.length - 4}` : ''}. Fechar não cancela: ${gestor() ? 'mude o horário ou cancele na agenda, se precisar.' : 'mude o horário na agenda ou fale com o administrador.'}</p></div>` : ''}`;
}
async function abreBloq(b) {
  if (!await q(db.rpc('abrir_agenda', { p_id: b.id }))) return;
  close(); await recarregar();
  toast('Agenda aberta', { desfazer: async () => { if (await q(db.rpc('fechar_agenda', { p_negocio: S.biz.id, p_profissional: b.pro || null, p_de: b.de < today() ? today() : b.de, p_ate: b.ate, p_ini: b.ini || null, p_fim: b.fim || null, p_motivo: b.motivo }))) await recarregar(); } });
}
// procedimentos a mais no mesmo horário (ui.procs), em Novo agendamento, Editar e Já atendi
const PROC_MAX = 5, durProc = (pro, x) => byId('servicos', x.srv) ? durSrv(pro, x.srv) : x.dur || 30;
const durForm = f => durSrv(f.pro.value, f.srv.value) + (ui.procs || []).reduce((t, x) => t + durProc(f.pro.value, x), 0);
const somaProcs = () => r2((ui.procs || []).reduce((t, x) => t + (+x.valor || 0) * (x.qtd || 1), 0));
const fazTudo = f => fazServico(f.pro.value, f.srv.value) && (ui.procs || []).every(x => !byId('servicos', x.srv) || fazServico(f.pro.value, x.srv));
const itensProcs = pro => (ui.procs || []).map(x => ({ tipo: 'servico', ref: x.srv, nome: byId('servicos', x.srv)?.nome || x.nome, valor: Math.max(0, r2(x.valor)), qtd: x.qtd || 1, dur: durProc(pro, x) }));
function boxProcs() {
  const el = $('#a-procs'), f = $('#mbox form'); if (!el || !f) return; const l = ui.procs || [], cv = !!f.elements.valor;
  el.innerHTML = l.map((x, i) => `<div class="proc"><div class="proc-s"><label for="px${i}">${i + 2}º procedimento</label><select id="px${i}" data-proc="${i}">${byId('servicos', x.srv) ? '' : `<option value="${esc(x.srv)}" selected>${esc(x.nome || 'Serviço removido')}</option>`}${S.servicos.map(s => `<option value="${s.id}" ${s.id === x.srv ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></div>${cv ? `<div class="proc-v"><label for="pxv${i}">Valor (R$)</label><input id="pxv${i}" data-procv="${i}" type="number" min="0" step="0.01" inputmode="decimal" value="${r2(x.valor).toFixed(2)}"></div>` : ''}<button type="button" class="btn" data-act="procdel" data-id="${i}" aria-label="Tirar o ${i + 2}º procedimento">Tirar</button></div>`).join('')
    + (l.length < PROC_MAX ? `<button type="button" class="btn s" data-act="procadd">Adicionar ${l.length ? 'outro ' : ''}procedimento</button>` : '');
}
// depois de mudar procedimento, serviço, profissional ou dia: refaz valores, fim e horários livres
function procMudou() {
  const f = $('#mbox form'); if (!f) return; if (f.dataset.form === 'balcao') { poeFim(); return; }
  const ign = f.dataset.id || undefined, sua = horaSua(f), h = f.hora.value || sua, ok = h && f.data.value && fazTudo(f) && (h === sua || cabe(f.data.value, f.pro.value, h, durForm(f), ign));
  if (h === 'outro') { poeSinal(); fillHoras('outro', ign); return; }
  poeSinal(); fillHoras(ok ? h : null, ign, !ok && (h || f.hora.options[0]?.text === 'Escolha o horário'));   // o horário escolhido não coube: a pessoa escolhe outro, o app não troca sozinho
}
// ao editar, a hora que já era da pessoa vale mesmo se já começou ou passa do expediente, desde que não encoste em outro horário
const horaSua = f => { const a = byId('ags', f.dataset.id); return a && a.data === f.data.value && a.pro === f.pro.value && !busy(a.data, a.pro, tm(a.hora), durForm(f), a.id) ? a.hora : ''; };
function infoAg() {
  const f = $('#mbox form'), inf = $('#a-info'); if (!inf || !f?.elements.valor) return; const n = (ui.procs || []).length, quem = byId('equipe', f.pro.value)?.nome.split(' ')[0];
  $('#a-vlab').textContent = n ? `Valor de ${byId('servicos', f.srv.value)?.nome || 'serviço'} (R$)` : 'Valor (R$)';
  const a = byId('ags', f.dataset.id), fim = a && tm(a.hora) + durForm(f), px = a && a.data === f.data.value && a.pro === f.pro.value && S.ags.filter(x => x.id !== a.id && x.pro === a.pro && x.data === a.data && x.status !== 'cancelado' && tm(x.hora) >= tm(a.hora) && tm(x.hora) < fim).sort((x, y) => x.hora.localeCompare(y.hora))[0];
  inf.innerHTML = (px && fazTudo(f) ? `<b>Das ${a.hora} até ${hm(fim)} não cabe:</b> ${esc(byId('clientes', px.cli)?.nome || 'outra pessoa')} está às ${px.hora}. Escolha outro horário ou mude o horário dela antes.<br>` : '') + (!fazTudo(f) ? '' : n ? `<b>Total: ${brl((+f.elements.valor.value || 0) + somaProcs())} · ${durTxt(durForm(f))}</b> com ${esc(quem)}. A agenda fica reservada pelo tempo dos ${n + 1} procedimentos.`
    : `Preço normal com ${esc(quem)}: ${brl(precoDe(f.pro.value, f.srv.value))} · ${durSrv(f.pro.value, f.srv.value)} min. Mudar o valor aqui vale só para este horário.`);
}
// valor do agendamento: começa no preço de quem atende e o administrador pode combinar outro
function poeValor(v) { const f = $('#mbox form'), c = f?.elements.valor; if (c) c.value = r2(v ?? precoDe(f.pro.value, f.srv.value)).toFixed(2); poeSinal(); }
// marcado à mão nasce sem sinal; só tem se alguém digitar (a porcentagem de Ajustes vale para o link)
function poeSinal() {
  const f = $('#mbox form'), c = f?.elements.sinal; if (!c || !f.elements.sinpago) return;
  const v = r2(c.value), pago = f.elements.sinpago.value, a = byId('ags', f.dataset.id), falta = r2((+f.elements.valor.value || 0) + somaProcs() - v); infoAg();
  $('#a-sinp').hidden = !(v > 0);
  $('#a-sinfo').textContent = !(v > 0) ? 'Se a pessoa não vai pagar sinal, deixe o campo vazio.'
    : pago ? `O horário fica confirmado.${falta > 0 ? ` Falta receber ${brl(falta)} no atendimento.` : ''}`
    : a && sinPend(a) && a.sinAv ? 'A pessoa disse que pagou. Confira no app do seu banco.'
    : a && sinPend(a) && a.sinAte ? `Sem pagar até ${ateTxt(a.sinAte)}, o horário volta a ficar livre.`
    : S.biz.sinal.ativo && a?.origem === 'link' && !sinPend(a) ? `O horário fica guardado por ${durTxt(S.biz.sinal.prazo)}. Sem pagar, volta a ficar livre.`
    : 'O horário fica guardado, sem prazo para pagar. Quando o dinheiro entrar, marque aqui como pago.';
}
// sinal que vale hoje no horário (o devolvido não conta) e como foi pago; forma vazia = ainda não pagou
const sinDe = a => ({ valor: a && !a.sinDev ? +a.sinal || 0 : 0, forma: a && sinRec(a) ? a.sinForma : '' });
// o que muda no banco quando o sinal é editado no agendamento; nada, se ficou igual
function mudaSinal(old, valor, forma) {
  const antes = sinDe(old), agora = new Date().toISOString(); if (!valor) forma = '';
  if (valor === antes.valor && forma === antes.forma) return {};
  if (!valor) return { sinal: 0 };   // o banco limpa o resto
  const u = { sinal: valor };
  if (forma !== antes.forma) Object.assign(u, forma ? { sinal_forma: forma, sinal_em: antes.forma ? old.sinEm : agora } : { sinal_em: null });
  if (old?.sinDev || (antes.forma && !forma)) Object.assign(u, { sinal_devolvido_em: null, sinal_avisado_em: null, sinal_ate: null });   // recomeça: o prazo antigo pode já ter passado
  if (antes.valor && valor !== antes.valor) Object.assign(u, { sinal_mudou_em: agora, sinal_mudou_por: byId('equipe', S.meuPro)?.nome || 'Administrador' });
  return u;
}
// a hora escolhida ainda serve depois de trocar serviço, profissional ou dia?
const cabe = (data, pro, hora, dur, ign) => { const h = horaPro(pro), m = tm(hora); return trabalha(pro, data) && m >= tm(h.abre) && m + dur <= tm(h.fecha) && (data !== today() || m > nowMin()) && !busy(data, pro, m, dur, ign); };
// "Outro horário": o administrador marca fora do expediente ou na folga, e a profissional também, só na própria agenda. Só não passa por cima de outro atendimento, de curso nem de agenda fechada
function outroHorario(f) {
  const g = gestor(), h = f.livre.value, data = f.data.value, pro = g ? f.pro.value : S.meuPro, quem = byId('equipe', pro)?.nome.split(' ')[0] || '', id = f.dataset.id || undefined; if (!h || !data) return { txt: 'Digite a hora. Pode ser fora do expediente ou em dia de folga.' };
  const m = tm(h), dur = g ? durForm(f) : S.meusServ.find(s => s.id === f.srv.value)?.dur || 30, fim = m + dur, e = horaPro(pro), a = byId('ags', id), dela = a && a.data === data && a.hora === h;
  if (!dela && (data < today() || (data === today() && m <= nowMin()))) return { erro: id ? 'Essa hora já passou. Escolha outra.' : `Essa hora já passou. Se a pessoa já foi atendida, use ${g ? '"Já atendi", no alto' : '"Nova comanda"'}.` };
  if (fim > 1440) return { erro: `Com ${durTxt(dur)}, o atendimento passaria da meia-noite.` };
  const x = S.ags.find(y => y.id !== id && y.pro === pro && y.data === data && y.status !== 'cancelado' && m < tm(y.hora) + durDe(y) && fim > tm(y.hora));
  if (x) return { erro: `${g ? quem : 'Você'} já tem ${byId('clientes', x.cli)?.nome || 'outro atendimento'} das ${x.hora} às ${hm(tm(x.hora) + durDe(x))}. Escolha outra hora.` };
  const c = temFechado(data, pro, m, dur); if (c) return { erro: c.bloq ? (g ? 'A agenda está fechada nesse horário. Abra a agenda antes ou escolha outra hora.' : 'Sua agenda está fechada nesse horário. Escolha outra hora.') : `A agenda está fechada nesse horário por causa do curso ${c.nome}.` };
  const fora = !trabalha(pro, data) ? (g ? `É dia de folga de ${quem}.` : 'É seu dia de folga.') : m < tm(e.abre) || fim > tm(e.fecha) ? `Fora do ${g ? `expediente de ${quem}` : 'seu expediente'} (${e.abre} às ${e.fecha}).` : '';
  return { txt: `Vai das ${h} às ${hm(fim)}. ${fora}${fora ? ' Pode salvar assim mesmo.' : ''}`.trim() };
}
function poeOutro() {
  const f = $('#mbox form[data-form=ag],#mbox form[data-form=meuag]'); if (!f) return; const on = f.hora.value === 'outro'; $('#a-outra').hidden = !on; f.livre.required = on; if (!on) return;
  const r = outroHorario(f), el = $('#a-fora'); el.textContent = r.erro || r.txt; el.classList.toggle('erro', !!r.erro);
}
function fillHoras(keep, ign, perdeu) {
  const f = $('#mbox form'); if (!f) return; const l = fazTudo(f) ? slots(f.data.value, f.pro.value, durForm(f), ign) : [];
  infoAg();
  const sua = fazTudo(f) && horaSua(f); if (sua && !l.includes(sua)) l.push(sua);
  if (keep && keep !== 'outro' && !l.includes(keep)) l.push(keep);
  l.sort();
  const motivo = !fazTudo(f) ? `Este profissional não faz ${ui.procs?.length ? 'todos estes procedimentos' : 'este serviço'}` : !trabalha(f.pro.value, f.data.value) ? 'Folga do profissional neste dia' : diaFechado(f.data.value, f.pro.value) ? 'Agenda fechada neste dia' : 'Sem horários livres';
  f.hora.innerHTML = (l.length ? (perdeu ? '<option value="">Escolha o horário</option>' : '') + l.map(h => `<option ${h === keep ? 'selected' : ''}>${h}</option>`).join('') : `<option value="">${motivo}</option>`)
    + (fazTudo(f) ? `<option value="outro" ${keep === 'outro' ? 'selected' : ''}>Outro horário…</option>` : '');
  poeOutro();
}
function mCli(id) {
  const c = id ? byId('clientes', id) : { nome: '', tel: '', nasc: '', ficha: '', notas: '' }, s = id ? cliStats(c) : null;
  modal(`<h2>${id ? esc(c.nome) : 'Novo ' + seg().cli.toLowerCase()}</h2>${s ? `<p class="mut" style="margin-top:0">${s.vis} visitas · ${brl(s.tot)} gastos · ${s.falt} faltas${s.pend ? ` · <b style="color:var(--red)">${brl(s.pend)} de multa pendente</b>` : ''}</p>` : ''}
  <form data-form="cli" data-id="${id || ''}"><div class="grid2"><div><label for="c-nome">Nome</label><input id="c-nome" name="nome" required value="${esc(c.nome)}"></div><div><label for="c-tel">WhatsApp</label><input id="c-tel" name="tel" inputmode="tel" value="${esc(c.tel)}"></div><div><label for="c-nasc">Aniversário</label><input id="c-nasc" type="date" name="nasc" value="${esc(c.nasc)}"></div></div>
  <label for="c-ficha">${seg().ficha}</label><textarea id="c-ficha" name="ficha" placeholder="Alergias, preferências, observações importantes">${esc(c.ficha)}</textarea>
  <label for="c-notas">Anotações</label><textarea id="c-notas" name="notas" style="min-height:60px">${esc(c.notas)}</textarea>
  <label class="chk" style="margin-top:14px"><input type="checkbox" name="avisos" ${c.av ? 'checked' : ''}> <span>Aceitou receber avisos de retorno e promoções pelo WhatsApp</span></label>
  <p class="mut" style="font-size:13px;margin:4px 0 0">${c.av && c.avEm ? `Aceite registrado em ${dBR(c.avEm.slice(0, 10))}/${c.avEm.slice(2, 4)} ${c.avOrig === 'link' ? 'pelo link de agendamento' : 'no app'}.` : 'Só marque se a pessoa concordou. Sem aceite, mande apenas lembretes do horário marcado.'}</p>
  ${S.auto ? `<label class="chk" style="margin-top:10px"><input type="checkbox" name="lembrete" ${c.avL ? 'checked' : ''}> <span>Aceitou receber o lembrete automático dos horários, enviado pelo WhatsApp do Agendaí</span></label>${c.avL && c.avLEm ? `<p class="mut" style="font-size:13px;margin:4px 0 0">Aceite registrado em ${dBR(c.avLEm.slice(0, 10))}/${c.avLEm.slice(2, 4)} ${c.avLOrig === 'link' ? 'pelo link de agendamento' : 'no app'}.</p>` : ''}` : ''}
  ${id && S.biz.fid.ativa ? '<div class="fid" id="fidbox"><p class="mut" style="margin:0">Carregando cartão fidelidade…</p></div>' : ''}
  ${s && s.as.length ? `<h3 style="margin-top:16px">Histórico</h3>${[...s.as].sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora)).slice(0, 8).map(a => `<div class="row"><span class="t">${dBR(a.data)}</span><div class="g">${esc(nomesSrv(a))}<small>${esc(byId('equipe', a.pro)?.nome)}</small></div><span class="chip ${a.status}">${ST[a.status]}</span></div>`).join('')}` : ''}
  ${foot(id && gestor() ? 'delcli' : '', 'Excluir cadastro')}</form>`);
  if (id && S.biz.fid.ativa) preencherFid(c);
}
const mSrv = id => { const s = id ? byId('servicos', id) : { nome: '', dur: 60, preco: 0, ret: null }; modal(`<h2>${id ? 'Editar' : 'Novo'} serviço</h2><form data-form="srv" data-id="${id || ''}"><label for="s-nome">Nome</label><input id="s-nome" name="nome" required value="${esc(s.nome)}"><div class="grid2"><div><label for="s-dur">Duração (min)</label><input id="s-dur" type="number" min="5" step="5" name="dur" value="${s.dur}"></div><div><label for="s-preco">Preço (R$)</label><input id="s-preco" type="number" min="0" step="0.01" name="preco" value="${s.preco}"></div></div><label for="s-ret">Volta em quantos dias? <span class="mut" style="font-weight:400">(opcional)</span></label><input id="s-ret" type="number" min="1" max="365" name="ret" inputmode="numeric" placeholder="Ex.: 21" value="${s.ret || ''}"><p class="mut" style="font-size:13px;margin:4px 0 0">Para serviços que precisam ser refeitos, como manutenção do gel ou corte. O ${seg().cli.toLowerCase()} aparece em Lembretes &gt; Hora de voltar quando o prazo chegar. Deixe vazio se não precisa.</p>${gestor() && S.equipe.length ? `<h3 style="margin-top:18px">Quem faz e quanto cobra</h3><p class="mut" style="font-size:13px;margin:0 0 6px">Deixe preço ou tempo vazio para usar o do serviço.</p><input type="hidden" name="pxp" value="1"><div class="pxp"><div class="pxp-r pxp-h" aria-hidden="true"><span>Profissional</span><span>Preço (R$)</span><span>Tempo (min)</span></div>${S.equipe.map(p => { const aj = id ? ajPro(p.id, id) : {}, faz = id ? fazServico(p.id, id) : !p.servs.length; return `<div class="pxp-r"><label class="chk" style="margin:0"><input type="checkbox" name="fz_${p.id}" ${faz ? 'checked' : ''}> <span>${esc(p.nome)}</span></label><input name="pp_${p.id}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="igual" value="${aj.preco ?? ''}" aria-label="Preço de ${esc(p.nome)} em reais"><input name="pd_${p.id}" type="number" min="5" max="720" step="5" inputmode="numeric" placeholder="igual" value="${aj.dur ?? ''}" aria-label="Tempo de ${esc(p.nome)} em minutos"></div>`; }).join('')}</div>` : ''}${foot(id ? 'delsrv' : '', 'Remover serviço')}</form>`); };
function mPro(id) {
  const p = id ? byId('equipe', id) : { nome: '', com: 40, foto: '', apres: '', whats: '', dias: null, abre: '', fecha: '', servs: [], precos: {} }, h = id ? horaPro(id) : { abre: S.biz.abre, fecha: S.biz.fecha, dias: S.biz.dias };
  modal(`<h2>${id ? 'Perfil de ' + esc(p.nome.split(' ')[0]) : 'Novo profissional'}</h2><form data-form="pro" data-id="${id || ''}">
  <div class="logo-up"><span class="logo-prev redondo" id="e-prev">${p.foto ? `<img src="${esc(p.foto)}" alt="">` : `<span class="mono" aria-hidden="true">${esc((p.nome || '?').charAt(0).toUpperCase())}</span>`}</span><div><b>Foto</b><p class="mut" style="font-size:13px;margin:2px 0 8px">Aparece para o cliente na hora de escolher com quem agendar.</p><div class="acts"><label class="btn s" for="e-foto">${p.foto ? 'Trocar foto' : 'Colocar foto'}<input id="e-foto" class="sr" name="foto" type="file" accept="image/png,image/jpeg,image/webp"></label>${p.foto ? '<label class="chk" style="margin:0"><input type="checkbox" name="semfoto"> <span>Tirar foto</span></label>' : ''}</div></div></div>
  <div class="grid2"><div><label for="e-nome">Nome</label><input id="e-nome" name="nome" required maxlength="60" value="${esc(p.nome)}"></div><div><label for="e-whats">WhatsApp</label><input id="e-whats" name="whats" inputmode="tel" value="${esc(p.whats)}" placeholder="11 99999-0000"></div></div>
  <label for="e-apres">Apresentação <span class="mut" style="font-weight:400">(opcional)</span></label><input id="e-apres" name="apres" maxlength="160" value="${esc(p.apres)}" placeholder="Ex.: Especialista em loiro e mechas">
  <label for="e-com">Comissão (%)</label><input id="e-com" type="number" min="0" max="100" name="com" value="${p.com}" style="max-width:160px">
  <label>Serviços, preços e tempos</label><p class="mut" style="font-size:13px;margin:0 0 6px">Marque o que ${id ? esc(p.nome.split(' ')[0]) : 'a pessoa'} faz. Preço ou tempo vazio = o do serviço. Não está na lista? Cadastre primeiro em Serviços.</p>${tabPrecos(id ? p : null)}
  <label>Dias de trabalho</label><div class="chks">${S.biz.dias.slice().sort().map(d => `<label class="chk"><input type="checkbox" name="dia${d}" ${h.dias.includes(d) ? 'checked' : ''}> <span>${DOW[d]}</span></label>`).join('')}</div>
  <div class="grid2" style="max-width:360px"><div><label for="e-abre">Começa</label><input id="e-abre" type="time" name="abre" value="${h.abre}"></div><div><label for="e-fecha">Termina</label><input id="e-fecha" type="time" name="fecha" value="${h.fecha}"></div></div>
  ${id && dono() && byId('equipe', id).uid !== user.id ? (() => { const c = S.convites.find(x => x.pro === id), pr = byId('equipe', id), st = !c ? (pr.uid ? 'Já entra no app.' : 'Ainda não tem login no app.') : c.aceito ? `Entra com ${esc(c.email)}.` : `Convite enviado para ${esc(c.email)}, aguardando a pessoa criar a conta.`; return `<label>Acesso ao app</label><p class="mut" style="font-size:13px;margin:0 0 6px">${st} Com login, a pessoa cuida só da agenda e das comandas dela.</p><div class="acts" style="justify-content:flex-start"><button type="button" class="btn s" data-act="acesso" data-id="${id}">${!c && !pr.uid ? 'Dar acesso ao app' : 'Ver acesso'}</button></div>`; })() : ''}
  ${id ? `<label>Link pessoal de agendamento</label><p class="mut" style="font-size:13px;margin:0 0 6px;overflow-wrap:anywhere">${esc(linkPro(id))}</p><div class="acts" style="justify-content:flex-start"><button type="button" class="btn s" data-act="copylinkpro" data-id="${id}">Copiar link</button></div>` : ''}
  ${foot(id && S.equipe.length > 1 ? 'delpro' : '', 'Remover profissional')}</form>${id ? diaADia(id) : ''}`);
}
// Dia a dia do profissional no mês escolhido em Equipe
function diaADia(id) {
  const p = byId('equipe', id), m = ui.eqMes, dias = {};
  S.ags.filter(a => a.pro === id && inMes(a.data, m) && a.status === 'concluido' && a.pago).forEach(a => { const d = dias[a.data] ||= { n: 0, v: 0, c: 0 }; d.n++; d.v += val(a); d.c += ganhoAg(a, p); });
  const ks = Object.keys(dias).sort().reverse();
  return `<h3 style="margin-top:20px">Dia a dia em ${MES[+m.slice(5) - 1]}</h3>${ks.length ? `<table class="stack"><thead><tr><th>Dia</th><th>Atendimentos</th><th>Gerado</th><th>Ganho</th></tr></thead><tbody>${ks.map(d => `<tr><td>${DOW[parse(d).getDay()]} ${dBR(d)}</td><td>${dias[d].n}</td><td>${brl(dias[d].v)}</td><td>${brl(dias[d].c)}</td></tr>`).join('')}</tbody></table>` : '<p class="mut">Nenhum atendimento pago neste mês.</p>'}`;
}
/* ---------- comanda ---------- */
// ui.cmd guarda a comanda enquanto ela é editada; só vai para o banco ao salvar ou receber
function cmdIniciar(id) {
  const a = byId('ags', id); if (!a) return null;
  ui.cmd = { id, srv: '', valor: base(a), itens: (a.itens || []).map(i => ({ ...i })), desc: +a.desc || 0, gorj: +a.gorj || 0, sinal: sinRec(a), pags: [{ forma: 'pix', valor: '' }], editouPag: false };
  return ui.cmd;
}
const cmdTmp = () => { const c = ui.cmd, a = byId('ags', c.id); return { ...a, valor: c.valor, itens: c.itens, desc: c.desc, gorj: c.gorj }; };
function cmdLer() {
  const f = $('#mbox form[data-form=comanda]'), c = ui.cmd; if (!f || !c) return;
  const n = k => f.elements[k] ? Math.max(0, r2(String(f.elements[k].value).replace(',', '.'))) : null;
  if (f.elements.cvalor) c.valor = n('cvalor');
  if (f.elements.cdesc) c.desc = n('cdesc');
  if (f.elements.cgorj) c.gorj = n('cgorj');
  if (f.elements.csinal) c.sinal = n('csinal');
  c.itens.forEach((it, i) => { if (f.elements['q' + i]) it.qtd = Math.max(1, Math.round(+f.elements['q' + i].value || 1)); });
  c.pags = c.pags.map((x, i) => ({ forma: f.elements['pf' + i]?.value || x.forma, valor: f.elements['pv' + i] ? f.elements['pv' + i].value : x.valor }));
}
function cmdTotais() {
  const c = ui.cmd, a = byId('ags', c.id), t = cmdTmp(), total = val(t), sinal = +c.sinal || 0, pago = pagsV(a) + sinal, falta = Math.max(0, r2(total + (+c.gorj || 0) - pago));
  const rec = c.pags.reduce((s, x) => s + (+String(x.valor).replace(',', '.') || 0), 0), din = c.pags.some(x => x.forma === 'dinheiro');
  const troco = rec > falta + 0.004 && din ? r2(rec - falta) : 0;
  return { total, pago, falta, rec, troco, html: `<dl class="dl"><dt>Subtotal</dt><dd>${brl(bruto(t))}</dd>${c.desc ? `<dt>Desconto</dt><dd>− ${brl(c.desc)}</dd>` : ''}<dt>Total</dt><dd><b>${brl(total)}</b></dd>${c.gorj ? `<dt>Gorjeta</dt><dd>${brl(c.gorj)}</dd>` : ''}${sinal ? `<dt>Sinal pago</dt><dd>− ${brl(sinal)}</dd>` : ''}${pago - sinal > 0.004 ? `<dt>Já pago</dt><dd>− ${brl(pago - sinal)}</dd>` : ''}<dt>${a.pago ? 'Situação' : 'Falta receber'}</dt><dd><b>${a.pago ? 'Comanda fechada' : brl(falta)}</b></dd>${troco ? `<dt>Troco</dt><dd><b>${brl(troco)}</b></dd>` : ''}</dl>` };
}
// muda o dia e a hora: administrador pela comanda, funcionário pela própria agenda; o que foi digitado na comanda não se perde
function mHorario(id, daComanda) {
  const a = byId('ags', id); if (!a) return;
  modal(`<h2>Mudar horário</h2><p class="mut" style="margin-top:-6px">${esc(byId('clientes', a.cli)?.nome || '')} · ${esc(nomesSrv(a))} com ${esc(byId('equipe', a.pro)?.nome || '')}</p>
  <form data-form="cmdhora" data-id="${id}"><div class="grid2"><div><label for="h-data">Data</label><input id="h-data" name="data" type="date" required value="${a.data}"></div><div><label for="h-hora">Horário</label><input id="h-hora" name="hora" type="time" required value="${a.hora}"></div></div>
  <p class="mut" style="font-size:13px;margin:8px 0 0">${gestor() ? 'Muda o dia e a hora do atendimento na agenda. Os pagamentos continuam no dia em que entraram.' : a.status === 'marcado' ? `Combine antes com ${esc(primeiro(byId('clientes', a.cli)) || 'a pessoa')}: o app não avisa sozinho. O administrador vê que você mudou.` : 'Corrige o dia e a hora do atendimento. O administrador vê que você mudou.'}</p>
  <div class="acts" style="margin-top:16px"><button type="button" class="btn" data-act="${daComanda ? 'cmdvoltar' : 'close'}" data-id="${id}">Voltar</button><button class="btn p" name="volta" value="${daComanda ? 'comanda' : ''}">Salvar horário</button></div></form>`);
}
function mComanda(id, manter) {
  const c = manter && ui.cmd?.id === id ? ui.cmd : cmdIniciar(id); if (!c) return;
  const a = byId('ags', id), cl = byId('clientes', a.cli), sv = byId('servicos', a.srv), pr = byId('equipe', a.pro), fechada = a.pago;
  const T = cmdTotais();
  if (!fechada && !c.editouPag && c.pags.length === 1) c.pags[0].valor = T.falta ? String(T.falta) : '';
  const tipoIt = { servico: 'Serviço', produto: 'Produto', outro: 'Avulso' };
  const linhas = c.itens.map((it, i) => `<div class="row"><div class="g"><b>${esc(it.nome)}</b><small>${tipoIt[it.tipo] || 'Avulso'} · ${brl(it.valor)} cada</small></div>${fechada ? `<span>${it.qtd || 1}×</span>` : `<input name="q${i}" type="number" min="1" step="1" value="${it.qtd || 1}" aria-label="Quantidade de ${esc(it.nome)}" style="width:70px">`}<b style="white-space:nowrap">${brl((+it.valor || 0) * (it.qtd || 1))}</b>${fechada ? '' : `<button type="button" class="btn s" data-act="cmddel" data-id="${i}" aria-label="Tirar ${esc(it.nome)}">Tirar</button>`}</div>`).join('');
  const opcoes = `<optgroup label="Serviços">${(gestor() ? S.servicos : S.catalogo).map(x => `<option value="s:${x.id}">${esc(x.nome)} · ${brl(precoDe(a.pro, x.id))}</option>`).join('')}</optgroup>${S.produtos.length ? `<optgroup label="Produtos">${S.produtos.map(x => `<option value="p:${x.id}">${esc(x.nome)} · ${brl(x.preco)}</option>`).join('')}</optgroup>` : ''}<option value="outro">Outro (digitar nome e valor)</option>`;
  const pagFeitos = (a.pags || []).length || (fechada && sinRec(a)) ? `<h3 style="margin-top:16px">Pagamentos recebidos</h3>${fechada && sinRec(a) ? `<div class="row"><div class="g"><b>Sinal · ${FORMAS[a.sinForma] || 'Outro'}</b><small>${dBR(local(a.sinEm).data)} às ${local(a.sinEm).hora}</small></div><b>${brl(a.sinal)}</b></div>` : ''}${(a.pags || []).map(x => `<div class="row"><div class="g"><b>${FORMAS[x.forma] || 'Outro'}</b><small>${x.em ? dBR(local(x.em).data) + ' às ' + local(x.em).hora : ''}</small></div><b>${brl(x.valor)}</b></div>`).join('')}` : '';
  const pagNovos = fechada ? '' : `<h3 style="margin-top:16px">Receber agora</h3>${c.pags.map((x, i) => `<div class="grid2"><div><label for="pf${i}">Forma de pagamento</label><select id="pf${i}" name="pf${i}">${Object.entries(FORMAS).map(([k, t]) => `<option value="${k}" ${k === x.forma ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div><label for="pv${i}">Valor recebido (R$)</label><input id="pv${i}" name="pv${i}" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(x.valor)}"></div></div>`).join('')}
    <div class="acts" style="justify-content:flex-start">${c.pags.length < 4 ? '<button type="button" class="btn s" data-act="cmdpag">Dividir em outra forma</button>' : ''}${c.pags.length > 1 ? '<button type="button" class="btn s" data-act="cmdpagmenos">Tirar a última forma</button>' : ''}</div>
    <p class="mut" style="font-size:13px;margin:6px 0 0">Pode receber só uma parte: o resto fica em aberto até a próxima vez. Em dinheiro, digite o valor que a pessoa entregou e o app calcula o troco.</p>`;
  modal(`<h2>Comanda · ${esc(cl?.nome || '')}</h2><p class="mut" style="margin-top:-6px">${esc(pr?.nome || '')} · ${diaTxt(a.data)} às ${a.hora}${a.origem === 'balcao' ? ' · sem horário marcado' : ''}</p><button type="button" class="btn s cmd-hora" data-act="cmdhora" data-id="${id}">Mudar horário</button>
  <form data-form="comanda" data-id="${id}">
  <div class="row">${fechada ? `<div class="g"><b>${esc(sv?.nome || 'Serviço')}</b><small>serviço do atendimento</small></div><b>${brl(c.valor)}</b>` : `<div class="g"><label for="cmd-srv" style="margin-top:0">Serviço do atendimento</label><select id="cmd-srv" aria-describedby="cmd-srvd"><option value="">${esc(sv?.nome || 'Serviço removido')}</option>${(gestor() ? S.servicos : S.catalogo).filter(x => x.id !== a.srv && (gestor() || x.nome !== sv?.nome)).map(x => `<option value="${x.id}" ${x.id === c.srv ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div><label class="sr" for="cvalor">Valor de ${esc((c.srv && byId('servicos', c.srv)?.nome) || sv?.nome || 'serviço')}</label><input id="cvalor" name="cvalor" type="number" min="0" step="0.01" inputmode="decimal" value="${c.valor}" style="width:120px;align-self:flex-end">`}</div>
  ${fechada ? '' : `<p class="mut" id="cmd-srvd" style="font-size:13px;margin:4px 0 0">${c.srv ? `Era ${esc(sv?.nome || 'outro serviço')}. A troca vale quando você salvar.` : 'Fez outro procedimento? Troque aqui.'}</p>`}
  ${linhas}
  ${fechada ? '' : `<div class="grid2" style="margin-top:10px"><div><label for="cmd-sel">Acrescentar</label><select id="cmd-sel">${opcoes}</select></div><div style="display:flex;align-items:flex-end"><button type="button" class="btn" data-act="cmdadd" style="width:100%">Acrescentar na comanda</button></div></div>
  <div id="cmd-outro" class="grid2" hidden><div><label for="cmd-on">Nome do item</label><input id="cmd-on" maxlength="60" placeholder="Ex.: Hidratação extra"></div><div><label for="cmd-ov">Valor (R$)</label><input id="cmd-ov" type="number" min="0" step="0.01" inputmode="decimal"></div></div>
  <div class="grid2"><div><label for="cdesc">Desconto (R$)</label><input id="cdesc" name="cdesc" type="number" min="0" step="0.01" inputmode="decimal" value="${c.desc || ''}" placeholder="0,00"></div><div><label for="csinal">Sinal (R$)</label><input id="csinal" name="csinal" type="number" min="0" step="0.01" inputmode="decimal" value="${c.sinal || ''}" placeholder="0,00" aria-describedby="csinal-d"></div></div>
  <p class="mut" id="csinal-d" style="font-size:13px;margin:4px 0 0">${a.sinal && !a.sinEm ? `O sinal de ${brl(a.sinal)} ainda não foi confirmado. Se ele entrou, digite o valor aqui.` : 'O que foi pago antes, para marcar o horário. Já sai do que falta receber.'}${a.sinPor ? ` Valor mudado por ${esc(a.sinPor.split(' ')[0])}.` : ''}</p>
  ${a.gorj ? `<label for="cgorj">Gorjeta já anotada (R$)</label><input id="cgorj" name="cgorj" type="number" min="0" step="0.01" inputmode="decimal" value="${c.gorj || ''}" placeholder="0,00">` : ''}`}
  <div id="cmd-tot" style="margin-top:14px">${T.html}</div>
  ${pagFeitos}${pagNovos}${boxLog(a)}${gestor() ? '' : `<p class="mut" style="font-size:13px;margin:12px 0 0">${fechada ? 'Para corrigir ou cancelar esta comanda, fale com o administrador.' : 'Confira antes de receber. Só o administrador cancela ou reabre uma comanda.'}</p>`}
  <div class="acts" style="margin-top:16px">${cl?.tel && (fechada || pagoV(a)) ? `<a class="btn" style="margin-right:auto" target="_blank" rel="noopener" href="${wa(cl.tel, msgRecibo(a))}">Recibo no WhatsApp</a>` : ''}${fechada ? `${gestor() ? `<button type="button" class="btn" data-act="cmdreabrir" data-id="${id}">Reabrir comanda</button>` : ''}<button type="button" class="btn p" data-act="close">Fechar</button>` : `<button class="btn" name="acao" value="aberto">Deixar em aberto</button><button class="btn p" name="acao" value="receber" id="cmd-receber">${(() => { const r = c.pags.reduce((t, x) => t + (+String(x.valor).replace(',', '.') || 0), 0); return r ? `Receber ${brl(Math.min(r, T.falta || r))}` : T.falta ? 'Receber' : 'Fechar comanda'; })()}</button>`}</div>
  </form>`);
}
function msgRecibo(a) {
  const c = byId('clientes', a.cli), sv = byId('servicos', a.srv), l = [`• ${sv?.nome || 'Serviço'}: ${brl(base(a))}`, ...(a.itens || []).map(i => `• ${i.nome}${(i.qtd || 1) > 1 ? ` (${i.qtd}x)` : ''}: ${brl((+i.valor || 0) * (i.qtd || 1))}`)];
  return [`Olá, ${primeiro(c)}! Aqui está o resumo do seu atendimento em ${S.biz.nome} (${dBR(a.data)}):`, '', ...l, a.desc ? `Desconto: - ${brl(a.desc)}` : null, `Total: ${brl(val(a))}`, a.gorj ? `Gorjeta: ${brl(a.gorj)}` : null, sinRec(a) ? `Sinal: ${brl(a.sinal)}` : null, (a.pags || []).length ? `Pago: ${a.pags.map(x => `${FORMAS[x.forma] || 'Outro'} ${brl(x.valor)}`).join(', ')}` : null, !a.pago && saldo(a) ? `Falta pagar: ${brl(saldo(a))}` : null, '', 'Obrigado pela preferência!'].filter(x => x !== null).join('\n');
}
function mBalcao(pre, noAg) {
  const g = gestor(), servs = g ? S.servicos : S.meusServ;
  if (!servs.length || !S.equipe.length) { toast('Cadastre pelo menos um serviço e um profissional'); return; }
  ui.procs = g ? (pre?.procs || []).map(x => ({ ...x })) : [];
  const agora = nowMin() - nowMin() % 5, pro = pre?.pro || S.meuPro || S.equipe[0].id;
  modal(`<h2>${noAg ? 'Novo agendamento' : 'Nova comanda'}</h2>${noAg ? segQuando(true) : ''}<p class="mut" style="margin-top:${noAg ? 12 : -6}px">${noAg ? 'Para quem foi atendido e não estava na agenda. O atendimento entra na agenda como concluído e a comanda abre para receber.' : g ? 'Para quem foi atendido sem horário marcado, hoje ou em outro dia. A comanda fica em aberto até receber.' : 'Para quem chegou sem horário marcado. A comanda abre agora e fica em aberto até receber.'}</p><form data-form="balcao">
  ${g ? `<label for="b-cli">${seg().cli}</label><select id="b-cli" name="cli"><option value="">+ Novo ${seg().cli.toLowerCase()} (ou sem cadastro)</option>${S.clientes.map(c => `<option value="${c.id}" ${c.id === pre?.cli ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>` : ''}
  <div id="b-novo" class="grid2"${pre?.cli ? ' hidden' : ''}><div><label for="b-nn">Nome <span class="mut" style="font-weight:400">(opcional)</span></label><input id="b-nn" name="nn" placeholder="Deixe vazio para cliente sem cadastro" value="${esc(pre?.nn || '')}"></div><div><label for="b-nt">WhatsApp <span class="mut" style="font-weight:400">(opcional)</span></label><input id="b-nt" name="nt" inputmode="tel" value="${esc(pre?.nt || '')}"></div></div>
  <div class="grid2"><div><label for="b-srv">Serviço</label><select id="b-srv" name="srv">${servs.map(x => `<option value="${x.id}" ${x.id === pre?.srv ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>${g ? `<div><label for="b-pro">Profissional</label><select id="b-pro" name="pro">${S.equipe.map(x => `<option value="${x.id}" ${x.id === pro ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>` : ''}
  ${g ? '<div id="a-procs" class="procs"></div>' : ''}${g ? `<div><label for="b-data">Dia</label><input id="b-data" name="data" type="date" value="${ui.dia < today() ? ui.dia : today()}" max="${today()}" required></div>` : ''}<div><label for="b-hora">Começou às</label><input id="b-hora" name="hora" type="time" value="${hm(Math.max(0, agora))}" required></div>${g ? `<div><label for="b-fim">Terminou às</label><input id="b-fim" name="fim" type="time" required aria-describedby="b-info"></div>` : ''}</div>${g ? '<p class="mut" id="b-info" style="font-size:13px;margin:8px 0 0">A hora do fim vem do tempo dos serviços. Se terminou antes ou depois, corrija.</p>' : ''}
  <div class="acts" style="margin-top:16px"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn p">${noAg ? 'Salvar' : 'Abrir comanda'}</button></div></form>`);
  boxProcs(); poeFim();
}
// a hora do fim acompanha o serviço até alguém corrigir
function poeFim() { const f = $('#mbox form[data-form=balcao]'), c = f?.elements.fim; if (!c || f.dataset.fimfixo || !f.hora.value) return; c.value = hm(Math.min(1439, tm(f.hora.value) + (gestor() ? durForm(f) : durSrv(f.pro.value, f.srv.value)))); }
const mProd = id => { const x = id ? S.produtos.find(y => y.id === id) : { nome: '', preco: 0 }; if (!gestor()) return; modal(`<h2>${id ? 'Editar' : 'Novo'} produto</h2><form data-form="prod" data-id="${id || ''}"><label for="pd-nome">Nome</label><input id="pd-nome" name="nome" required maxlength="80" value="${esc(x.nome)}" placeholder="Ex.: Shampoo 300 ml"><label for="pd-preco">Preço (R$)</label><input id="pd-preco" name="preco" type="number" min="0" step="0.01" inputmode="decimal" value="${x.preco}">${foot(id ? 'delprod' : '', 'Remover produto')}</form>`); };
function mAcesso(id) {
  const pr = byId('equipe', id), c = S.convites.find(x => x.pro === id);
  if (!pr) return;
  if (!c && !pr.uid) {
    modal(`<h2>Acesso de ${esc(pr.nome)}</h2><p class="mut" style="margin-top:0">A pessoa cria a conta com este e-mail e entra como funcionário: cuida só da própria agenda e das comandas dela, sem ver comissão nem financeiro.</p><form data-form="convite" data-id="${id}"><label for="cv-email">E-mail do profissional</label><input id="cv-email" name="email" type="email" required autocomplete="off" placeholder="nome@email.com">
    <div class="acts" style="margin-top:16px"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn p">Criar convite</button></div></form>`);
    return;
  }
  if (c && !c.aceito) {
    modal(`<h2>Convite de ${esc(pr.nome)}</h2><p style="margin-top:0">Convite para <b>${esc(c.email)}</b>. Ainda não foi aceito.</p><p class="mut">Envie o link para a pessoa. Ela abre o link, cria a senha e já entra na equipe, sem precisar confirmar e-mail.</p><p class="mut" style="overflow-wrap:anywhere;font-size:13px">${esc(linkConvite(c))}</p>
    <div class="acts"><button class="btn perigo" data-act="delconvite" data-id="${c.id}" style="margin-right:auto">Cancelar convite</button><button class="btn" data-act="copyconvite" data-id="${id}">Copiar mensagem</button><a class="btn p" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msgConvite(pr, c))}">Enviar no WhatsApp</a></div>`);
    return;
  }
  const outro = pr.uid && pr.uid !== user?.id;
  modal(`<h2>Acesso de ${esc(pr.nome)}</h2><p style="margin-top:0">${c ? `Entra com <b>${esc(c.email)}</b>.` : 'Tem acesso ao app.'}</p>${outro ? '<p class="mut">Esqueceu a senha? Gere um novo acesso e mande o link para a pessoa. Ela cria uma senha nova e já entra, sem depender de e-mail. O link vale por 24 horas e só funciona uma vez.</p>' : ''}<p class="mut">Ao remover, a pessoa deixa de ver o negócio na hora. Os atendimentos dela continuam na agenda.</p><div class="acts"><button class="btn perigo" data-act="remacesso" data-id="${id}" style="margin-right:auto">Remover acesso</button><button class="btn" data-act="close">Voltar</button>${outro ? `<button class="btn p" data-act="novoacesso" data-id="${id}">Gerar novo acesso</button>` : ''}</div>`);
}
const msgAcesso = (pr, t) => `Olá, ${pr.nome.split(' ')[0]}! Aqui está o link para criar uma senha nova no Agendaí e voltar a entrar na equipe de ${S.biz.nome}. Ele vale por 24 horas e só funciona uma vez: ${linkAcesso(t)}`;
function mNovoAcesso(id, t) {
  const pr = byId('equipe', id); ui.acessoMsg = msgAcesso(pr, t);
  modal(`<h2>Novo acesso de ${esc(pr.nome)}</h2><p style="margin-top:0">Mande este link só para ${esc(pr.nome.split(' ')[0])}. Quem abrir o link cria a senha da conta dela. Vale por 24 horas, só funciona uma vez, e os links anteriores deixaram de valer.</p><p class="mut" style="overflow-wrap:anywhere;font-size:13px">${esc(linkAcesso(t))}</p>
  <div class="acts"><button class="btn" data-act="close" style="margin-right:auto">Fechar</button><button class="btn" data-act="copyacesso">Copiar mensagem</button><a class="btn p" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(ui.acessoMsg)}">Enviar no WhatsApp</a></div>`);
}
const msgConvite = (pr, c) => `Olá, ${pr.nome.split(' ')[0]}! Você foi convidado para a equipe de ${S.biz.nome} no Agendaí. Abra este link e crie sua senha para entrar (e-mail ${c.email}): ${linkConvite(c)}`;
// sinal já recebido e o cliente não vem: fica com o negócio ou volta para o cliente
const devolveSinal = v => v.sinal === 'devolvi' ? { sinal_devolvido_em: new Date().toISOString() } : {};
const optSinal = (a, devolve) => !a || !sinRec(a) ? '' : `<fieldset class="fsinal"><legend>O sinal de ${brl(a.sinal)}</legend><label class="chk"><input type="radio" name="sinal" value="fica" ${devolve ? '' : 'checked'}> <span>Fica com o negócio</span></label><label class="chk"><input type="radio" name="sinal" value="devolvi" ${devolve ? 'checked' : ''}> <span>Devolvi para ${esc(primeiro(byId('clientes', a.cli)) || 'o cliente')}</span></label><p class="mut">O app só anota. A devolução do dinheiro é feita por você no app do banco.</p></fieldset>`;
function mCancelar(id) {
  const a = byId('ags', id), h = (new Date(toISO(a.data, a.hora)) - Date.now()) / 36e5, r = S.biz.sinal.devolve;
  modal(`<h2>Cancelar agendamento?</h2><p>O horário volta a ficar livre na agenda e no link.</p><form data-form="cancelar" data-id="${id}">${optSinal(a, r > 0 && h >= r)}<div class="acts"><button type="button" class="btn" data-act="close">Voltar</button><button class="btn p">Cancelar agendamento</button></div></form>`);
}
// valor do sinal: administrador e funcionário mudam; só o administrador confirma que recebeu
function mSinal(id) {
  const a = byId('ags', id); if (!a) return;
  const c = byId('clientes', a.cli), g = gestor(), pend = g && !a.sinEm;
  modal(`<h2>Sinal · ${esc(c?.nome || '')}</h2><p class="mut" style="margin-top:-6px">${esc(nomesSrv(a))} · ${diaTxt(a.data)} às ${a.hora}</p>
  ${pend ? `<p>${sinVenceu(a) ? 'O prazo venceu e o horário voltou a ficar livre. Se o pagamento entrou, confirme aqui: o horário volta para a agenda se ninguém tiver marcado no lugar.' : a.sinAv ? 'A pessoa disse que pagou. Confira no app do seu banco antes de confirmar.' : `Ainda não pago. O horário fica guardado${a.sinAte ? ` até ${ateTxt(a.sinAte)}` : ''}.`}</p>` : ''}
  <form data-form="sinal" data-id="${id}"><div class="grid2"><div><label for="s-valor">Valor do sinal (R$)</label><input id="s-valor" name="valor" type="number" min="0" step="0.01" inputmode="decimal" required value="${a.sinal.toFixed(2)}" aria-describedby="s-d"></div>${pend ? `<div><label for="s-forma">Forma de pagamento</label><select id="s-forma" name="forma">${Object.entries(FORMAS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>` : ''}</div>
  <p class="mut" id="s-d" style="font-size:13px;margin:6px 0 0">${pend ? `O atendimento custa ${brl(val(a))}. Se a pessoa pagou outro valor, corrija antes de confirmar.${sinVenceu(a) ? '' : ' Para confirmar sem sinal, salve com 0.'}` : g ? `Recebido em ${dBR(local(a.sinEm).data)}, ${FORMAS[a.sinForma]}. O que falta receber muda junto.` : 'O administrador vê a mudança na comanda.'}</p>
  <div class="acts" style="margin-top:16px"><button type="button" class="btn" data-act="close">${pend ? 'Voltar' : 'Cancelar'}</button>${pend ? `${sinVenceu(a) ? '' : '<button class="btn" name="acao" value="salvar">Só mudar o valor</button>'}<button class="btn p" name="acao" value="receber">Sinal recebido</button>` : '<button class="btn p">Salvar</button>'}</div></form>`);
}
const confirmar = (titulo, texto, act, id, botao = 'Confirmar', perigo = false) => modal(`<h2>${titulo}</h2><p>${texto}</p><div class="acts"><button class="btn" data-act="close">Voltar</button><button class="btn ${perigo ? 'perigo' : 'p'}" data-act="${act}" data-id="${id || ''}">${botao}</button></div>`);
// Desfaz uma remoção (o cadastro só fica inativo, então dá para trazer de volta)
const volta = async (tab, id, msg) => { if (await q(db.from(tab).update({ ativo: true }).eq('id', id))) { toast(msg); await recarregar(); } };

// Excluir a conta: mostra o que será apagado e pede a senha de novo
function mExcluirConta() {
  const meus = (S?.lista || []).filter(x => x.papel === 'dono'), outros = (S?.lista || []).filter(x => x.papel !== 'dono');
  const nomes = l => l.map(x => `<b>${esc(x.nome)}</b>`).join(', ');
  const itens = ['Seu login neste e-mail'];
  if (meus.length) itens.push(`${meus.length > 1 ? 'Os negócios' : 'O negócio'} ${nomes(meus)}, com agenda, clientes, serviços, equipe, financeiro, logo e fotos`, 'O link de agendamento e os cartões fidelidade, que param de funcionar', 'O acesso da equipe ao negócio, se houver');
  if (S?.ass?.assinatura && !S.ass.assinatura.cancelada) itens.push('A assinatura, que é cancelada: nada mais será cobrado');
  if (outros.length) itens.push(`Seu acesso à equipe de ${nomes(outros)}. Os atendimentos e o seu cadastro continuam com o negócio`);
  modal(`<h2>Excluir conta?</h2><p style="margin-bottom:6px">Será apagado para sempre:</p><ul style="margin:0 0 12px;padding-left:20px;line-height:1.5">${itens.map(t => `<li>${t}</li>`).join('')}</ul>
  <p>Não dá para desfazer nem recuperar os dados. O e-mail ${esc(user?.email || '')} fica livre para criar uma conta nova.</p>
  <form data-form="excluirconta"><label for="x-senha">Digite sua senha para confirmar</label><input id="x-senha" name="senha" type="password" required autocomplete="current-password">
  <label class="chk" style="margin-top:14px"><input type="checkbox" name="ciente" required> <span>Entendi que os dados serão apagados para sempre</span></label>
  <div class="acts" style="margin-top:16px"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn perigo">Excluir para sempre</button></div></form>`);
}

/* ================= assinatura =================
   S.ass = minha_assinatura() do banco; null enquanto a cobrança estiver desligada (aí o app fica como sempre foi).
   Quem decide se está liberado é o banco; aqui só se mostra. O pagamento acontece na página do Asaas. */
const planoAss = id => PLANOS.find(p => p.id === id) || PLANOS[0];
const planosVenda = () => PLANOS.filter(p => p.preco > 0 && !p.fora);
const itensPlano = p => [`Até ${p.pros} pessoas na equipe, contando você`, ...(p.id === 'equipe' ? [`Tudo o que o ${esc(planoAss('profissional').nome)} tem`] : ['Agenda e link de agendamento', 'Comandas, financeiro e cursos', 'Lembretes em um toque pelo WhatsApp', 'Sinal por Pix e cartão fidelidade'])];
const diasAte = d => Math.round((parse(d) - parse(S.ass.hoje)) / 864e5);
const emDias = n => n <= 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`;
async function lerAssinatura() {
  const antes = S.ass, r = await db.rpc('minha_assinatura', { p_negocio: S.biz.id });
  if (r.error) { S.ass = antes || null; return; }   // sem resposta não bloqueia ninguém: o banco confere de novo ao gravar
  S.ass = r.data?.ligada ? r.data : null; if (S.ass?.plano) S.biz.plano = S.ass.plano;
}
// situação em uma palavra: teste, ativa, tolerancia, cancelada, cortesia ou parada (motivo em .fim)
function sitAss() {
  const s = S.ass, a = s.assinatura;
  if (s.cortesia) return { k: 'cortesia' };
  if (!s.liberado) return { k: 'parada', fim: a?.cancelada ? 'cancelada' : a?.pago_ate ? 'atraso' : a?.fatura ? 'primeira' : 'teste' };
  if (a?.cancelada) return { k: 'cancelada', ate: [a.pago_ate, s.teste_ate].filter(Boolean).sort().at(-1) };
  if (a?.pago_ate && a.pago_ate < s.hoje && s.teste_ate < s.hoje) return { k: 'tolerancia', ate: addD(a.pago_ate, s.tolerancia) };
  return a ? { k: 'ativa' } : { k: 'teste', ate: s.teste_ate };
}
const btFatura = (t = 'Pagar mensalidade') => `<button type="button" class="btn p" data-act="assfatura">${t}</button>`;
// aviso no topo do Painel (sempre) e da Agenda (só quando está perto de parar)
function avisoAss(agenda) {
  if (!S.ass || !dono()) return '';
  const s = sitAss(), a = S.ass.assinatura, n = s.ate ? diasAte(s.ate) : 99, faixa = (t, b) => `<div class="banner" role="status"><span>${t}</span>${b}</div>`, ver = '<a class="btn s" href="#ajustes" data-act="verplano">Ver planos</a>';
  if (s.k === 'teste' && (!agenda || n <= 3)) return faixa(n > 0 ? `Teste grátis: ${n === 1 ? 'falta 1 dia' : `faltam ${n} dias`}. Tudo está liberado até ${dBR(s.ate)}.` : 'Seu teste grátis termina hoje. Assine para o app não ser pausado amanhã.', ver);
  if (s.k === 'tolerancia') return faixa(`Sua mensalidade venceu em ${dBR(a.pago_ate)}. ${n > 0 ? `Pague até ${dBR(s.ate)} para o app não ser pausado.` : 'Hoje é o último dia antes da pausa.'}`, '<button type="button" class="btn s" data-act="assfatura">Pagar</button>');
  if (s.k === 'cancelada' && n <= 7 && (!agenda || n <= 3)) return faixa(`Sua assinatura foi cancelada. O acesso termina ${emDias(n)}.`, ver);
  if (s.k === 'ativa' && a.forma === 'pix' && a.fatura && diasAte(a.fatura.vence) <= 5 && !agenda) return faixa(`Sua mensalidade de ${brl(+a.fatura.valor)} vence ${emDias(diasAte(a.fatura.vence))}.`, '<button type="button" class="btn s" data-act="assfatura">Pagar com Pix</button>');
  return '';
}
const cartaoPlano = p => `<div class="plan ${p.id === 'profissional' ? 'hl' : ''}"><h3>${esc(p.nome)}</h3><div class="pr">${brl(p.preco)}<small> /mês</small></div><ul>${itensPlano(p).map(i => `<li>${i}</li>`).join('')}</ul><button type="button" class="btn ${p.id === 'profissional' ? 'p' : ''}" data-act="assinar" data-id="${p.id}">Assinar ${esc(p.nome)}</button></div>`;
const doisPlanos = () => ui.assinou === 'sim' ? '' : `<div class="plans dois">${planosVenda().map(cartaoPlano).join('')}</div>`;
// depois de voltar da página de pagamento, o app espera o aviso do Asaas
const boxEspera = () => !ui.assinou ? '' : `<div class="box ass-esp" role="status"><b>${ui.assinou === 'demora' ? 'O pagamento ainda não apareceu' : 'Confirmando o pagamento…'}</b><p class="mut">${ui.assinou === 'demora' ? 'Se você já pagou, ele costuma aparecer em poucos minutos. Não pague de novo.' : 'Isso costuma levar alguns segundos. Você não precisa fazer nada.'}</p>${ui.assinou === 'demora' ? '<button type="button" class="btn s" data-act="assconfere">Conferir agora</button>' : ''}</div>`;
function esperaPagto() {
  clearTimeout(esperaPagto.t); if (!S?.ass || !dono()) { ui.assinou = ''; return; }
  const marca = () => { const a = S.ass?.assinatura; return a && !a.cancelada ? `${a.pago_ate || ''}${a.forma === 'cartao' && a.ligada ? '|c' : ''}` : ''; };
  const antes = ui.assAntes ?? ''; ui.assinou = 'sim'; let n = 0; render();
  const ve = async () => {
    const id = S?.biz.id; await lerAssinatura(); if (!S || S.biz.id !== id) return;
    if (S.ass && marca() && marca() !== antes) { ui.assinou = ''; lsDel(LS_ASS); render(); toast(S.ass.assinatura.pago_ate ? 'Pagamento confirmado. Obrigado!' : 'Assinatura feita. Obrigado!'); return; }
    if (++n < 24) esperaPagto.t = setTimeout(ve, 5000); else { ui.assinou = 'demora'; render(); }
  };
  esperaPagto.t = setTimeout(ve, 1500);
}
const LS_ASS = 'agendai_assinando';   // o que já estava pago antes de abrir a página de pagamento
const boxCortesia = n => `<div class="box"><b>Seu acesso está liberado</b><p class="mut" style="margin:4px 0 0">Você usa tudo, com até ${n} pessoas na equipe, e não paga nada.</p></div>`;
// enquanto a cobrança está desligada: os dois planos, só para conhecer
const boxPlanoOff = () => `<h2 style="margin-top:10px" id="aj-plano" tabindex="-1">Plano de assinatura</h2>${S.biz.cortesia ? boxCortesia(plano().pros) : `<p class="mut">Toda conta começa com 14 dias grátis. O pagamento pelo app ainda não está disponível: até lá, seu acesso continua liberado e nada é cobrado.</p><div class="plans dois">${planosVenda().map(p => planCard(p, true)).join('')}</div>`}`;
function boxPlano() {
  const s = sitAss(), a = S.ass.assinatura, tit = '<h2 style="margin-top:10px" id="aj-plano" tabindex="-1">Plano de assinatura</h2>';
  if (s.k === 'cortesia') return tit + boxCortesia(S.ass.limite);
  if (s.k === 'teste') { const n = diasAte(s.ate); return `${tit}<p class="mut">Seu teste grátis vai até ${dBR(s.ate)}${n > 0 ? `, ${n === 1 ? 'falta 1 dia' : `faltam ${n} dias`}` : ', hoje'}. Depois disso o app fica pausado até você assinar, e nada é apagado. Assinando antes, você não perde os dias que faltam.</p>${boxEspera()}${doisPlanos()}`; }
  if (s.k === 'cancelada') return `${tit}<p class="mut">Assinatura cancelada: nada mais será cobrado. Você usa o app até ${dBR(s.ate)}. Se quiser continuar, assine de novo.</p>${boxEspera()}${doisPlanos()}`;
  const p = planoAss(a.plano), f = a.fatura, pags = S.ass.pagamentos || [];
  return `${tit}${boxEspera()}<div class="box"><dl class="dl"><dt>Plano</dt><dd>${esc(p.nome)}, até ${p.pros} pessoas</dd><dt>Valor</dt><dd>${brl(p.preco)} por mês</dd><dt>Pagamento</dt><dd>${a.forma === 'pix' ? 'Pix, uma cobrança por mês' : 'Cartão, automático todo mês'}</dd>${a.pago_ate ? `<dt>Pago até</dt><dd>${dBR(a.pago_ate)}</dd>` : ''}${f ? `<dt>${a.pago_ate ? 'Próxima mensalidade' : 'Primeira mensalidade'}</dt><dd>${brl(+f.valor)}, ${f.vence < S.ass.hoje ? 'venceu' : 'vence'} em ${dBR(f.vence)}</dd>` : ''}</dl>
  ${s.k === 'tolerancia' ? `<p style="margin:14px 0 0">A mensalidade está atrasada. O app funciona até ${dBR(s.ate)} e depois fica pausado.</p>` : ''}
  <div class="acts" style="margin-top:16px">${f && (a.forma === 'pix' || f.vence < S.ass.hoje) ? btFatura(a.forma === 'pix' ? 'Pagar com Pix' : 'Pagar mensalidade') : ''}<button type="button" class="btn" data-act="asscancela">Cancelar assinatura</button></div>
  ${pags.length ? `<details style="margin-top:14px"><summary>Pagamentos</summary>${pags.map(x => `<div class="row"><div class="g"><b>${brl(+x.valor)}</b><small>vencimento ${dBR(x.vence)}</small></div><span class="mut">${x.status === 'pago' ? 'Pago' : 'Devolvido'}</span></div>`).join('')}</details>` : ''}</div>${planosVenda().filter(x => x.id !== a.plano).map(x => `<div class="box bl-fat"><div><h3 style="margin:0">${esc(x.nome)}</h3><p>${brl(x.preco)} por mês, até ${x.pros} pessoas na equipe</p></div><button type="button" class="btn" data-act="asstroca" data-id="${x.id}">Mudar para ${esc(x.nome)}</button></div>`).join('')}`;
}
// tela inteira quando o acesso está pausado: não há menu, só o que ajuda a voltar ou a sair com os dados
function renderBloq() {
  const b = S.biz, c = $('#bloq'), s = sitAssFunc(), a = S.ass.assinatura; document.title = `Acesso pausado · ${b.nome}`;
  const sair = `${S.lista.length > 1 ? '<button type="button" class="btn" data-act="trocarneg">Trocar de negócio</button>' : ''}<button type="button" class="btn" data-act="sair">Sair</button>`, topo = `<div class="bl-top">${marcaHtml(b.nome, b.logo, '#painel')}</div>`;
  if (!dono()) { c.innerHTML = `${topo}<h1 tabindex="-1">Acesso pausado</h1><p class="bl-sub">O app de ${esc(b.nome)} está pausado. Fale com o administrador do negócio para voltar a usar. Seus horários e atendimentos continuam guardados.</p><div class="acts">${sair}</div>`; return; }
  const [t, sub] = { teste: ['Seu teste grátis terminou', 'Escolha um plano para continuar usando.'], primeira: ['Falta pagar a primeira mensalidade', 'Seu teste terminou. Assim que o pagamento entrar, o app volta a funcionar sozinho.'], atraso: ['A mensalidade está atrasada', 'Assim que você assinar de novo e pagar, o app volta a funcionar sozinho.'], cancelada: ['Sua assinatura terminou', 'Para voltar a usar, escolha um plano.'] }[s.fim];
  c.innerHTML = `${topo}<h1 tabindex="-1">${t}</h1><p class="bl-sub">${sub} Sua agenda, seus clientes e seu histórico estão guardados.</p>
  ${boxEspera()}${s.fim === 'primeira' ? `<div class="box bl-fat"><div><b>${brl(+a.fatura.valor)}</b><p class="mut">Plano ${esc(planoAss(a.plano).nome)}, ${a.forma === 'pix' ? 'Pix' : 'cartão'}</p></div>${btFatura(a.forma === 'pix' ? 'Pagar com Pix' : 'Pagar')}</div><h2 class="sec">Ou escolha outro plano</h2>` : ''}
  ${doisPlanos()}
  <p class="bl-nota">Enquanto o app está pausado, seu link de agendamento não recebe horários novos.</p>
  <div class="bl-fim"><h2 class="sec">Seus dados</h2><p class="mut">Baixe a lista de clientes e o histórico de atendimentos. Os arquivos abrem no Excel e no Google Planilhas.</p><div class="acts"><button type="button" class="btn" data-act="csv" data-id="clientes">Baixar clientes</button><button type="button" class="btn" data-act="csv" data-id="atendimentos">Baixar atendimentos</button></div>
  <h2 class="sec">Conta</h2><p class="mut">${esc(user?.email || '')}</p><div class="acts">${sair}<button type="button" class="btn perigo" data-act="excluirconta">Excluir conta</button></div></div>`;
}
const sitAssFunc = () => dono() ? sitAss() : { k: 'parada', fim: 'teste' };
// Básico com mais gente do que cabe: a pessoa escolhe quem sai antes de assinar
function mEquipeCabe(id) {
  const p = planoAss(id), maior = planosVenda().find(x => x.pros >= S.equipe.length);
  modal(`<h2>${S.equipe.length} pessoas na equipe</h2><p>O plano ${esc(p.nome)} vai até ${p.pros}. ${maior ? `Para manter todo mundo, assine o ${esc(maior.nome)}. ` : ''}Para assinar o ${esc(p.nome)}, remova ${S.equipe.length - p.pros === 1 ? '1 pessoa' : `${S.equipe.length - p.pros} pessoas`}. Os atendimentos de quem sair continuam guardados.</p>${S.equipe.map(x => `<div class="row"><div class="g"><b>${esc(x.nome)}</b></div>${x.uid === user.id ? '<span class="mut">Você</span>' : `<button type="button" class="btn s" data-act="asstira" data-id="${p.id}|${x.id}" aria-label="Remover ${esc(x.nome)}">Remover</button>`}</div>`).join('')}<div class="acts" style="margin-top:16px"><button type="button" class="btn" data-act="close">Voltar</button>${maior ? `<button type="button" class="btn p" data-act="assinar" data-id="${maior.id}">Assinar ${esc(maior.nome)}</button>` : ''}</div>`);
}
function mAssinar(id) {
  const p = planoAss(id); if (S.equipe.length > p.pros) { mEquipeCabe(id); return; }
  const s = S.ass, livre = [s.teste_ate, s.assinatura?.pago_ate].filter(Boolean).sort().at(-1), vence = livre > s.hoje ? livre : s.hoje, depois = vence > s.hoje;
  modal(`<h2>Assinar ${esc(p.nome)}</h2><p class="mut" style="margin-top:-6px">${brl(p.preco)} por mês, até ${p.pros} pessoas. ${depois ? `A primeira mensalidade vence em ${dBR(vence)}.` : 'O app volta a funcionar assim que o pagamento entrar.'} Você cancela quando quiser, em Ajustes.</p>
  <form data-form="assinar" data-id="${p.id}"><fieldset class="ass-f"><legend>Como quer pagar?</legend><label class="ass-op"><input type="radio" name="forma" value="pix" checked><span><b>Pix</b><small>Você paga uma cobrança por mês</small></span></label><label class="ass-op"><input type="radio" name="forma" value="cartao"><span><b>Cartão de crédito</b><small>Cobrado sozinho todo mês</small></span></label></fieldset>
  <label for="as-nome">Nome completo de quem vai pagar</label><input id="as-nome" name="nome" required minlength="3" maxlength="100" autocomplete="name">
  <label for="as-doc">CPF ou CNPJ</label><input id="as-doc" name="documento" required inputmode="numeric" maxlength="18" autocomplete="off" aria-describedby="as-d"><p class="mut" id="as-d" style="font-size:13px;margin:6px 0 0">Só para emitir a cobrança. O pagamento é feito na página do Asaas, e nós não guardamos seu documento nem os dados do cartão.</p>
  <div class="acts" style="margin-top:16px"><button type="button" class="btn" data-act="close">Voltar</button><button class="btn p">Ir para o pagamento</button></div></form>`);
}
async function pedeAss(acao, mais) {
  const { data, error } = await db.functions.invoke('assinatura', { body: { acao, negocio: S.biz.id, ...mais } });
  if (!error) return data || {};
  let j = null; try { j = await error.context.json(); } catch (e) { j = null; }
  return { erro: j?.erro || 'Não foi possível falar com o serviço de pagamento. Confira a internet e tente de novo.' };
}
const abrePagto = url => { const a = S.ass?.assinatura; lsSet(LS_ASS, a && !a.cancelada ? `${a.pago_ate || ''}${a.forma === 'cartao' && a.ligada ? '|c' : ''}` : ''); location.href = url; };
// planilha com ; e BOM (Excel em português); célula que começa com = + - @ vira texto
const csvTxt = l => '\ufeff' + l.map(r => r.map(x => { x = String(x ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return /[";\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; }).join(';')).join('\r\n');
async function baixarCsv(q0) {
  const n = S.biz.id, num = v => (+v || 0).toFixed(2).replace('.', ',');
  let l;
  if (q0 === 'clientes') l = [['Nome', 'Telefone', 'Nascimento', 'Ficha', 'Anotações'], ...(await todas(() => db.from('clientes').select('nome,telefone,nascimento,ficha,notas').eq('negocio_id', n).order('nome'))).map(c => [c.nome, c.telefone, c.nascimento ? dBR(c.nascimento) : '', c.ficha, c.notas])];
  else {
    const [ags, cl, sv, pr] = await Promise.all([todas(() => db.from('agendamentos').select('*').eq('negocio_id', n).order('inicio')), todas(() => db.from('clientes').select('id,nome,telefone').eq('negocio_id', n)), todas(() => db.from('servicos').select('id,nome').eq('negocio_id', n)), todas(() => db.from('profissionais').select('id,nome').eq('negocio_id', n))]);
    const m = x => new Map(x.map(y => [y.id, y])), C = m(cl), V = m(sv), R = m(pr), sit = { marcado: 'Marcado', concluido: 'Concluído', falta: 'Faltou', cancelado: 'Cancelado' };
    l = [['Data', 'Hora', 'Cliente', 'Telefone', 'Serviço', 'Profissional', 'Situação', 'Valor', 'Desconto', 'Pago'], ...ags.map(a => { const q = local(a.inicio), c = C.get(a.cliente_id); return [q.data.split('-').reverse().join('/'), q.hora, c?.nome, c?.telefone, V.get(a.servico_id)?.nome, R.get(a.profissional_id)?.nome, sit[a.status] || a.status, num(a.valor), num(a.desconto), a.pago ? 'Sim' : 'Não']; })];
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csvTxt(l)], { type: 'text/csv;charset=utf-8' })); a.download = `${q0}-${slugify(S.biz.nome)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`${l.length - 1} ${q0 === 'clientes' ? 'clientes' : 'atendimentos'} no arquivo`);
}

/* ================= render / rotas ================= */
const VIEWS = { painel: vPainel, agenda: vAgenda, lembretes: vLembretes, clientes: vClientes, servicos: vServicos, equipe: vEquipe, financeiro: vFin, cursos: vCursos, cursosfin: vCursosFin, ajustes: vAjustes };
const PAI = { cursosfin: 'cursos' };   // tela que fica dentro de outra no menu
const show = id => { for (const x of ['land', 'app', 'pub', 'auth', 'bloq']) $('#' + x).hidden = x !== id; };
function render() {
  if (K.token) { show('pub'); renderCartao(); return; }
  if (SN.id) { show('pub'); renderSinal(); return; }
  if (P.slug) { show('pub'); renderPub(); return; }
  if (configured && acessoToken && !AC.fora) { show('auth'); artAuth('entrar'); renderAcesso($('#authc')); return; }
  let r = location.hash.slice(1) || 'inicio';
  // seções da página inicial: o link leva até a seção, sem sair da página
  if (['inicio', 'planos', 'como-funciona', 'duvidas'].includes(r)) {
    show('land'); renderLand();
    if (r === 'inicio') scrollTo(0, 0); else $('#' + r).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return;
  }
  if (!configured) { show('auth'); renderAuth(); return; }
  if (carregando) { show('auth'); $('#authc').innerHTML = '<div class="loading">Carregando…</div>'; return; }
  if (!user) { show('auth'); renderAuth(r === 'cadastro' ? 'cadastro' : 'entrar'); return; }
  if (ui.recuperar) { show('auth'); renderAuth('novasenha'); return; }
  if (semNegocio || !S) { show('auth'); renderAuth('negocio'); return; }
  if (S.ass && !S.ass.liberado) { const novo = $('#bloq').hidden; show('bloq'); renderBloq(); render.rota = null; if (novo) { scrollTo(0, 0); if ($('#modal').hidden) $('#bloq h1').focus({ preventScroll: true }); } return; }
  if (!VIEWS[r] || !NAV().some(([k]) => k === (PAI[r] || r))) { r = NAV()[0][0]; history.replaceState(null, '', '#' + r); }
  // quem estava com o foco na tela: ao redesenhar, o foco volta para o mesmo botão (ou para o título)
  const ant = document.activeElement, eraView = ant && ant !== document.body && $('#view').contains(ant) ? { act: ant.dataset?.act, id: ant.dataset?.id, elId: ant.id } : null;
  show('app'); renderSide(PAI[r] || r); renderDoca(PAI[r] || r); $('#view').innerHTML = `<div class="mtop">${marcaHtml(S.biz.nome, S.biz.logo, '#painel')}</div>` + VIEWS[r]();
  if (eraView && (!document.activeElement || document.activeElement === document.body) && $('#modal').hidden) {
    const alvo = (eraView.elId && document.getElementById(eraView.elId)) || (eraView.act && document.querySelector(`#view :is(button,a,input,select)[data-act="${eraView.act}"]${eraView.id ? `[data-id="${eraView.id}"]` : ':not([data-id])'}`)) || $('#view h1');
    alvo?.focus({ preventScroll: true });
  }
  // nome da tela na aba e, ao trocar de tela, o foco vai para o título (o leitor de tela anuncia onde a pessoa está)
  document.title = `${r === 'cursosfin' ? 'Financeiro dos cursos' : NAV().find(([k]) => k === r)?.[1] || 'Agendaí'} · ${S.biz.nome}`;
  if (render.rota !== r) { const trocou = render.rota != null; render.rota = r; if (trocou) scrollTo(0, 0); if (trocou && $('#modal').hidden) $('#view h1')?.focus({ preventScroll: true }); }
}
const go = h => { if (location.hash === '#' + h) render(); else location.hash = h; };

/* ================= ações ================= */
const upAg = async (id, campos, msg) => { if (await q(db.from('agendamentos').update(campos).eq('id', id))) { if (msg) toast(msg); await recarregar(); } };
const A = {
  close,
  meunovo: () => mMeuAg(),
  fecharag: () => mFechar(),
  fechatipo(x) { const f = $('#mbox form[data-form=fechar]'); if (!f || f.dataset.tipo === x) return; const h = x === 'hora'; f.dataset.tipo = x; $('#mbox .ag-q').outerHTML = segFecha(h); $('#f-horas').hidden = !h; f.ate.parentElement.hidden = h; $('label[for=f-de]').textContent = h ? 'Dia' : 'Primeiro dia'; infoFecha(); $(`#mbox [data-act=fechatipo][data-id=${x}]`).focus(); },
  abrirag(id) {
    const b = byId('bloqs', id); if (!b) return; const todos = !b.pro && S.equipe.length > 1;
    if (b.de === b.ate && !todos) return abreBloq(b);
    confirmar('Abrir a agenda?', `${b.de === b.ate ? `O dia ${dBR(b.de)}` : `O período de ${bloqDia(b)}`} (${bloqHora(b)}) volta a receber horários${todos ? ' para toda a equipe' : ''}.`, 'abriragok', id, 'Abrir agenda');
  },
  abriragok(id) { const b = byId('bloqs', id); if (b) return abreBloq(b); },
  novo: () => mAg(), edit: id => mAg(id),
  async livimg() { if (ui.livGera) return; ui.livGera = true; try { ui.livImg = await imagemLivres(); mLivImg(); } catch (e) { toast(erroMsg(e), { erro: true }); } finally { ui.livGera = false; } },
  async livenvia() { try { await navigator.share({ files: [arqLivres()] }); } catch (e) { if (e.name !== 'AbortError') toast('Não deu para enviar por aqui. Toque em Baixar.', { erro: true }); } },
  async livcopia() { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': ui.livImg })]); toast('Imagem copiada. Cole na conversa.'); } catch (e) { toast('Não deu para copiar. Toque em Baixar.', { erro: true }); } },
  livre(x) { const [pro, data, hora, ate] = x.split('|'), L = ui.livres, s = S.servicos.filter(y => fazServico(pro, y.id)), cabem = s.find(y => tm(hora) + durSrv(pro, y.id) <= tm(ate)); mAg(null, { pro, data, hora, srv: L.srv || (cabem || s[0])?.id }); },
  async done(id) { if (await q(db.from('agendamentos').update({ status: 'concluido', pago: false }).eq('id', id))) { await recarregar(); mComanda(id); toast('Atendimento concluído: comanda aberta'); } },
  comanda: id => mComanda(id),
  balcao: () => mBalcao(),
  procadd() {
    const f = $('#mbox form'); if (!f || ui.procs.length >= PROC_MAX) return; const pro = f.pro.value, usados = [f.srv.value, ...ui.procs.map(x => x.srv)], faz = S.servicos.filter(s => fazServico(pro, s.id)), s = faz.find(x => !usados.includes(x.id)) || faz[0] || S.servicos[0];
    ui.procs.push({ srv: s.id, valor: precoDe(pro, s.id), qtd: 1 }); boxProcs(); procMudou(); $(`#px${ui.procs.length - 1}`)?.focus();
  },
  procdel(i) { ui.procs.splice(+i, 1); boxProcs(); procMudou(); $('#mbox [data-act=procadd]')?.focus(); },
  // troca entre marcar e registrar sem perder o que já foi digitado
  agquando(x) { const f = $('#mbox form'), ja = f?.dataset.form === 'balcao'; if (!f || ja === (x === 'ja')) return; const v = { cli: f.cli.value, nn: f.nn.value, nt: f.nt.value, srv: f.srv.value, pro: f.pro.value, procs: ui.procs }; if (x === 'ja') mBalcao(v, true); else mAg(null, v); $(`#mbox [data-act=agquando][data-id=${x}]`)?.focus(); },
  prod: id => mProd(id),
  async delprod() { const id = $('#mbox form').dataset.id, nome = byId('produtos', id)?.nome || 'Produto'; close(); if (await q(db.from('produtos').update({ ativo: false }).eq('id', id))) { toast(`${nome} removido`, { desfazer: () => volta('produtos', id, `${nome} voltou`) }); await recarregar(); } },
  cmdadd() {
    cmdLer(); const sel = $('#cmd-sel')?.value, c = ui.cmd; if (!sel || !c) return;
    if (sel === 'outro') { const nome = ($('#cmd-on')?.value || '').trim(), v = r2(String($('#cmd-ov')?.value || '').replace(',', '.')); if (!nome) { falha('Digite o nome do item', '#cmd-on'); $('#cmd-on')?.focus(); return; } c.itens.push({ tipo: 'outro', nome: nome.slice(0, 60), valor: Math.max(0, v), qtd: 1 }); }
    else { const [t, id] = sel.split(':'), x = t === 's' ? byId('servicos', id) : S.produtos.find(y => y.id === id); if (!x) return; const ja = c.itens.find(i => i.ref === id && i.tipo === (t === 's' ? 'servico' : 'produto')); if (ja) ja.qtd = (ja.qtd || 1) + 1; else c.itens.push({ tipo: t === 's' ? 'servico' : 'produto', ref: id, nome: x.nome, valor: t === 's' ? precoDe(byId('ags', c.id)?.pro, id) : x.preco, qtd: 1 }); }
    mComanda(c.id, true);
  },
  cmdhora(id) { cmdLer(); mHorario(id, true); },
  hora: id => mHorario(id),
  cmdvoltar: id => mComanda(id, true),
  cmddel(i) { cmdLer(); ui.cmd.itens.splice(+i, 1); mComanda(ui.cmd.id, true); },
  cmdpag() { cmdLer(); const T = cmdTotais(); ui.cmd.pags.push({ forma: 'dinheiro', valor: String(Math.max(0, r2(T.falta - T.rec)) || '') }); ui.cmd.editouPag = true; mComanda(ui.cmd.id, true); },
  cmdpagmenos() { cmdLer(); ui.cmd.pags.pop(); mComanda(ui.cmd.id, true); },
  cmdreabrir: id => confirmar('Reabrir comanda?', 'Os pagamentos registrados nesta comanda serão apagados e ela volta a ficar em aberto. Os itens e o sinal continuam.', 'cmdreabrirok', id, 'Reabrir'),
  async cmdreabrirok(id) { close(); if (await q(db.from('agendamentos').update({ pago: false, pagamentos: [], pago_em: null }).eq('id', id))) { await recarregar(); mComanda(id); } },
  // funcionário marca o que aconteceu; ao concluir, a comanda abre como no administrador
  async marcar(x) { const [id, st] = x.split(':'); if (await q(db.rpc('marcar_atendimento', { p_id: id, p_status: st }))) { toast({ concluido: 'Atendimento concluído', falta: 'Falta registrada', marcado: 'Horário voltou para marcado' }[st]); await recarregar(); if (st === 'concluido' && byId('ags', id)?.cmd) mComanda(id); } },
  falta(id) { modal(`<h2>Registrar falta</h2><form data-form="falta" data-id="${id}"><label for="f-m">Multa por falta (R$)</label><input id="f-m" type="number" min="0" step="0.01" name="multa" value="0"><p class="mut">Deixe 0 para registrar só a falta, sem multa.</p>${optSinal(byId('ags', id), false)}${foot()}</form>`); },
  multapaga: id => upAg(id, { multa_paga: true }, 'Multa registrada como paga'),
  async copiapix() { try { await navigator.clipboard.writeText(SN.d.pix); toast('Chave Pix copiada'); } catch (e) { toast('Não deu para copiar. Toque e segure a chave para selecionar.', { erro: true }); } },
  async sinalpago(_id, b) {
    const k = SN.d; b.disabled = true;
    if (digits(k.negocio.whatsapp).length >= 10) window.open(wa(k.negocio.whatsapp, msgComprovante(k)), '_blank', 'noopener');
    const { data, error } = await db.rpc('sinal_avisar', { p_id: SN.id });
    if (error || !data) { b.disabled = false; toast(erroMsg(error || {}), { erro: true }); return; }
    SN.d = data; renderSinal(); scrollTo(0, 0);
  },
  sinal: id => mSinal(id),
  cobrasinal(id) { const a = byId('ags', id), c = a && byId('clientes', a.cli); if (c) mMsg({ titulo: `Pedir o sinal para ${primeiro(c) || 'cliente'}`, tel: c.tel, padrao: msgSinal(a) }); },
  cancel: id => sinRec(byId('ags', id) || {}) ? mCancelar(id) : confirmar('Cancelar agendamento?', 'O horário volta a ficar livre na agenda e no link.', 'cancelok', id, 'Cancelar agendamento'),
  cancelok: id => { close(); upAg(id, { status: 'cancelado' }, 'Agendamento cancelado'); },
  reabrir: id => upAg(id, { status: 'marcado', pago: false, multa: 0, multa_paga: false, pagamentos: [], gorjeta: 0, pago_em: null, ...(byId('ags', id)?.sinDev ? { sinal_devolvido_em: null } : {}) }),
  dia(n) { ui.dia = addD(ui.dia, ui.modo === 'sem' ? +n * 7 : +n); render(); }, hoje() { ui.dia = today(); render(); },
  modo(m) { ui.modo = m; render(); }, verdia(d) { ui.dia = d; ui.modo = 'dia'; render(); },
  atualizar: async () => { veVersao(true); if (await recarregar()) toast('Agenda atualizada'); },
  attapp: () => atualizarApp(), novadepois() { ui.novaDepois = ui.nova; $('#nova').hidden = true; },
  cli: id => mCli(id), srv: id => mSrv(id),
  // abre a mensagem para editar antes de enviar
  lemb(id) {
    const a = byId('ags', id); if (!a) return;
    mMsg({ titulo: `Lembrete para ${primeiro(byId('clientes', a.cli)) || 'cliente'}`, tel: byId('clientes', a.cli)?.tel, padrao: msgLembrete(a),
      depois() { a.lemb = new Date().toISOString(); render(); q(db.from('agendamentos').update({ lembrete_em: a.lemb }).eq('id', id)); } });
  },
  lembpro(x) {
    const [id, d] = x.split('|'), p = byId('equipe', id), l = agsDoPro(id, d); if (!p || !l.length) return;
    mMsg({ titulo: `Lembrete para ${primeiro(p)}`, sub: 'A mensagem leva todos os atendimentos do dia. O WhatsApp abre com ela pronta e você só aperta enviar.', tel: p.whats, padrao: msgEquipe(p, d, l),
      depois() { const av = avPro(); for (const k in av) if (k.split('|')[1] < today()) delete av[k]; av[x] = assina(l); lsSet(LS_AVPRO, JSON.stringify(av)); render(); } });
  },
  msgpadrao() { if (ui.msg) $('#l-txt').value = ui.msg.padrao; },
  msgenviar() {
    const o = ui.msg, txt = ($('#l-txt')?.value || '').trim();
    if (!o) return;
    if (!txt) { falha('Escreva a mensagem antes de enviar.'); return; }
    window.open(wa(o.tel, txt), '_blank', 'noopener');
    close(); ui.msg = null; o.depois?.();
  },
  lembaba(x) { ui.lembAba = x; render(); },
  veravoltar() { ui.lembAba = 'voltar'; go('lembretes'); },
  async voltar(id) {
    const x = horaDeVoltar().find(y => y.c.id === id); if (!x) return;
    const t = modelo('retorno'), k = /\{\s*fidelidade\s*\}/i.test(t) ? await cartaoDe(x.c) : null;
    const v = { ...varsBase(x.c), servico: x.s.nome, profissional: byId('equipe', x.u.pro)?.nome || '', fidelidade: txtFid(k, x.c) };
    mMsg({ titulo: `Chamar ${primeiro(x.c)} de volta`, tel: x.c.tel, padrao: preencher(t, v),
      depois() { x.c.retAv = new Date().toISOString(); render(); q(db.from('clientes').update({ retorno_avisado_em: x.c.retAv }).eq('id', id)); } });
  },
  aniv(id) { const c = byId('clientes', id); if (c) mMsg({ titulo: `Parabéns para ${primeiro(c)}`, tel: c.tel, padrao: msgAniv(c) }); },
  async resgatar(id) {
    const c = byId('clientes', id); if (!c) return;
    if (await q(db.from('clientes').update({ fidelidade_resgates: c.resg + 1 }).eq('id', id))) { c.resg++; toast('Prêmio registrado como usado'); preencherFid(c); }
  },
  async enviarcartao(id) {
    const c = byId('clientes', id), k = await cartaoDe(c); if (!k) return;
    mMsg({ titulo: `Cartão de ${primeiro(c)}`, tel: c.tel, padrao: `Oi, ${primeiro(c)}! Este é o seu cartão fidelidade de ${S.biz.nome}. ${txtFid(k, c)}` });
  },
  async copycartao(id) { const l = linkCartao(byId('clientes', id)); try { await navigator.clipboard.writeText(l); toast('Link do cartão copiado'); } catch (e) { toast(l); } },
  modpadrao(k) { const t = $(`#mod-${k}`); if (t) t.value = MODELOS[k][2]; },
  insvar(v) { const t = ui.ta && document.contains(ui.ta) ? ui.ta : $('#mod-confirmacao'); if (!t) return; const a = t.selectionStart ?? t.value.length, b = t.selectionEnd ?? a, ins = (a && !/\s/.test(t.value[a - 1]) ? ' ' : '') + `{${v}}`; t.value = t.value.slice(0, a) + ins + t.value.slice(b); t.focus(); t.setSelectionRange(a + ins.length, a + ins.length); },
  async conf(id) { const a = byId('ags', id); a.conf = new Date().toISOString(); render(); await q(db.from('agendamentos').update({ confirmado_em: a.conf }).eq('id', id)); },
  async desconf(id) { const a = byId('ags', id); a.conf = null; render(); await q(db.from('agendamentos').update({ confirmado_em: null }).eq('id', id)); },
  lembdia(d) { ui.lembDia = d; render(); },
  acesso: id => mAcesso(id),
  icone: () => mIcone(),
  eqaba(x) { ui.eqAba = x; render(); $(`[data-act=eqaba][data-id=${x}]`)?.focus(); },
  eqpagar: id => mPagar(id), eqver: id => mPagto(id), eqmais() { ui.eqMais = true; render(); },
  eqdel(id) { const x = S.eqPags.find(y => y.id === id); confirmar('Excluir pagamento?', `Os ${brl(x.valor)} de ${esc(nomePro(x.pro))} voltam para "Falta pagar".`, 'eqdelok', id, 'Excluir pagamento', true); },
  async eqdelok(id) { if (await q(db.from('equipe_pagamentos').delete().eq('id', id))) { close(); toast('Pagamento excluído. O valor voltou para "Falta pagar".'); await recarregar(); } },
  eqmodo(m) { ui.eqModo = m; render(); $(`[data-act=eqmodo][data-id=${m}]`)?.focus(); },
  delconvite(id) { confirmar('Cancelar convite?', 'O link enviado deixa de funcionar. Para dar acesso depois, será preciso criar um convite novo.', 'delconviteok', id, 'Cancelar convite', true); },
  async delconviteok(id) { close(); if (await q(db.from('convites').delete().eq('id', id))) { toast('Convite cancelado'); await recarregar(); } },
  async copyconvite(id) { const pr = byId('equipe', id), c = S.convites.find(x => x.pro === id); const t = msgConvite(pr, c); try { await navigator.clipboard.writeText(t); toast('Mensagem copiada'); } catch (e) { toast(linkConvite(c)); } },
  async novoacesso(id, b) { if (b) b.disabled = true; const t = await q(db.rpc('gerar_novo_acesso', { p_profissional: id })); if (b) b.disabled = false; if (typeof t === 'string') mNovoAcesso(id, t); },
  async copyacesso() { const t = ui.acessoMsg || ''; try { await navigator.clipboard.writeText(t); toast('Mensagem copiada'); } catch (e) { toast(t); } },
  acsair() { AC.fora = true; history.replaceState(null, '', location.pathname + '#entrar'); render(); },
  remacesso(id) { confirmar('Remover acesso?', `${esc(byId('equipe', id)?.nome)} não vai mais conseguir entrar neste negócio.`, 'remacessook', id, 'Remover acesso', true); },
  async remacessook(id) { close(); if (await q(db.rpc('remover_acesso', { p_profissional: id }))) { toast('Acesso removido'); await recarregar(); } },
  trocarneg() { modal(`<h2>Trocar de negócio</h2>${S.lista.map(x => `<div class="row"><div class="g"><b>${esc(x.nome)}</b><small>${PAPEL[x.papel]}</small></div>${x.id === S.biz.id ? '<span class="chip concluido">Aberto</span>' : `<button class="btn s p" data-act="abrirneg" data-id="${x.id}">Abrir</button>`}</div>`).join('')}<div class="acts" style="margin-top:12px"><button class="btn" data-act="close">Fechar</button></div>`); },
  async abrirneg(id) { close(); lsSet(LS_NEG, id); carregando = true; render(); try { await carregarNegocio(); } catch (e) { falha(erroMsg(e)); } carregando = false; go('painel'); },
  async verconvite() { carregando = true; render(); try { await carregarNegocio(); } catch (e) { carregando = false; render(); if (e.code !== 'sem_sessao') falha(erroMsg(e)); return; } carregando = false; if (semNegocio) toast('Nenhum convite para ' + user.email + ' ainda'); go('painel'); },
  pro(id) { if (!id && S.equipe.length >= (S.ass?.limite || plano().pros)) { modal(`<h2>Limite do plano</h2><p>O plano ${plano().nome} permite até ${S.ass?.limite || plano().pros} pessoas na equipe. Mude de plano para adicionar mais pessoas.</p><div class="acts"><button class="btn" data-act="close">Agora não</button><a class="btn p" href="#ajustes">Ver planos</a></div>`); return; } mPro(id); },
  delcli() { const id = $('#mbox form').dataset.id; confirmar('Excluir cadastro?', 'O cadastro e todo o histórico de agendamentos dele serão apagados. Não dá para desfazer.', 'delcliok', id, 'Excluir cadastro', true); },
  async delcliok(id) { close(); if (await q(db.from('clientes').delete().eq('id', id))) await recarregar(); },
  async delsrv() { const id = $('#mbox form').dataset.id, nome = byId('servicos', id)?.nome || 'Serviço'; close(); if (await q(db.from('servicos').update({ ativo: false }).eq('id', id))) { toast(`${nome} removido`, { desfazer: () => volta('servicos', id, `${nome} voltou`) }); await recarregar(); } },
  async delpro() { const id = $('#mbox form').dataset.id; if (S.fechado.some(x => x.curso && x.pro === id && x.data >= today())) { falha('Este profissional tem curso marcado. Mude quem ministra ou cancele o curso antes de remover.'); return; } if (S.ags.some(a => a.pro === id && a.status === 'marcado' && a.data >= today())) { falha('Reagende os horários marcados deste profissional antes de remover.'); return; } const nome = byId('equipe', id)?.nome || 'Profissional', deve = acerto(byId('equipe', id)).total; close(); if (await q(db.from('profissionais').update({ ativo: false }).eq('id', id))) { toast(`${nome} removido da equipe${deve > 0 ? `. Ainda faltava pagar ${brl(deve)}` : ''}`, { desfazer: () => volta('profissionais', id, `${nome} voltou para a equipe`) }); await recarregar(); } },
  desp() { modal(`<h2>Nova despesa</h2><form data-form="desp"><label for="d-desc">Descrição</label><input id="d-desc" name="desc" required><div class="grid2"><div><label for="d-val">Valor (R$)</label><input id="d-val" type="number" min="0" step="0.01" name="valor" required></div><div><label for="d-tipo">Tipo</label><select id="d-tipo" name="tipo"><option value="variavel">Variável</option><option value="fixa">Fixa (repete todo mês)</option></select></div></div><label for="d-data">Data</label><input id="d-data" type="date" name="data" value="${ui.mes === today().slice(0, 7) ? today() : ui.mes + '-01'}">${foot()}</form>`); },
  deldesp(id) { const d = fin(ui.mes).desp.find(x => x.id === id); confirmar('Excluir despesa?', `${esc(d?.desc || 'Esta despesa')} (${brl(d?.valor || 0)}) sai do financeiro. Não dá para desfazer.`, 'deldespok', id, 'Excluir despesa', true); },
  async deldespok(id) { close(); if (await q(db.from('despesas').delete().eq('id', id))) { toast('Despesa excluída'); await recarregar(); } },
  desfazer() { const f = toast.desfazer; fechaToast(); f?.(); },
  fechatoast() { fechaToast(); },
  pular() { $('#view h1')?.focus(); },
  irpara(id) { const el = document.getElementById(id); if (!el) return; el.scrollIntoView({ block: 'start' }); (el.matches('h2,h3') ? el : el.querySelector('h3'))?.focus({ preventScroll: true }); },
  meta() { modal(`<h2>Meta de faturamento</h2><form data-form="meta"><label for="m-v">Meta mensal (R$)</label><input id="m-v" type="number" min="0" step="100" name="meta" value="${S.meta}">${foot()}</form>`); },
  semlogo() { confirmar('Remover a logo?', 'O app volta a mostrar a inicial do nome. Quem já instalou no celular pode continuar vendo o ícone antigo até reinstalar.', 'semlogook', '', 'Remover logo'); },
  async semlogook() {
    close(); const antiga = S.biz.logo;
    if (await q(db.from('negocios').update({ logo_url: null }).eq('id', S.biz.id))) { if (caminhoLogo(antiga)) db.storage.from('logos').remove([caminhoLogo(antiga)]); S.biz.logo = ''; aplicarMarca(S.biz.nome, '', '#painel'); toast('Logo removida'); render(); }
  },
  plano(id) { const p = PLANOS.find(x => x.id === id); modal(`<h2>Plano ${p.nome}</h2><p>O pagamento da assinatura ainda está sendo integrado. Quando estiver pronto, este botão vai abrir o pagamento e o plano muda automaticamente depois da confirmação.</p><div class="acts"><button class="btn p" data-act="close">Entendi</button></div>`); },
  async copylinkpro(id) { const l = linkPro(id); try { await navigator.clipboard.writeText(l); toast('Link copiado'); } catch (e) { toast(l); } },
  async copylink() { const l = linkPublico(); try { await navigator.clipboard.writeText(l); toast('Link copiado'); } catch (e) { toast(l); } },
  async sair() { await db.auth.signOut({ scope: 'local' }); },   // só neste aparelho; trocar a senha é que desconecta os outros
  trocasenha() { modal(`<h2>Trocar senha</h2>${formSenha()}<div class="acts" style="margin-top:8px"><button class="btn" data-act="close">Cancelar</button></div>`); },
  assinar: id => mAssinar(id),
  verplano() { go('ajustes'); setTimeout(() => A.irpara('aj-plano'), 60); },
  async asstira(x) {
    const [pl, id] = x.split('|'), nome = byId('equipe', id)?.nome || 'Profissional';
    if (!await q(db.from('profissionais').update({ ativo: false }).eq('id', id))) return;
    toast(`${nome} removido da equipe`); await carregarTudo(); render(); mAssinar(pl);
  },
  async assfatura(_, b) { if (b.disabled) return; b.disabled = true; const r = await pedeAss('fatura'); b.disabled = false; if (r.url) abrePagto(r.url); else toast(r.erro, { erro: true }); },
  asstroca(id) {
    const p = planoAss(id), at = planoAss(S.ass.assinatura.plano), f = S.ass.assinatura.fatura; if (S.equipe.length > p.pros) { modal(`<h2>${S.equipe.length} pessoas na equipe</h2><p>O plano ${esc(p.nome)} vai até ${p.pros}. Remova ${S.equipe.length - p.pros === 1 ? '1 pessoa' : `${S.equipe.length - p.pros} pessoas`} na tela Equipe antes de mudar.</p><div class="acts"><button type="button" class="btn" data-act="close">Voltar</button><a class="btn p" href="#equipe">Ir para Equipe</a></div>`); return; }
    confirmar(`Mudar para ${esc(p.nome)}?`, `${S.ass.assinatura.pago_ate ? `O plano muda agora, para até ${p.pros} pessoas.` : `O plano vai até ${p.pros} pessoas e começa a valer quando a primeira mensalidade for paga.`} A mensalidade passa de ${brl(at.preco)} para ${brl(p.preco)} a partir da próxima cobrança${f && f.vence >= S.ass.hoje ? `, em ${dBR(f.vence)}` : ''}.`, 'asstrocaok', id, `Mudar para ${esc(p.nome)}`);
  },
  async asstrocaok(id, b) { b.disabled = true; const r = await pedeAss('trocar', { plano: id }); close(); if (r.erro) { toast(r.erro, { erro: true }); return; } await lerAssinatura();
    const a = S.ass?.assinatura; if (a?.fatura) a.fatura.valor = planoAss(id).preco;   // o aviso do Asaas com o valor novo chega segundos depois
    render(); toast(a?.pago_ate ? `Agora você está no plano ${planoAss(id).nome}` : `Plano trocado para ${planoAss(id).nome}`);
  },
  asscancela() { const a = S.ass.assinatura, ate = [a.pago_ate, S.ass.teste_ate].filter(Boolean).sort().at(-1); confirmar('Cancelar assinatura?', `Nada mais será cobrado. ${ate >= S.ass.hoje ? `Você continua usando até ${dBR(ate)}; depois disso` : 'O app fica pausado agora, e'} ninguém mais marca horário até você assinar de novo. Seus dados ficam guardados.`, 'asscancelaok', '', 'Cancelar assinatura', true); },
  async asscancelaok(_, b) { b.disabled = true; const r = await pedeAss('cancelar'); close(); if (r.erro) { toast(r.erro, { erro: true }); return; } await lerAssinatura(); render(); toast('Assinatura cancelada. Nada mais será cobrado.'); },
  assconfere: () => esperaPagto(),
  async csv(id, b) { b.disabled = true; try { await baixarCsv(id); } catch (e) { toast(erroMsg(e), { erro: true }); } b.disabled = false; },
  excluirconta: () => mExcluirConta(),
  authvoltar(r) { ui.confirmar = ''; go(r); },
  cvsair() { CV.fora = true; conviteEmail = ''; go('entrar'); },
  cvconta() { conviteEmail = CV.estado?.email || ''; go('entrar'); },
  async reenviar(_id, b) {
    const msg = $('#authmsg'); msg.className = 'msg'; msg.textContent = 'Enviando…'; b.disabled = true;
    const { error } = await db.auth.resend({ type: 'signup', email: ui.confirmar, options: { emailRedirectTo: location.origin + location.pathname } });
    b.disabled = false; msg.className = error ? 'msg err' : 'msg'; msg.textContent = error ? erroMsg(error) : 'E-mail enviado de novo. O link anterior deixou de valer.';
  },
  // um pedido por vez e uma espera depois: cada pedido gasta um dos poucos e-mails por hora do Supabase
  // e invalida o link do e-mail anterior
  async esqueci() {
    const email = ($('#u-email')?.value || '').trim(); const msg = $('#authmsg'); if (!msg) return;
    if (!email) { msg.className = 'msg err'; msg.textContent = 'Digite seu e-mail acima e clique de novo em "Esqueci a senha".'; return; }
    if (ui.esqueciEnviando) return;
    const falta = Math.ceil(((ui.esqueciAte || 0) - Date.now()) / 1000);
    if (falta > 0) { msg.className = 'msg'; msg.textContent = `${ui.esqueciTexto} Para pedir de novo, espere ${falta > 90 ? Math.ceil(falta / 60) + ' minutos' : falta + ' segundos'}.`; return; }
    ui.esqueciEnviando = true; msg.className = 'msg'; msg.textContent = 'Enviando…';
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    ui.esqueciEnviando = false;
    const equipe = ' Faz parte da equipe de um negócio? Peça a quem administra um novo acesso pelo app.';
    if (error) {
      const limite = error.status === 429 || /rate limit/i.test(error.message || '');
      ui.esqueciAte = Date.now() + (limite ? 5 * 60000 : 0);
      ui.esqueciTexto = erroMsg(error) + (limite ? equipe : '');
    } else {
      ui.esqueciAte = Date.now() + 60000;
      ui.esqueciTexto = `Enviamos um link para ${email}. Abra só o e-mail mais novo: cada pedido cancela o link anterior.${equipe}`;
    }
    const m = $('#authmsg'); if (m) { m.className = error ? 'msg err' : 'msg'; m.textContent = ui.esqueciTexto; }
  },
  psrv(id) { P.srv = id; P.hora = null; P.slots = []; const ap = prosDo(id); if (P.pro !== 'any' && !ap.some(x => x.id === P.pro)) P.pro = ap.length === 1 ? ap[0].id : 'any'; else if (P.pro === 'any' && ap.length === 1) P.pro = ap[0].id; pubAjustaDia(); if (P.data) pubSlots(); else renderPub(); },
  ppro(id) { P.pro = id; P.proOk = true; const x = proPub(id); if (P.srv && x && x.servicos?.length && !x.servicos.includes(P.srv)) { P.srv = null; P.hora = null; P.slots = []; } pubAjustaDia(); if (P.data && P.srv) pubSlots(); else renderPub(); },
  psoltar() { P.fixo = false; P.pro = 'any'; history.replaceState(null, '', location.pathname + '?agendar=' + encodeURIComponent(P.slug)); if (P.srv && !prosDo(P.srv).length) P.srv = null; pubAjustaDia(); if (P.data && P.srv) pubSlots(); else renderPub(); },
  pdata(d) { P.data = d; pubSlots(); },
  phora(h) { P.hora = h; renderPub(); $('#p-nome')?.focus(); },
  pubnovo() { Object.assign(P, { srv: null, proOk: false, pro: P.fixo ? P.pro : 'any', data: null, hora: null, slots: [], ok: null }); renderPub(); scrollTo(0, 0); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return; const f = A[b.dataset.act]; if (!f) return;
  e.preventDefault(); f(b.dataset.id, b);
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) close(); });

function slugify(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'negocio'; }

const F = {
  async auth(v, _id, f) {
    const msg = $('#authmsg'); msg.className = 'msg'; msg.textContent = 'Aguarde…';
    if (f.dataset.modo === 'cadastro') {
      const { data, error } = await db.auth.signUp({ email: v.email, password: v.senha, options: { emailRedirectTo: location.origin + location.pathname } });
      const semEmail = error && ['over_email_send_rate_limit', 'email_address_not_authorized'].includes(error.code) && !/only request this after/i.test(error.message);
      if (error) { msg.className = 'msg err'; msg.textContent = semEmail ? 'Não conseguimos enviar o e-mail de confirmação agora, porque muitas contas foram criadas na última hora. Sua conta ainda não foi criada. Tente de novo em uma hora.' : erroMsg(error); return; }
      // e-mail já confirmado antes: o Supabase responde "ok" sem criar nada e sem mandar e-mail
      if (!data.session && data.user?.identities?.length === 0) { msg.className = 'msg err'; msg.textContent = 'Este e-mail já tem conta. Use "Entrar".'; return; }
      if (!data.session) { ui.confirmar = ui.emailAnt = v.email; render(); $('#authc h2')?.focus(); }
    } else {
      const { error } = await db.auth.signInWithPassword({ email: v.email, password: v.senha });
      if (error && /Email not confirmed/i.test(error.message)) { ui.confirmar = v.email; render(); $('#authc h2')?.focus(); return; }
      if (error) { msg.className = 'msg err'; msg.textContent = erroMsg(error); }
    }
  },
  async aceitarconvite(v) {
    const msg = $('#authmsg'); msg.className = 'msg';
    if ((v.s1 || '').length < SENHA_MIN) { falha(`A senha precisa ter pelo menos ${SENHA_MIN} caracteres`, '[name=s1]'); return; }
    if (v.s1 !== v.s2) { falha('As duas senhas estão diferentes', '[name=s2]'); return; }
    msg.textContent = 'Criando sua conta…';
    const j = await conviteChama({ acao: 'aceitar', senha: v.s1 });
    if (j.situacao === 'existe' || j.situacao === 'aceito') { conviteEmail = j.email; CV.estado = j; go('entrar'); toast('Você já tem conta. Entre com sua senha.'); return; }
    if (!j.ok) { msg.className = 'msg err'; msg.textContent = j.erro || 'Não foi possível criar a conta agora.'; return; }
    const { error } = await db.auth.signInWithPassword({ email: j.email, password: v.s1 });
    if (error) { msg.className = 'msg err'; msg.textContent = erroMsg(error); }
  },
  async novoacesso(v) {
    const msg = $('#authmsg'); msg.className = 'msg';
    if ((v.s1 || '').length < SENHA_MIN) { falha(`A senha precisa ter pelo menos ${SENHA_MIN} caracteres`, '[name=s1]'); return; }
    if (v.s1 !== v.s2) { falha('As duas senhas estão diferentes', '[name=s2]'); return; }
    msg.textContent = 'Salvando…';
    const j = await acessoChama({ acao: 'salvar', senha: v.s1 });
    if (j.situacao === 'invalido') { AC.estado = j; render(); return; }
    if (!j.ok) { msg.textContent = ''; falha(j.erro || 'Não foi possível salvar a senha agora.'); return; }
    AC.fora = true; ui.linkErro = '';
    if (user) await db.auth.signOut({ scope: 'local' });
    history.replaceState(null, '', location.pathname + '#painel');
    const { error } = await db.auth.signInWithPassword({ email: j.email, password: v.s1 });
    if (error) { go('entrar'); toast('Senha nova salva. Entre com ela.'); } else toast('Senha nova salva');
  },
  // Tudo é gravado com números (id) escolhidos antes: se a internet cair no meio, tentar de novo continua
  // de onde parou, sem criar dois negócios nem deixar o negócio sem serviços ou sem profissional.
  async onb(v) {
    const nome = v.nome.trim(), pro = v.pro.trim();
    if (!nome) { falha('Escreva o nome do negócio', '[name=nome]'); return; }
    if (!pro) { falha('Escreva seu nome', '[name=pro]'); return; }
    if (ui.onb?.uid !== user.id) ui.onb = { uid: user.id, neg: uuid(), pro: uuid(), srv: SEG[v.tipo].srv.map(([nome, dur, preco]) => ({ id: uuid(), nome, duracao_min: dur, preco })), tipo: v.tipo };
    const o = ui.onb, id = o.neg, base = slugify(nome), curto = base.length < 3 ? base + '-ag' : base;
    if (o.tipo !== v.tipo && !o.feito) { o.tipo = v.tipo; o.srv = SEG[v.tipo].srv.map(([nome, dur, preco]) => ({ id: uuid(), nome, duracao_min: dur, preco })); }
    const jaTem = (e, tab) => e?.code === '23505' && String(e.message).includes(tab + '_pkey');   // gravou da outra vez, só a resposta não chegou
    if (!o.feito) {
      let slug = curto;
      for (let i = 0; i < 6 && !o.feito; i++) {
        const { error } = await db.from('negocios').insert({ id, nome, tipo: v.tipo, whatsapp: digits(v.whats), slug });
        if (!error || jaTem(error, 'negocios')) o.feito = true;
        else if (error.code === '23505') slug = `${curto}-${Math.random().toString(36).slice(2, 6)}`;
        else { falha(erroMsg(error)); return; }
      }
      if (!o.feito) { falha('Não foi possível criar o link. Tente outro nome.', '[name=nome]'); return; }
    }
    for (const [tab, dados] of [['servicos', o.srv.map(s => ({ ...s, negocio_id: id }))], ['profissionais', { id: o.pro, negocio_id: id, nome: pro, comissao: 0, user_id: user.id }]]) {
      const { error } = await db.from(tab).insert(dados);
      if (error && !jaTem(error, tab)) { falha(erroMsg(error)); return; }
    }
    lsSet(LS_NEG, id); ui.onb = null;
    if (v.logo?.size) { try { await enviarLogo(id, v.logo); } catch (e) { toast('Negócio criado, mas a logo não subiu: ' + erroMsg(e) + '. Tente de novo em Ajustes.', { erro: true }); } }
    await carregarNegocio(); go('painel'); toast('Negócio criado. Bem-vindo!');
  },
  async novasenha(v) {
    if ((v.s1 || '').length < SENHA_MIN) { falha(`A senha precisa ter pelo menos ${SENHA_MIN} caracteres`, '[name=s1]'); return; }
    if (v.s1 !== v.s2) { falha('As duas senhas não são iguais. Digite a mesma senha nos dois campos.', '[name=s2]'); return; }
    const { error } = await db.auth.updateUser({ password: v.s1 });
    if (error) { falha(ui.recuperar && /reauthenticat/i.test(error.message || '') ? 'O prazo para criar a senha acabou. Saia e peça outro link em "Esqueci a senha".' : erroMsg(error)); return; }
    const recuperando = ui.recuperar; ui.recuperar = false; lsDel(LS_SENHA); close();
    toast('Senha nova salva');
    if (recuperando) { history.replaceState(null, '', location.pathname + '#painel'); render(); }
  },
  async assinar(v, id) {
    const r = await pedeAss('assinar', { plano: id, forma: v.forma, nome: v.nome.trim(), documento: v.documento, volta: location.origin + location.pathname });
    if (r.erro) { falha(r.erro, /CPF/.test(r.erro) ? '[name=documento]' : /nome completo/.test(r.erro) ? '[name=nome]' : null); return; }
    if (r.url) { abrePagto(r.url); return; }
    await lerAssinatura(); close(); render(); toast('A cobrança está sendo preparada. Toque em Pagar em um minuto.');
  },
  async excluirconta(v) {
    if (!v.ciente) { falha('Marque a caixinha para confirmar', '[name=ciente]'); return; }
    // confere a senha (o banco também exige que ela tenha sido digitada agora há pouco)
    const { error } = await db.auth.signInWithPassword({ email: user.email, password: v.senha });
    if (error) { /Invalid login credentials/i.test(error.message) ? falha('Senha incorreta', '[name=senha]') : falha(erroMsg(error)); return; }
    // assinatura valendo: cancela primeiro, para a cobrança não continuar depois que a conta some
    for (const n of S?.ass ? S.lista.filter(x => x.papel === 'dono') : []) {
      const { data, error } = await db.rpc('minha_assinatura', { p_negocio: n.id }); if (error) { falha(erroMsg(error)); return; }
      if (data?.assinatura && !data.assinatura.cancelada) { const r = await pedeAss('cancelar', { negocio: n.id }); if (r.erro) { falha('Não deu para cancelar a assinatura, então nada foi apagado. ' + r.erro); return; } }
    }
    // logos e fotos saem antes: depois que a conta some, ninguém mais tem permissão para apagar
    for (const n of (S?.lista || []).filter(x => x.papel === 'dono')) {
      for (;;) {
        const l = await db.storage.from('logos').list(n.id, { limit: 100 }); if (l.error) throw l.error;
        if (!l.data.length) break;
        const r = await db.storage.from('logos').remove(l.data.map(x => `${n.id}/${x.name}`)); if (r.error) throw r.error;
        if (!r.data?.length) throw new Error('Não foi possível apagar as imagens do negócio. Tente de novo.');
      }
    }
    if (!await q(db.rpc('excluir_minha_conta'))) return;
    try { localStorage.removeItem(LS_NEG); } catch (e) { }
    close(); history.replaceState(null, '', location.pathname + '#inicio');
    await db.auth.signOut({ scope: 'local' });
    toast('Conta excluída. Seus dados foram apagados.');
  },
  async comanda(v, id) {
    cmdLer(); const c = ui.cmd, a = byId('ags', id); if (!c || !a) return;
    const T = cmdTotais(), upd = { valor: r2(c.valor), itens: c.itens.map(i => ({ tipo: i.tipo, ref: i.ref || null, nome: i.nome, valor: r2(i.valor), qtd: i.qtd || 1, ...(i.dur ? { dur: i.dur } : {}) })), desconto: Math.min(r2(c.desc), bruto(cmdTmp())), gorjeta: r2(c.gorj), ...(c.srv && gestor() ? { servico_id: c.srv } : {}) };
    const sin = r2(c.sinal), sinAnt = sinRec(a);
    if (sin > val(cmdTmp()) + r2(c.gorj) + 0.004) { falha('O sinal passa do total da comanda. Confira o valor.', '[name=csinal]'); return; }
    if (sin !== sinAnt) Object.assign(upd, sin ? { sinal: sin, sinal_em: a.sinEm || new Date().toISOString(), sinal_devolvido_em: null } : { sinal: 0 }, { sinal_mudou_em: new Date().toISOString(), sinal_mudou_por: byId('equipe', S.meuPro)?.nome || 'Administrador' });
    let msg = 'Comanda salva em aberto', fechou = false, troco = 0, recebidos = [];
    if (v.acao === 'receber') {
      const novos = c.pags.map(x => ({ forma: x.forma, valor: r2(String(x.valor).replace(',', '.')) })).filter(x => x.valor > 0);
      if (!novos.length && T.falta) { falha('Digite o valor recebido'); return; }
      let soma = novos.reduce((t, x) => t + x.valor, 0);
      if (soma > T.falta + 0.004) {
        const din = novos.find(x => x.forma === 'dinheiro');
        if (!din || soma - T.falta > din.valor + 0.004) { falha('O valor recebido passa do que falta. Confira os valores.'); return; }
        troco = r2(soma - T.falta); din.valor = r2(din.valor - troco); soma = T.falta;
      }
      const em = new Date().toISOString();
      recebidos = novos.filter(x => x.valor > 0);
      upd.pagamentos = [...(a.pags || []), ...recebidos.map(x => ({ ...x, em }))];
      if (soma >= T.falta - 0.004) { upd.pago = true; upd.pago_em = em; fechou = true; msg = 'Comanda fechada'; }
      else msg = `Pagamento registrado. Falta ${brl(T.falta - soma)}`;
    }
    // o funcionário salva pela função do banco, que refaz a conta e só aceita pagamentos novos
    if (!await q(gestor() ? db.from('agendamentos').update(upd).eq('id', id) : db.rpc('salvar_minha_comanda', { p_id: id, p_valor: upd.valor, p_itens: upd.itens, p_desconto: upd.desconto, p_gorjeta: upd.gorjeta, p_sinal: sin, p_novos: recebidos, p_receber: v.acao === 'receber', ...(c.srv ? { p_servico: c.srv } : {}) }))) return;
    close(); ui.cmd = null; await recarregar();
    const b = byId('ags', id), cl = byId('clientes', b?.cli);
    if (fechou) modal(`<h2>Comanda fechada</h2><p style="margin-top:0">${esc(cl?.nome || '')} · total ${brl(val(b))}${b.gorj ? ` + ${brl(b.gorj)} de gorjeta` : ''}.</p>${troco ? `<p style="font-size:20px"><b>Troco: ${brl(troco)}</b></p>` : ''}<div class="acts">${cl?.tel ? `<a class="btn" target="_blank" rel="noopener" href="${wa(cl.tel, msgRecibo(b))}">Enviar recibo no WhatsApp</a>` : ''}<button class="btn p" data-act="close">Pronto</button></div>`);
    else toast(msg);
  },
  async cmdhora(v, id) {
    const a = byId('ags', id); if (!a) return;
    if (!v.data || !v.hora) { falha('Escolha o dia e a hora', v.data ? '[name=hora]' : '[name=data]'); return; }
    if (v.data !== a.data || v.hora !== a.hora) {
      const feito = a.status === 'concluido', dur = gestor() ? durSrv(a.pro, a.srv) + durExtras(a) : durDe(a);
      if (feito && v.data > today() && v.data !== a.data) { falha(`Este atendimento já foi concluído. Para marcar em um dia que ainda vai chegar, toque em Desfazer na agenda e depois em ${gestor() ? 'Editar' : 'Mudar horário'}.`, '[name=data]'); return; }
      if (!feito && v.data < today()) { falha('Escolha um dia a partir de hoje', '[name=data]'); return; }
      const cur = temFechado(v.data, a.pro, tm(v.hora), dur); if (cur && !(cur.bloq && feito)) { falha(cur.bloq ? 'A agenda está fechada nesse horário. Abra a agenda antes ou escolha outro.' : `A agenda está fechada nesse horário por causa do curso ${cur.nome}`, '[name=hora]'); return; }
      if (temAg(v.data, a.pro, tm(v.hora), dur, id)) { falha(gestor() ? `${byId('equipe', a.pro)?.nome.split(' ')[0] || 'O profissional'} já tem outro atendimento nesse horário` : 'Você já tem outro atendimento nesse horário', '[name=hora]'); return; }
      if (!await q(db.rpc('mudar_horario', { p_id: id, p_inicio: toISO(v.data, v.hora) }))) return;
      ui.dia = v.data; toast('Horário do atendimento mudado'); await recarregar();
    }
    if (v.volta !== 'comanda') { close(); return; }
    mComanda(id, true);
  },
  async balcao(v) {
    if (!gestor()) {
      const id = await q(db.rpc('nova_minha_comanda', { p_negocio: S.biz.id, p_servico: v.srv, p_horario: v.hora, p_nome: (v.nn || '').trim(), p_telefone: digits(v.nt) }));
      if (!id) return;
      close(); ui.dia = today(); await recarregar(); mComanda(id); toast('Comanda aberta'); return;
    }
    const s = byId('servicos', v.srv); if (!s || !v.hora || !v.fim) return;
    const dia = v.data || today(), a0 = tm(v.hora), dur = tm(v.fim) - a0;
    if (dia > today() || (dia === today() && a0 > nowMin())) { falha('Essa hora ainda não chegou. Para marcar um horário, use Novo agendamento em "Vou atender".', dia > today() ? '[name=data]' : '[name=hora]'); return; }
    if (dur < 5) { falha('A hora do fim precisa ser depois da hora em que começou', '[name=fim]'); return; }
    if (dur > 720) { falha('O atendimento pode ter no máximo 12 horas', '[name=fim]'); return; }
    const bate = S.ags.find(x => x.pro === v.pro && x.data === dia && x.status !== 'cancelado' && a0 < tm(x.hora) + durDe(x) && a0 + dur > tm(x.hora));
    if (bate) { falha(`${byId('equipe', v.pro)?.nome.split(' ')[0]} já tem ${byId('clientes', bate.cli)?.nome || 'outro atendimento'} das ${bate.hora} às ${hm(tm(bate.hora) + durDe(bate))}. Corrija a hora em que começou ou terminou.`, '[name=fim]'); return; }
    let cli = v.cli;
    if (!cli) {
      const nome = (v.nn || '').trim();
      if (nome) { cli = uuid(); if (!await q(db.from('clientes').insert({ id: cli, negocio_id: S.biz.id, nome, telefone: digits(v.nt) || null }))) return; }
      else { const av = S.clientes.find(c => c.nome === 'Cliente sem cadastro'); cli = av?.id; if (!cli) { cli = uuid(); if (!await q(db.from('clientes').insert({ id: cli, negocio_id: S.biz.id, nome: 'Cliente sem cadastro' }))) return; } }
    }
    const id = uuid(), inicio = toISO(dia, v.hora), fim = new Date(new Date(inicio).getTime() + dur * 60000).toISOString();
    if (!await q(db.from('agendamentos').insert({ id, negocio_id: S.biz.id, cliente_id: cli, servico_id: s.id, profissional_id: v.pro, inicio, fim, status: 'concluido', pago: false, origem: 'balcao', valor: precoDe(v.pro, s.id), ...(ui.procs.length ? { itens: itensProcs(v.pro).map((i, k) => ({ ...i, valor: byId('servicos', i.ref) ? precoDe(v.pro, i.ref) : i.valor })) } : {}) }))) return;
    close(); ui.dia = dia; await recarregar(); mComanda(id); toast('Comanda aberta');
  },
  async prod(v, id) {
    const d = { nome: v.nome.trim().slice(0, 80), preco: Math.max(0, r2(v.preco)) };
    const ok = id ? await q(db.from('produtos').update(d).eq('id', id)) : await q(db.from('produtos').insert({ ...d, negocio_id: S.biz.id }));
    if (ok) { close(); toast(id ? 'Produto salvo' : 'Produto cadastrado'); await recarregar(); }
  },
  async ag(v, id) {
    if (!v.hora) { falha('Escolha um horário livre ou toque em "Outro horário"', '[name=hora]'); return; }
    if (v.hora === 'outro') { if (!v.livre) { falha('Digite a hora em que começa', '[name=livre]'); return; } const r = outroHorario($('#mbox form')); if (r.erro) { falha(r.erro, '[name=livre]'); return; } v.hora = v.livre; }
    let cli = v.cli;
    if (!cli) {
      if (!v.nn?.trim()) { falha('Informe o nome do ' + seg().cli.toLowerCase(), '[name=nn]'); return; }
      cli = uuid();
      if (!await q(db.from('clientes').insert({ id: cli, negocio_id: S.biz.id, nome: v.nn.trim(), telefone: digits(v.nt) || null }))) return;
    }
    const inicio = toISO(v.data, v.hora), fim = new Date(new Date(inicio).getTime() + durForm($('#mbox form')) * 60000).toISOString(), valor = String(v.valor ?? '').trim() === '' ? precoDe(v.pro, v.srv) : Math.max(0, r2(v.valor));
    const sinal = Math.max(0, r2(v.sinal)), old = id ? byId('ags', id) : null;
    const total = r2(valor + somaProcs()), procs = itensProcs(v.pro), resto = (old?.itens || []).filter(i => !i.dur);
    if (sinal > total) { falha('O sinal não pode ser maior que o valor do atendimento', '[name=sinal]'); return; }
    const campos = { ...mudaSinal(old, sinal, v.sinpago || ''), cliente_id: cli, servico_id: v.srv, profissional_id: v.pro, inicio, fim, status: 'marcado', valor, ...(procs.length || (old && extrasDe(old).length) ? { itens: [...procs, ...resto] } : {}) };
    const mudou = !id || (old && (old.data !== v.data || old.hora !== v.hora));
    if (id && mudou) Object.assign(campos, { lembrete_em: null, confirmado_em: null });
    const novoId = id || uuid();
    const ok = id ? await q(db.from('agendamentos').update(campos).eq('id', id))
      : await q(db.from('agendamentos').insert({ ...campos, id: novoId, negocio_id: S.biz.id }));
    if (!ok) return;
    if (!id && !valor && precoDe(v.pro, v.srv)) await q(db.from('agendamentos').update({ valor: 0 }).eq('id', novoId));   // ao criar, o banco troca zero pelo preço do serviço; cortesia precisa deste segundo passo
    close(); ui.dia = v.data; toast(!id ? 'Agendamento criado' : mudou ? 'Horário reagendado' : 'Agendamento salvo'); await recarregar();
    // oferece mandar a confirmação logo em seguida
    const a = byId('ags', novoId), c = a && byId('clientes', a.cli);
    const temZap = digits(c?.tel).length >= 10;
    if (a && cobraSin(a) && temZap && (mudou || !(old && sinPend(old)))) mMsg({ titulo: 'Pedir o sinal?', sub: `O horário de ${esc(primeiro(c))} está guardado${a.sinAte ? ` até ${ateTxt(a.sinAte)}` : ''}. ${S.biz.sinal.pix ? 'A mensagem já leva o link com a chave Pix; ajuste se quiser.' : 'Ajuste a mensagem se quiser e combine como a pessoa vai pagar.'}`, nao: 'Agora não', tel: c.tel, padrao: msgSinal(a) });
    else if (a && temZap && sinRec(a) && !(old && sinRec(old))) mMsg({ titulo: 'Avisar que está confirmado?', sub: `Sinal recebido. Quer avisar ${esc(primeiro(c))} pelo WhatsApp?`, nao: 'Agora não', tel: c.tel, padrao: `Recebemos o sinal de ${brl(a.sinal)}. ${preencher(modelo('confirmacao'), varsAg(a))}` });
    else if (a && mudou && temZap) mMsg({ titulo: id ? 'Avisar da mudança?' : 'Mandar confirmação?', sub: `${id ? 'Horário reagendado' : 'Agendamento criado'}. Quer avisar ${esc(primeiro(c))} pelo WhatsApp? O texto já está pronto; ajuste se quiser.`, nao: 'Agora não', tel: c.tel, padrao: preencher(modelo('confirmacao'), varsAg(a)) });
  },
  async fechar(v) {
    const h = $('#mbox form').dataset.tipo === 'hora', de = v.de, ate = h ? de : v.ate || de;
    if (!de) { falha('Escolha o dia', '[name=de]'); return; }
    if (de < today()) { falha('Escolha um dia a partir de hoje', '[name=de]'); return; }
    if (ate < de) { falha('O último dia precisa ser igual ou depois do primeiro', '[name=ate]'); return; }
    if (h && (!v.ini || !v.fim)) { falha('Informe a hora do começo e a do fim', v.ini ? '[name=fim]' : '[name=ini]'); return; }
    if (h && v.fim <= v.ini) { falha('A hora do fim precisa ser depois do começo', '[name=fim]'); return; }
    const id = await q(db.rpc('fechar_agenda', { p_negocio: S.biz.id, p_profissional: v.pro || (gestor() ? null : S.meuPro), p_de: de, p_ate: ate, p_ini: h ? v.ini : null, p_fim: h ? v.fim : null, p_motivo: (v.motivo || '').trim() }));
    if (!id) return;
    close(); ui.dia = de; await recarregar();
    toast('Agenda fechada', { desfazer: async () => { if (await q(db.rpc('abrir_agenda', { p_id: id }))) await recarregar(); } });
  },
  async meuag(v) {
    const nome = (v.nn || '').trim(), tel = digits(v.nt);
    if (nome.length < 2) { falha('Informe o nome', '[name=nn]'); return; }
    if (tel.length < 10 || tel.length > 13) { falha('Informe o WhatsApp com DDD', '[name=nt]'); return; }
    if (!v.hora) { falha('Escolha um horário livre ou toque em "Outro horário"', '[name=hora]'); return; }
    if (v.hora === 'outro') { if (!v.livre) { falha('Digite a hora em que começa', '[name=livre]'); return; } const r = outroHorario($('#mbox form')); if (r.erro) { falha(r.erro, '[name=livre]'); return; } v.hora = v.livre; }
    const r = await q(db.rpc('marcar_na_minha_agenda', { p_negocio: S.biz.id, p_servico: v.srv, p_dia: v.data, p_horario: v.hora, p_nome: nome, p_telefone: tel }));
    if (!r) return;
    close(); ui.dia = v.data; await recarregar();
    const outro = semAcento(r.cliente || nome) !== semAcento(nome);
    toast(outro ? `Horário marcado. Este WhatsApp já estava cadastrado como ${r.cliente}.` : 'Horário marcado');
  },
  async falta(v, id) { close(); await upAg(id, { status: 'falta', multa: +v.multa || 0, multa_paga: false, ...devolveSinal(v) }, 'Falta registrada'); },
  async cancelar(v, id) { close(); await upAg(id, { status: 'cancelado', ...devolveSinal(v) }, 'Agendamento cancelado'); },
  async sinal(v, id) {
    const a = byId('ags', id), valor = r2(String(v.valor ?? '').replace(',', '.')), recebe = v.acao === 'receber';
    if (recebe && valor <= 0) { falha('Digite o valor recebido', '[name=valor]'); return; }
    if (String(v.valor ?? '').trim() === '' || valor < 0) { falha('Digite o valor do sinal', '[name=valor]'); return; }
    if (!await q(recebe ? db.rpc('receber_sinal', { p_id: id, p_valor: valor, p_forma: v.forma || 'pix' }) : db.rpc('mudar_sinal', { p_id: id, p_valor: valor }))) return;
    close(); toast(recebe ? 'Sinal recebido: horário confirmado' : valor ? 'Valor do sinal salvo' : 'Horário confirmado sem sinal'); await recarregar();
    const c = recebe && byId('clientes', a?.cli), b = c && byId('ags', id);
    if (b && b.status === 'marcado' && digits(c.tel).length >= 10) mMsg({ titulo: 'Avisar que está confirmado?', sub: `Sinal recebido. Quer avisar ${esc(primeiro(c))} pelo WhatsApp?`, nao: 'Agora não', tel: c.tel, padrao: `Recebemos o sinal de ${brl(b.sinal)}. ${preencher(modelo('confirmacao'), varsAg(b))}` });
  },
  async sinalcfg(v) {
    const n = { ativo: !!v.ativo, pct: Math.round(+v.pct), pix: (v.pix || '').trim(), prazo: +v.prazo, devolve: +v.devolve };
    if (!(n.pct >= 1 && n.pct <= 100)) { falha('Use de 1% a 100%', '[name=pct]'); return; }
    if (n.ativo && n.pix.length < 5) { falha('Digite a sua chave Pix', '[name=pix]'); return; }
    if (await q(db.from('negocios').update({ sinal_ativo: n.ativo, sinal_pct: n.pct, sinal_pix: n.pix, sinal_prazo_min: n.prazo, sinal_devolve_h: n.devolve }).eq('id', S.biz.id))) { S.biz.sinal = n; toast(n.ativo ? 'Sinal ligado' : 'Sinal salvo (desligado)'); render(); }
  },
  async cli(v, id) {
    const d = { nome: v.nome.trim(), telefone: digits(v.tel) || null, nascimento: v.nasc || null, ficha: v.ficha, notas: v.notas };
    const antes = id ? byId('clientes', id)?.av : false, agora = !!v.avisos;
    if (agora !== antes) Object.assign(d, agora ? { aceita_avisos: true, aceite_avisos_em: new Date().toISOString(), aceite_avisos_origem: 'app' } : { aceita_avisos: false, aceite_avisos_em: null, aceite_avisos_origem: null });
    const antesL = id ? !!byId('clientes', id)?.avL : false, agoraL = !!v.lembrete;
    if (S.auto && agoraL !== antesL) Object.assign(d, { aceita_lembrete: agoraL, aceite_lembrete_em: agoraL ? new Date().toISOString() : null, aceite_lembrete_origem: agoraL ? 'app' : null });
    const ok = id ? await q(db.from('clientes').update(d).eq('id', id)) : await q(db.from('clientes').insert({ ...d, negocio_id: S.biz.id }));
    if (ok) { close(); await recarregar(); }
  },
  async srv(v, id) {
    const d = { nome: v.nome.trim(), duracao_min: Math.max(5, +v.dur || 30), preco: +v.preco || 0, retorno_dias: +v.ret ? Math.min(365, Math.max(1, Math.round(+v.ret))) : null };
    const sid = id || uuid(), todos = S.servicos.map(x => x.id).filter(x => x !== sid);
    // quem faz e quanto cobra: calcula antes de salvar para não deixar ninguém sem serviço
    const mud = [];
    if (v.pxp) for (const p of S.equipe) {
      const faz = !!v['fz_' + p.id];
      let servs = p.servs.length ? p.servs.filter(x => x !== sid) : (faz ? [] : todos);
      if (faz && p.servs.length) servs.push(sid);
      if (servs.length && servs.length === todos.length + 1) servs = [];
      if (!faz && !servs.length) { falha(`${p.nome} ficaria sem nenhum serviço. Deixe este marcado ou marque outro no perfil.`); return; }
      const precos = { ...p.precos }; delete precos[sid];
      const x = lerAj(v['pp_' + p.id], v['pd_' + p.id]); if (faz && Object.keys(x).length) precos[sid] = x;
      if (JSON.stringify(servs) !== JSON.stringify(p.servs) || JSON.stringify(precos) !== JSON.stringify(p.precos)) mud.push([p.id, { servicos: servs, precos }]);
    }
    const ok = id ? await q(db.from('servicos').update(d).eq('id', id)) : await q(db.from('servicos').insert({ ...d, id: sid, negocio_id: S.biz.id }));
    if (!ok) return;
    for (const [pid, m] of mud) if (!await q(db.from('profissionais').update(m).eq('id', pid))) break;
    close(); await recarregar();
  },
  async pro(v, id) {
    const dias = S.biz.dias.filter(d => v['dia' + d]);
    if (!dias.length) { falha('Marque pelo menos um dia de trabalho', '[name^=dia]'); return; }
    if (!v.abre || !v.fecha || tm(v.fecha) <= tm(v.abre)) { falha('O horário de término deve ser depois do início', '[name=fecha]'); return; }
    const igualDias = dias.length === S.biz.dias.length, igualHora = v.abre === S.biz.abre && v.fecha === S.biz.fecha;
    const sel = S.servicos.filter(x => v['srv_' + x.id]).map(x => x.id);
    if (S.servicos.length && !sel.length) { falha('Marque pelo menos um serviço', '[name^=srv_]'); return; }
    const d = { nome: v.nome.trim(), comissao: Math.min(100, Math.max(0, +v.com || 0)), apresentacao: (v.apres || '').trim().slice(0, 160), whatsapp: digits(v.whats) || null,
      servicos: sel.length === S.servicos.length ? [] : sel, precos: lerPrecos(v, sel), dias: igualDias ? null : dias, abre: igualHora ? null : v.abre, fecha: igualHora ? null : v.fecha };
    if (v.semfoto) d.foto_url = null;
    const pid = id || uuid(), antiga = id ? byId('equipe', id)?.foto : '';
    const ok = id ? await q(db.from('profissionais').update(d).eq('id', id)) : await q(db.from('profissionais').insert({ ...d, id: pid, negocio_id: S.biz.id }));
    if (!ok) return;
    if (v.foto?.size) { try { await enviarFoto(pid, v.foto, antiga); } catch (e) { toast('Perfil salvo, mas a foto não subiu: ' + erroMsg(e), { erro: true }); } }
    else if (v.semfoto && caminhoLogo(antiga)) db.storage.from('logos').remove([caminhoLogo(antiga)]);
    close(); toast(id ? 'Perfil salvo' : 'Profissional cadastrado'); await recarregar();
    if (!id && dono()) modal(`<h2>Dar acesso ao app?</h2><p>Com login próprio, ${esc(d.nome.split(' ')[0])} cuida da própria agenda e das comandas dos atendimentos dela, pelo celular. Comissão e financeiro continuam só com você.</p><div class="acts"><button class="btn" data-act="close">Agora não</button><button class="btn p" data-act="acesso" data-id="${pid}">Dar acesso</button></div>`);
  },
  async convite(v, id) {
    const email = v.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { falha('Digite um e-mail completo, como nome@exemplo.com', '[name=email]'); return; }
    if (email === (user.email || '').toLowerCase()) { falha('Esse é o seu e-mail. Convide o e-mail do profissional.', '[name=email]'); return; }
    if (!await q(db.from('convites').insert({ negocio_id: S.biz.id, profissional_id: id, email, papel: 'profissional' }))) return;
    await recarregar(); mAcesso(id); toast('Convite criado. Agora envie o link.');
  },
  async desp(v) {
    if (await q(db.from('despesas').insert({ negocio_id: S.biz.id, descricao: v.desc.trim(), valor: +v.valor || 0, tipo: v.tipo, data: v.data || today() }))) { close(); ui.mes = (v.data || today()).slice(0, 7); await recarregar(); }
  },
  async meta(v) { if (await q(db.from('negocios').update({ meta_mensal: +v.meta || 0 }).eq('id', S.biz.id))) { close(); S.meta = +v.meta || 0; render(); } },
  async biz(v) {
    if (tm(v.fecha) <= tm(v.abre)) { falha('O horário de fechamento deve ser depois da abertura', '[name=fecha]'); return; }
    const dias = DOW.map((_, i) => i).filter(i => v['dia' + i]);
    if (!dias.length) { falha('Escolha pelo menos um dia de atendimento', '[name^=dia]'); return; }
    if (await q(db.from('negocios').update({ nome: v.nome.trim(), tipo: v.tipo, whatsapp: digits(v.whats), abre: v.abre, fecha: v.fecha, dias_atendimento: dias, agendar_por: v.agpor === 'profissional' ? 'profissional' : 'servico' }).eq('id', S.biz.id))) {
      Object.assign(S.biz, { nome: v.nome.trim(), tipo: v.tipo, whats: digits(v.whats), abre: v.abre, fecha: v.fecha, dias, agendarPor: v.agpor === 'profissional' ? 'profissional' : 'servico' }); aplicarMarca(S.biz.nome, S.biz.logo, '#painel'); toast('Dados salvos'); render();
    }
  },
  async fid(v) {
    const meta = Math.round(+v.meta), premio = (v.premio || '').trim(), ativa = !!v.ativa;
    if (!(meta >= 2 && meta <= 50)) { falha('Use de 2 a 50 selos', '[name=meta]'); return; }
    if (ativa && !premio) { falha('Escreva qual é o prêmio', '[name=premio]'); $('#fi-premio')?.focus(); return; }
    const srvs = S.servicos.filter(x => v['srv_' + x.id]).map(x => x.id), desde = v.desde || today();
    if (await q(db.from('negocios').update({ fidelidade_ativa: ativa, fidelidade_meta: meta, fidelidade_premio: premio, fidelidade_servicos: srvs, fidelidade_desde: desde }).eq('id', S.biz.id))) {
      S.biz.fid = { ativa, meta, premio, srvs, desde }; toast(ativa ? 'Cartão fidelidade ligado' : 'Cartão salvo (desligado)'); render();
    }
  },
  async auto(v) {
    const ligado = !!v.ligado;
    if (await q(db.from('negocios').update({ lembrete_auto: ligado }).eq('id', S.biz.id))) { S.auto.ligado = ligado; toast(ligado ? 'Lembrete automático ligado' : 'Lembrete automático desligado'); render(); }
  },
  async modelos(v) {
    const m = {};
    for (const k of Object.keys(MODELOS)) { const t = (v[k] || '').trim(); if (t && t !== MODELOS[k][2]) m[k] = t.slice(0, 1000); }
    if (await q(db.from('negocios').update({ modelos: m }).eq('id', S.biz.id))) { S.biz.modelos = m; toast('Mensagens salvas'); render(); }
  },
  async pub(v, _id, f) {
    const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Marcando…';
    const { data, error } = await db.rpc('agendar_publico', { p_slug: P.slug, p_servico: P.srv, p_dia: P.data, p_horario: P.hora, p_nome: v.nome, p_telefone: v.tel, p_profissional: P.pro === 'any' ? null : P.pro, p_aceite: !!v.aceite, ...(v.lembrete ? { p_lembrete: true } : {}) });
    if (error) { falha(erroMsg(error)); btn.disabled = false; await pubSlots(); return; }
    if (+data.sinal > 0) { SN.id = data.agendamento_id; SN.d = null; history.replaceState(null, '', location.pathname + '?sinal=' + SN.id); render(); await sinalIniciar(); scrollTo(0, 0); return; }
    P.ok = { servico: P.servicos.find(x => x.id === P.srv)?.nome, profissional: data.profissional, valor: data.valor ?? null, data: P.data, hora: P.hora, nome: v.nome.trim() };
    renderPub(); scrollTo(0, 0);
  }
};
/* ================= cursos =================
   Tudo de curso fica em S.cursos, S.cAlunos, S.cPags e S.cDesp. Nada daqui entra em fin(), no Painel ou no Caixa do dia. */
const soma = (l, f = x => x.valor) => r2(l.reduce((t, x) => t + f(x), 0));
const pagoAluno = id => soma(S.cPags.filter(x => x.aluno === id));
const inscAluno = id => S.cPags.find(x => x.aluno === id && x.insc);   // a inscrição é parte do valor combinado
const faltaAluno = a => Math.max(0, r2(a.valor - pagoAluno(a.id)));
function contaCurso(c) {
  const al = S.cAlunos.filter(a => a.curso === c.id), rec = soma(S.cPags.filter(x => x.curso === c.id)), desp = soma(S.cDesp.filter(x => x.curso === c.id));
  return { al, rec, desp, lucro: r2(rec - desp), falta: c.cancelado ? 0 : soma(al, faltaAluno) };
}
const horasDia = d => `${d.hora} às ${hm(tm(d.hora) + d.dur)}`;
const dataCurta = x => `${DOW[parse(x).getDay()]}, ${dBR(x)}${x.slice(0, 4) === today().slice(0, 4) ? '' : '/' + x.slice(0, 4)}`;
const quandoCurso = c => { const p = c.dias.find(d => d.data >= today()) || c.dias[0]; return p ? `${dataCurta(p.data)}, ${horasDia(p)}${c.dias.length > 1 ? ` · ${c.dias.length} dias` : ''}` : 'Sem data'; };
const vagasCurso = (c, n) => c.vagas ? `${n} de ${c.vagas} vagas` : `${n} aluno${n === 1 ? '' : 's'}`;
const abasCurso = f => `<span class="seg2" role="group" aria-label="Cursos"><button class="${f ? '' : 'on'}" aria-pressed="${!f}" data-act="cursoaba" data-id="cursos">Agenda</button><button class="${f ? 'on' : ''}" aria-pressed="${f}" data-act="cursoaba" data-id="cursosfin">Financeiro</button></span>`;

function vCursos() {
  const fim = c => c.dias.at(-1)?.data || '', prox = c => c.dias.find(d => d.data >= today())?.data || '';
  const linha = c => { const k = contaCurso(c); return `<div class="row"><div class="g"><button class="lnk" data-act="curso" data-id="${c.id}">${esc(c.nome)}</button><small>${quandoCurso(c)}</small><small>${[S.equipe.length > 1 && esc(byId('equipe', c.pro)?.nome || ''), esc(c.lugar), vagasCurso(c, k.al.length)].filter(Boolean).join(' · ')}</small>${k.falta ? `<small>Falta receber ${brl(k.falta)}</small>` : ''}</div>${!k.falta && k.al.length && !c.cancelado ? '<span class="chip concluido">Tudo pago</span>' : ''}<div class="acts cu-acts"><button type="button" class="btn s" data-act="curso" data-id="${c.id}" aria-label="Ver curso ${esc(c.nome)}: alunos e pagamentos">Ver curso</button><button type="button" class="btn s" data-act="editacurso" data-id="${c.id}" aria-label="Editar ${esc(c.nome)}: dias, horários e valor">Editar</button></div></div>`; };
  const bloco = (t, l) => l.length ? `<div class="box"><h3>${t}</h3>${l.map(linha).join('')}</div>` : '';
  const at = S.cursos.filter(c => !c.cancelado), pr = at.filter(c => fim(c) >= today()).sort((a, b) => prox(a).localeCompare(prox(b))), ja = at.filter(c => fim(c) < today()).sort((a, b) => fim(b).localeCompare(fim(a)));
  return head('Cursos', `<div class="ctl">${abasCurso(false)}<button class="btn p" data-act="novocurso">Novo curso</button></div>`) +
    (S.cursos.length ? (bloco('Próximos cursos', pr) || '<div class="box"><p style="margin:0">Nenhum curso marcado daqui para frente.</p></div>') + bloco('Já ministrados', ja) + bloco('Cancelados', S.cursos.filter(c => c.cancelado))
      : '<div class="box"><h3>Agende seu primeiro curso</h3><p class="mut" style="margin:0">Escolha os dias e as horas. Nesses horários a sua agenda de atendimento fecha sozinha, no app e no link de agendamento. O dinheiro do curso fica no Financeiro dos cursos, separado dos atendimentos.</p></div>');
}

function vCursosFin() {
  const m = ui.mesCurso || today().slice(0, 7), nome = id => esc(S.cursos.find(c => c.id === id)?.nome || 'Cursos em geral'), ord = (a, b) => b.data.localeCompare(a.data);
  const pg = S.cPags.filter(x => inMes(x.data, m)).sort(ord), dp = S.cDesp.filter(x => inMes(x.data, m)).sort(ord), rec = soma(pg), dt = soma(dp), luc = r2(rec - dt), falta = soma(S.cursos, c => contaCurso(c).falta);
  const cor = v => v < 0 ? ' style="color:var(--red)"' : '';
  return head('Financeiro dos cursos', `<div class="ctl">${abasCurso(true)}<input type="month" id="cu-mes" value="${m}" aria-label="Mês"><button class="btn p" data-act="cudesp">Nova despesa</button></div>`) +
    `<p class="mut" style="margin-top:-8px">Aqui só entra o dinheiro dos cursos. O dos atendimentos fica em <a href="#financeiro">Financeiro</a>.</p>
  <div class="kpis"><div class="kpi"><span>Faturamento</span><b>${brl(rec)}</b><small>recebido no mês</small></div><div class="kpi"><span>Despesas</span><b>${brl(dt)}</b><small>dos cursos, no mês</small></div><div class="kpi"><span>Lucro</span><b${cor(luc)}>${brl(luc)}</b><small>faturamento menos despesas</small></div><div class="kpi"><span>A receber</span><b>${brl(falta)}</b><small>de todos os cursos</small></div></div>
  <div class="box" style="padding-bottom:6px"><h3>Resultado de cada curso</h3><p class="mut" style="margin-top:0">Desde o começo, somando todos os meses.</p><table class="stack"><thead><tr><th>Curso</th><th>Alunos</th><th>Recebido</th><th>Despesas</th><th>Lucro</th></tr></thead><tbody>${[...S.cursos].sort((a, b) => (b.dias[0]?.data || '').localeCompare(a.dias[0]?.data || '')).map(c => { const k = contaCurso(c); return `<tr><td><button class="lnk" data-act="curso" data-id="${c.id}">${esc(c.nome)}</button>${c.cancelado ? ' <span class="chip">Cancelado</span>' : ''}</td><td>${k.al.length}</td><td>${brl(k.rec)}</td><td>${brl(k.desp)}</td><td><b${cor(k.lucro)}>${brl(k.lucro)}</b></td></tr>`; }).join('') || '<tr><td colspan="5" class="mut">Nenhum curso ainda.</td></tr>'}</tbody></table></div>
  <div class="box" style="padding-bottom:6px"><h3>Pagamentos do mês</h3><table class="stack"><thead><tr><th>Aluno</th><th>Curso</th><th>Dia</th><th>Forma</th><th>Valor</th></tr></thead><tbody>${pg.map(x => `<tr><td>${esc(S.cAlunos.find(a => a.id === x.aluno)?.nome)}</td><td>${nome(x.curso)}</td><td>${dBR(x.data)}</td><td>${FORMAS[x.forma]}${x.insc ? ' (inscrição)' : ''}</td><td>${brl(x.valor)}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhum pagamento neste mês.</td></tr>'}</tbody></table></div>
  <div class="box" style="padding-bottom:6px"><h3>Despesas do mês</h3><table class="stack"><thead><tr><th>Descrição</th><th>Curso</th><th>Dia</th><th>Valor</th><th></th></tr></thead><tbody>${dp.map(x => `<tr><td>${esc(x.desc)}</td><td>${nome(x.curso)}</td><td>${dBR(x.data)}</td><td>${brl(x.valor)}</td><td><button class="btn s perigo" data-act="delcudesp" data-id="${x.id}" aria-label="Excluir despesa ${esc(x.desc)}">Excluir</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhuma despesa neste mês.</td></tr>'}</tbody></table></div>`;
}

// ficha do curso: alunos, quem pagou e o resultado
function mCurso(id) {
  const c = S.cursos.find(x => x.id === id); if (!c || !gestor()) return; const k = contaCurso(c), cheio = c.vagas && k.al.length >= c.vagas;
  modal(`<h2>${esc(c.nome)}</h2>${c.cancelado ? '<p><span class="chip falta">Cancelado</span></p>' : ''}
  <dl class="dl"><dt>Quando</dt><dd>${c.dias.map(d => `${dataCurta(d.data)}, ${horasDia(d)}`).join('<br>')}</dd>${c.lugar ? `<dt>Lugar</dt><dd>${esc(c.lugar)}</dd>` : ''}<dt>Quem ministra</dt><dd>${esc(byId('equipe', c.pro)?.nome || 'Profissional removido')}</dd><dt>Valor por aluno</dt><dd>${brl(c.valor)}</dd></dl>
  <button type="button" class="btn s" data-act="editacurso" data-id="${id}" style="margin-top:14px">Editar dias, horários e valor</button>
  <h3 style="margin-top:20px">Alunos <span class="mut" style="font-weight:400">· ${vagasCurso(c, k.al.length)}</span></h3>
  ${k.al.map(a => { const f = faltaAluno(a), p = pagoAluno(a.id); return `<div class="row"><div class="g"><button class="lnk" data-act="aluno" data-id="${a.id}">${esc(a.nome)}</button><small>${f ? `${p ? `Pagou ${brl(p)}, falta` : 'Falta pagar'} ${brl(f)}` : a.valor ? `Pagou ${brl(p)}` : 'Sem cobrança'}</small>${inscAluno(a.id) ? `<small>Inscrição: ${brl(inscAluno(a.id).valor)}</small>` : ''}</div>${f && !c.cancelado ? `<button class="btn s" data-act="cureceber" data-id="${a.id}" aria-label="Receber de ${esc(a.nome)}">Receber</button>` : ''}</div>`; }).join('') || '<p class="mut" style="margin:0">Nenhum aluno ainda.</p>'}
  ${c.cancelado ? '' : cheio ? '<p class="mut nota">Vagas preenchidas. Para colocar mais alguém, aumente as vagas em Editar.</p>' : `<button class="btn p" data-act="novoaluno" data-id="${id}" style="margin-top:12px">Adicionar aluno</button>`}
  <h3 style="margin-top:20px">Dinheiro do curso</h3><dl class="dl"><dt>Recebido</dt><dd>${brl(k.rec)}</dd><dt>Falta receber</dt><dd>${brl(k.falta)}</dd><dt>Despesas</dt><dd>${brl(k.desp)}</dd><dt>Lucro até agora</dt><dd${k.lucro < 0 ? ' style="color:var(--red)"' : ''}>${brl(k.lucro)}</dd></dl>
  <div class="acts">${c.cancelado ? `<button class="btn" data-act="reativacurso" data-id="${id}" style="margin-right:auto">Reativar curso</button>` : `<button class="btn perigo" data-act="cancelacurso" data-id="${id}" style="margin-right:auto">Cancelar curso</button>`}<button class="btn" data-act="cudesp" data-id="${id}">Nova despesa</button><button class="btn" data-act="close">Fechar</button></div>`);
}
const linhaDia = d => `<div class="cu-dia"><label><span class="cu-n">Dia</span><input type="date" name="data" required value="${d.data}"></label><label>Começa<input type="time" name="ini" required value="${d.hora}"></label><label>Termina<input type="time" name="fim" required value="${hm(tm(d.hora) + d.dur)}"></label><button type="button" class="btn s" data-act="cumenos">Tirar</button></div>`;
// numera os dias; com um dia só, não dá para tirar
const contaDias = () => { const l = [...document.querySelectorAll('.cu-dia')]; l.forEach((x, i) => { const b = x.querySelector('[data-act=cumenos]'); b.hidden = l.length < 2; b.setAttribute('aria-label', `Tirar o ${i + 1}º dia`); x.querySelector('.cu-n').textContent = l.length < 2 ? 'Dia' : `${i + 1}º dia`; }); };
// curso novo: o 2º dia acompanha o 1º (dia seguinte, mesmo horário) até a pessoa mexer nele
function seguePrimeiro(t) {
  const [a, b] = document.querySelectorAll('.cu-dia'), n = t.name; if (b?.contains(t)) { delete t.dataset.segue; return; }
  const alvo = a?.contains(t) && b?.querySelector(`[name=${n}][data-segue]`); if (alvo && t.value) alvo.value = n === 'data' ? addD(t.value, 1) : t.value;
}
function mEditaCurso(id) {
  const c = id ? S.cursos.find(x => x.id === id) : { nome: '', pro: S.meuPro || S.equipe[0]?.id, valor: '', vagas: '', lugar: '', dias: [1, 2].map(n => ({ data: addD(today(), n), hora: S.biz.abre, dur: Math.min(240, tm(S.biz.fecha) - tm(S.biz.abre)) })) };
  const semMov = id && !S.cPags.some(x => x.curso === id) && !S.cDesp.some(x => x.curso === id);
  modal(`<h2>${id ? 'Editar' : 'Novo'} curso</h2><form data-form="curso" data-id="${id || ''}"><label for="cu-nome">Nome do curso</label><input id="cu-nome" name="nome" required minlength="2" maxlength="80" value="${esc(c.nome)}">
  <h3 style="margin-top:16px">Dias do curso</h3><p class="mut" style="margin-top:0">A agenda de quem ministra fica fechada nesses horários.${id ? '' : ' Se o curso for de um dia só, toque em Tirar.'}</p><div id="cu-dias">${c.dias.map(linhaDia).join('')}</div><button type="button" class="btn s" data-act="cumais">Adicionar outro dia</button>
  <label for="cu-pro" style="margin-top:16px">Quem ministra</label><select id="cu-pro" name="pro">${S.equipe.map(p => `<option value="${p.id}" ${p.id === c.pro ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
  <div class="grid2"><div><label for="cu-valor">Valor por aluno (R$)</label><input id="cu-valor" name="valor" type="number" min="0" step="0.01" inputmode="decimal" required value="${c.valor}"></div><div><label for="cu-vagas">Vagas (opcional)</label><input id="cu-vagas" name="vagas" type="number" min="1" max="999" step="1" inputmode="numeric" value="${c.vagas || ''}"></div></div>
  ${id ? '<p class="mut nota">Mudar o valor vale para os próximos alunos. Quem já está no curso continua com o valor combinado.</p>' : ''}
  <label for="cu-lugar">Lugar (opcional)</label><input id="cu-lugar" name="lugar" maxlength="120" value="${esc(c.lugar)}">${foot(semMov ? 'excluicurso' : '', 'Excluir curso')}</form>`); contaDias(); if (!id) document.querySelectorAll('.cu-dia:nth-child(2) input').forEach(x => x.dataset.segue = '1');
}
const camposPag = (v, rot = 'Valor recebido (R$)') => `<div class="grid2"><div><label for="cp-valor">${rot}</label><input id="cp-valor" name="pago" type="number" min="0" step="0.01" inputmode="decimal" value="${v}"></div><div><label for="cp-forma">Forma de pagamento</label><select id="cp-forma" name="forma">${Object.entries(FORMAS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div></div><label for="cp-data">Dia do pagamento</label><input id="cp-data" name="data" type="date" required max="${today()}" value="${today()}">`;
function mAluno(curso, id) {
  const c = S.cursos.find(x => x.id === curso), a = id ? S.cAlunos.find(x => x.id === id) : { nome: '', tel: '', valor: c.valor }, pg = id ? S.cPags.filter(x => x.aluno === id).sort((x, y) => x.data.localeCompare(y.data)) : [];
  modal(`<h2>${id ? 'Aluno' : 'Novo aluno'}</h2><p class="mut" style="margin-top:-6px">${esc(c.nome)}</p><form data-form="aluno" data-id="${id || ''}"><input type="hidden" name="curso" value="${curso}"><label for="al-nome">Nome</label><input id="al-nome" name="nome" required minlength="2" maxlength="120" value="${esc(a.nome)}">
  <div class="grid2"><div><label for="al-tel">WhatsApp (opcional)</label><input id="al-tel" name="tel" type="tel" inputmode="tel" value="${esc(a.tel)}"></div><div><label for="al-valor">Valor combinado (R$)</label><input id="al-valor" name="valor" type="number" min="0" step="0.01" inputmode="decimal" required value="${a.valor}"></div></div>
  ${id ? `<h3 style="margin-top:16px">Pagamentos</h3>${pg.map(x => `<div class="row"><div class="g"><b>${brl(x.valor)}</b><small>${x.insc ? 'Inscrição · ' : ''}${dBR(x.data)} · ${FORMAS[x.forma]}</small></div><button type="button" class="btn s perigo" data-act="delcupag" data-id="${x.id}" aria-label="Excluir pagamento de ${brl(x.valor)}">Excluir</button></div>`).join('') || '<p class="mut" style="margin:0">Nada recebido ainda.</p>'}` : `<h3 style="margin-top:16px">Inscrição</h3><p class="mut" style="margin-top:0">O valor da inscrição já é descontado do total do curso. Se ainda não pagou, deixe vazio.</p>${camposPag('', 'Valor pago na inscrição (R$)')}<p id="al-falta" aria-live="polite" style="font-weight:700;margin:14px 0 0"></p>`}
  <div class="acts">${id && !pg.length ? '<button type="button" class="btn perigo" data-act="delaluno" style="margin-right:auto">Tirar do curso</button>' : ''}<button type="button" class="btn" data-act="curso" data-id="${curso}">Voltar</button><button class="btn p">Salvar</button></div></form>`); poeFalta();
}
// quanto ainda falta depois da inscrição, enquanto a pessoa digita
function poeFalta() { const p = $('#al-falta'), f = p?.closest('form'); if (!f) return; const v = r2(f.valor.value), i = r2(f.pago.value); p.textContent = i > v ? 'A inscrição está maior que o valor combinado' : i && i === v ? 'Curso todo pago' : `Falta pagar ${brl(v - i)}`; }
document.addEventListener('input', e => { if (e.target.form?.dataset.form === 'aluno') poeFalta(); });
function mReceberCurso(id) {
  const a = S.cAlunos.find(x => x.id === id); modal(`<h2>Receber de ${esc(a.nome)}</h2><p class="mut" style="margin-top:-6px">Falta ${brl(faltaAluno(a))}. Pode receber só uma parte.</p><form data-form="cureceber" data-id="${id}">${camposPag(faltaAluno(a))}${inscAluno(id) ? '' : '<label class="chk" style="margin-top:14px"><input type="checkbox" name="insc" value="1"> <span>É o pagamento da inscrição</span></label>'}<div class="acts"><button type="button" class="btn" data-act="curso" data-id="${a.curso}">Voltar</button><button class="btn p">Receber</button></div></form>`);
}
function mDespCurso(id) {
  modal(`<h2>Nova despesa de curso</h2><form data-form="cudesp" data-id="${id || ''}"><label for="cd-desc">Descrição</label><input id="cd-desc" name="desc" required maxlength="120"><label for="cd-curso">Curso</label><select id="cd-curso" name="curso"><option value="">Cursos em geral</option>${S.cursos.map(c => `<option value="${c.id}" ${c.id === id ? 'selected' : ''}>${esc(c.nome)}${c.dias[0] ? ` (${dBR(c.dias[0].data)})` : ''}</option>`).join('')}</select><div class="grid2"><div><label for="cd-valor">Valor (R$)</label><input id="cd-valor" name="valor" type="number" min="0.01" step="0.01" inputmode="decimal" required></div><div><label for="cd-data">Dia</label><input id="cd-data" name="data" type="date" required value="${today()}"></div></div>${foot()}</form>`);
}
Object.assign(A, {
  cursoaba: go, novocurso: () => mEditaCurso(), editacurso: id => mEditaCurso(id), curso: id => mCurso(id), novoaluno: id => mAluno(id), aluno: id => mAluno(S.cAlunos.find(a => a.id === id).curso, id), cureceber: id => mReceberCurso(id), cudesp: id => mDespCurso(id),
  cumais() { const u = [...document.querySelectorAll('.cu-dia')].at(-1), v = n => u.querySelector(`[name=${n}]`).value, i = v('ini') || S.biz.abre, f = v('fim'); $('#cu-dias').insertAdjacentHTML('beforeend', linhaDia({ data: addD(v('data') || today(), 1), hora: i, dur: Math.max(30, tm(f || S.biz.fecha) - tm(i)) })); contaDias(); [...document.querySelectorAll('.cu-dia [name=data]')].at(-1).focus(); },
  cumenos(id, b) { b.closest('.cu-dia').remove(); contaDias(); $('.cu-dia [name=data]').focus(); },
  cancelacurso(id) { const c = S.cursos.find(x => x.id === id), k = contaCurso(c); confirmar('Cancelar curso?', `A agenda abre de novo nos horários de ${esc(c.nome)}.${k.rec ? ` Os ${brl(k.rec)} já recebidos continuam no financeiro. Se devolver o dinheiro, exclua o pagamento na ficha do aluno.` : ''}`, 'cancelacursook', id, 'Cancelar curso', true); },
  async cancelacursook(id) { if (await q(db.rpc('situacao_curso', { p_id: id, p_status: 'cancelado' }))) { close(); toast('Curso cancelado. A agenda está aberta de novo.'); await recarregar(); } },
  async reativacurso(id) { if (await q(db.rpc('situacao_curso', { p_id: id, p_status: 'ativo' }))) { toast('Curso reativado'); await recarregar(); mCurso(id); } },
  excluicurso() { const id = $('#mbox form').dataset.id, c = S.cursos.find(x => x.id === id), n = contaCurso(c).al.length; confirmar('Excluir curso?', `${esc(c.nome)}${n ? ` e ${n === 1 ? 'o aluno cadastrado' : `os ${n} alunos cadastrados`} nele somem` : ' some'} do app. Não dá para desfazer.`, 'excluicursook', id, 'Excluir curso', true); },
  async excluicursook(id) { if (await q(db.rpc('excluir_curso', { p_id: id }))) { close(); toast('Curso excluído'); await recarregar(); } },
  delaluno() { const a = S.cAlunos.find(x => x.id === $('#mbox form').dataset.id); confirmar('Tirar do curso?', `${esc(a.nome)} sai da lista de alunos. Não dá para desfazer.`, 'delalunook', a.id, 'Tirar do curso', true); },
  async delalunook(id) { const c = S.cAlunos.find(a => a.id === id).curso; if (await q(db.from('curso_alunos').delete().eq('id', id))) { toast('Aluno tirado do curso'); await recarregar(); mCurso(c); } },
  delcupag(id) { const x = S.cPags.find(p => p.id === id); confirmar('Excluir pagamento?', `${brl(x.valor)} saem do financeiro dos cursos. Não dá para desfazer.`, 'delcupagok', id, 'Excluir pagamento', true); },
  async delcupagok(id) { const x = S.cPags.find(p => p.id === id); if (await q(db.from('curso_pagamentos').delete().eq('id', id))) { toast('Pagamento excluído'); await recarregar(); mAluno(x.curso, x.aluno); } },
  delcudesp(id) { const x = S.cDesp.find(d => d.id === id); confirmar('Excluir despesa?', `${esc(x.desc)} (${brl(x.valor)}) sai do financeiro dos cursos. Não dá para desfazer.`, 'delcudespok', id, 'Excluir despesa', true); },
  async delcudespok(id) { if (await q(db.from('curso_despesas').delete().eq('id', id))) { close(); toast('Despesa excluída'); await recarregar(); } }
});
Object.assign(F, {
  async curso(v, id, f) {
    const l = [...f.querySelectorAll('.cu-dia')].map(x => Object.fromEntries(['data', 'ini', 'fim'].map(n => [n, x.querySelector(`[name=${n}]`).value])));
    const ruim = l.findIndex(d => tm(d.fim) <= tm(d.ini)); if (ruim >= 0) { falha('A hora do fim precisa ser depois do começo', `.cu-dia:nth-child(${ruim + 1}) [name=fim]`); return; }
    const r = await q(db.rpc('salvar_curso', { p_negocio: S.biz.id, p_id: id, p_nome: v.nome.trim(), p_profissional: v.pro, p_valor: r2(v.valor), p_vagas: +v.vagas || null, p_lugar: v.lugar, p_dias: l })); if (!r) return;
    toast(id ? 'Curso salvo' : 'Curso agendado. A agenda está fechada nesses horários.'); await recarregar(); mCurso(id || r);
  },
  async aluno(v, id) {
    const tel = digits(v.tel), valor = r2(v.valor), pago = r2(v.pago);
    if (tel && (tel.length < 10 || tel.length > 15)) { falha('Informe o WhatsApp com DDD', '[name=tel]'); return; }
    if (id && valor < pagoAluno(id)) { falha(`Este aluno já pagou ${brl(pagoAluno(id))}. O valor combinado não pode ser menor.`, '[name=valor]'); return; }
    if (pago > valor) { falha('A inscrição não pode passar do valor combinado', '[name=pago]'); return; }
    const campos = { nome: v.nome.trim(), telefone: tel || null, valor };
    if (id) { if (!await q(db.from('curso_alunos').update(campos).eq('id', id))) return; }
    else {
      const novo = uuid(); if (!await q(db.from('curso_alunos').insert({ id: novo, negocio_id: S.biz.id, curso_id: v.curso, ...campos }))) return;
      if (pago > 0 && !await q(db.from('curso_pagamentos').insert({ negocio_id: S.biz.id, curso_id: v.curso, aluno_id: novo, valor: pago, forma: v.forma, data: v.data, inscricao: true }))) { falha.form = null; toast('O aluno entrou no curso, mas a inscrição não foi gravada. Toque em Receber para tentar de novo.', { erro: true }); await recarregar(); mCurso(v.curso); return; }
    }
    toast(id ? 'Aluno salvo' : 'Aluno adicionado'); await recarregar(); mCurso(v.curso);
  },
  async eqpagar(v, id, f) {
    const p = byId('equipe', id), x = acerto(p, v.ate), pago = r2(v.pago); if (!(pago > 0)) { falha('Informe o valor pago', '[name=pago]'); return; }
    const itens = x.novos.map(n => ({ id: n.a.id, pct: +p.com || 0, ganho: n.v })), d = r2(x.total - pago);
    if (await q(db.rpc('pagar_equipe', { p_id: f.dataset.pg, p_profissional: id, p_valor: pago, p_forma: v.forma, p_data: v.data, p_itens: itens }))) { close(); toast(`Pagamento de ${brl(pago)} anotado. ${d > 0 ? `Ficaram faltando ${brl(d)}.` : d < 0 ? `${brl(-d)} ficam para descontar no próximo.` : `A conta de ${p.nome} recomeçou.`}`); await recarregar(); }
  },
  async cureceber(v, id) {
    const a = S.cAlunos.find(x => x.id === id), pago = r2(v.pago); if (!(pago > 0)) { falha('Informe o valor recebido', '[name=pago]'); return; }
    if (pago > faltaAluno(a)) { falha(`Falta só ${brl(faltaAluno(a))}`, '[name=pago]'); return; }
    if (await q(db.from('curso_pagamentos').insert({ negocio_id: S.biz.id, curso_id: a.curso, aluno_id: id, valor: pago, forma: v.forma, data: v.data, inscricao: !!v.insc }))) { toast('Pagamento registrado'); await recarregar(); mCurso(a.curso); }
  },
  async cudesp(v, id) { if (await q(db.from('curso_despesas').insert({ negocio_id: S.biz.id, curso_id: v.curso || null, descricao: v.desc.trim(), valor: r2(v.valor), data: v.data }))) { toast('Despesa registrada'); ui.mesCurso = v.data.slice(0, 7); await recarregar(); id ? mCurso(id) : close(); } }
});

document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
  const btn = f.querySelector('button:not([type=button])');
  if (f.dataset.busy) return; f.dataset.busy = '1'; if (btn) btn.disabled = true;
  const v = Object.fromEntries(new FormData(f)); if (e.submitter?.name) v[e.submitter.name] = e.submitter.value;
  limpaFalha(f); falha.form = f;
  try { await F[f.dataset.form](v, f.dataset.id || null, f); }
  catch (err) { falha(erroMsg(err)); console.error(err); }
  finally { falha.form = null; if (document.contains(f)) { delete f.dataset.busy; if (btn) btn.disabled = false; } }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'dia' && t.value) { ui.dia = t.value; render(); }
  else if (t.closest('.cu-dia')) seguePrimeiro(t);
  else if (t.id === 'cu-mes' && t.value) { ui.mesCurso = t.value; render(); }
  else if (t.id === 'mes' && t.value) { ui.mes = t.value; render(); }
  else if (t.id === 'eqdia' && t.value) { ui.eqDia = t.value; render(); }
  else if (t.id === 'caixadia' && t.value) { ui.caixa = t.value; render(); }
  else if (t.id === 'cmd-sel') { $('#cmd-outro').hidden = t.value !== 'outro'; }
  else if (t.id === 'b-cli') { $('#b-novo').hidden = !!t.value; }
  else if (t.id === 'cmd-srv' && ui.cmd) { const c = ui.cmd, a = byId('ags', c.id); cmdLer(); c.srv = t.value; c.valor = c.srv ? precoDe(a.pro, c.srv) : base(a); mComanda(c.id, true); $('#cmd-srv')?.focus(); }
  else if (['b-srv', 'b-pro', 'b-hora'].includes(t.id)) poeFim();
  else if (t.id === 'b-fim') t.form.dataset.fimfixo = '1';
  else if (t.id.startsWith('lv-')) mudaLivres(t);
  else if (t.id === 'eqmes' && t.value) { ui.eqMes = t.value; render(); }
  else if (t.id === 'lembdia' && t.value) { ui.lembDia = t.value; render(); }
  else if (t.id === 'o-logo') {
    const f = t.files[0], pv = $('#o-prev'); if (!pv) return;
    if (!f) { pv.innerHTML = ''; return; }
    prepararLogo(f).then(b => { const u = URL.createObjectURL(b); pv.innerHTML = `<img src="${u}" alt="Prévia do ícone">`; }).catch(e => { toast(e.message, { erro: true }); t.value = ''; pv.innerHTML = ''; });
  }
  else if (t.id === 'e-foto') {
    const f = t.files[0], pv = $('#e-prev'); if (!pv || !f) return;
    prepararFoto(f).then(b => { pv.innerHTML = `<img src="${URL.createObjectURL(b)}" alt="Prévia da foto">`; }).catch(e => { toast(e.message, { erro: true }); t.value = ''; });
  }
  else if (t.id === 'b-logo' && t.files[0]) {
    const lb = t.closest('label'); lb.classList.add('ocupado'); lb.firstChild.textContent = 'Enviando…';
    enviarLogo(S.biz.id, t.files[0], S.biz.logo).then(u => { S.biz.logo = u; aplicarMarca(S.biz.nome, u, '#painel'); toast('Logo salva'); render(); if (matchMedia('(pointer:coarse)').matches) mIcone(); })
      .catch(e => { falha(erroMsg(e)); render(); });
  }
  else if (t.id === 'm-srv' || t.id === 'm-data') fillMeuAg();
  else if (t.closest('form[data-form=fechar]')) { const f = t.form; if (t.id === 'f-de') { if (f.ate.value === f.dataset.de || f.ate.value < f.de.value) f.ate.value = f.de.value; f.dataset.de = f.de.value; } infoFecha(); }
  else if (['a-hora', 'm-hora'].includes(t.id)) { poeOutro(); if (t.value === 'outro') $('#a-livre').focus(); }
  else if (t.id === 'a-cli') { $('#a-novo').hidden = !!t.value; }
  else if (['a-srv', 'a-pro', 'a-data'].includes(t.id)) { const f = $('#mbox form'); if (t.id === 'a-pro' && ui.procs?.length) { ui.procs.forEach(x => { if (byId('servicos', x.srv)) x.valor = precoDe(f.pro.value, x.srv); }); boxProcs(); } if (t.id !== 'a-data') poeValor(); procMudou(); }
  else if (t.dataset.proc) { const x = ui.procs[+t.dataset.proc], f = t.form; x.srv = t.value; x.qtd = 1; x.valor = precoDe(f.pro.value, x.srv); const v = $(`#pxv${t.dataset.proc}`); if (v) v.value = r2(x.valor).toFixed(2); procMudou(); }
});
// comanda: atualiza o total e o troco enquanto digita
document.addEventListener('input', e => {
  if (!e.target.closest('form[data-form=comanda]') || !ui.cmd) return;
  if (/^p[fv]\d/.test(e.target.name || '')) ui.cmd.editouPag = true;
  cmdLer(); let T = cmdTotais();
  // enquanto ninguém digitou o valor recebido, ele acompanha o total (sinal, desconto, quantidades)
  const pv = $('#pv0');
  if (pv && !ui.cmd.editouPag && ui.cmd.pags.length === 1) { pv.value = T.falta ? String(T.falta) : ''; ui.cmd.pags[0].valor = pv.value; T = cmdTotais(); }
  $('#cmd-tot').innerHTML = T.html; const rb = $('#cmd-receber'); if (rb) rb.textContent = T.rec ? `Receber ${brl(Math.min(T.rec, T.falta))}` : T.falta ? 'Receber' : 'Fechar comanda';
});
document.addEventListener('input', e => { if (e.target.dataset.procv) { ui.procs[+e.target.dataset.procv].valor = Math.max(0, r2(e.target.value)); poeSinal(); } else if (e.target.id === 'a-livre') poeOutro(); else if (e.target.id === 'a-valor') poeSinal(); else if (e.target.id === 'a-sinal') poeSinal(); else if (e.target.id === 'a-sinpago') poeSinal(); });
document.addEventListener('input', e => { if (e.target.id === 'busca') { ui.busca = e.target.value; const pos = e.target.selectionStart; render(); const b = $('#busca'); b.focus(); try { b.setSelectionRange(pos, pos); } catch (x) { } } });
document.addEventListener('focusin', e => { if (e.target.id?.startsWith('mod-')) ui.ta = e.target; });
addEventListener('hashchange', () => { close(); render(); });

/* ================= início ================= */
async function aoMudarSessao(session) {
  user = session?.user || null;
  if (user) { ui.confirmar = ''; ui.linkErro = ''; ui.sessaoFim = false; } else if (ui.sessaoFim) { close(); history.replaceState(null, '', location.pathname + location.search + '#entrar'); }
  carregando = true; render();
  try { if (user) await carregarNegocio(); else { S = null; semNegocio = false; } }
  catch (e) { falha(erroMsg(e)); console.error(e); }
  carregando = false;
  const r = location.hash.slice(1);
  if (user && voltouPagto && S && !aoMudarSessao.pg) { aoMudarSessao.pg = true; history.replaceState(null, '', location.pathname + '#ajustes'); ui.assAntes = lsGet(LS_ASS) || ''; if (S.ass) { esperaPagto(); setTimeout(() => $('#aj-plano')?.scrollIntoView({ block: 'start' }), 100); return; } }
  if (user && conviteParam) history.replaceState(null, '', location.pathname + location.hash);
  if (user && ['entrar', 'cadastro', ''].includes(r)) go('painel'); else render();
  setTimeout(veVersao, 3000);
}
async function iniciar() {
  const slug = new URLSearchParams(location.search).get('agendar');
  if (!configured) { carregando = false; render(); return; }
  if (K.token) { render(); await cartaoIniciar(); return; }
  if (SN.id) { render(); await sinalIniciar(); return; }
  if (slug) { P.slug = slug; render(); await pubIniciar(slug); return; }
  carregarPlanos().then(() => { if (!$('#land').hidden) renderLand(); });
  if (linkErro) { ui.linkErro = linkErro; db.auth.getSession().finally(() => { if (/error/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#entrar'); render(); }); }
  render();
  let ultimo = null;
  db.auth.onAuthStateChange((ev, session) => {
    const uid = session?.user?.id || null; sessao = session;
    // link de "Esqueci a senha": a pessoa entra e precisa criar a senha nova antes de usar o app
    // (a pendência fica guardada: fechar a tela e voltar não deixa entrar sem criar a senha)
    if (ev === 'PASSWORD_RECOVERY') lsSet(LS_SENHA, uid);
    if (!uid) { lsDel(LS_SENHA); ui.recuperar = false; }
    else if (ev === 'PASSWORD_RECOVERY' || lsGet(LS_SENHA) === uid) ui.recuperar = true;
    if (ev === 'PASSWORD_RECOVERY' && uid === ultimo) { render(); return; }
    if (ev === 'TOKEN_REFRESHED' || (ev !== 'SIGNED_OUT' && uid === ultimo && ev !== 'INITIAL_SESSION')) return;
    ultimo = uid;
    setTimeout(() => aoMudarSessao(session), 0);   // evita travar o cliente do Supabase
  });
}
iniciar();

/* ================= versão nova =================
   O app instalado fica aberto por dias. Ele confere o sw.js ao voltar para a tela e oferece atualizar;
   nunca recarrega sozinho, para não apagar o que a pessoa está digitando. */
const LS_VER = 'agendai_tentou_versao';
let verEm = 0;
async function veVersao(ja) {
  if (document.hidden || !S || $('#app').hidden || (!ja && Date.now() - verEm < 5 * 60000)) return; verEm = Date.now();
  try {
    const r = await fetch('./sw.js', { cache: 'no-store' }), v = r.ok && (await r.text()).match(/CACHE = '(agendai-v\d+)'/)?.[1];
    if (!v || nVer(v) <= nVer(VERSAO) || ui.novaDepois === v) return;
    const [tentou, em] = (lsGet(LS_VER) || '').split('|'); if (tentou === v && Date.now() - em < 10 * 60000) return;   // acabou de atualizar: espera antes de avisar outra vez
    ui.nova = v; $('#nova').innerHTML = '<span>Tem uma versão nova do app.</span><button type="button" class="btn s p" data-act="attapp">Atualizar</button><button type="button" class="nova-x" data-act="novadepois" aria-label="Agora não">✕</button>'; $('#nova').hidden = false;
  } catch (e) { }   // sem internet: confere na próxima
}
// busca os arquivos novos sem usar os guardados e só então recarrega
async function atualizarApp() {
  if (atualizarApp.vai) return; atualizarApp.vai = true; toast('Atualizando o app…');
  try {
    const signal = AbortSignal.timeout?.(20000), l = await Promise.all([location.pathname + location.search, './index.html', './app.js', './tema.css', './config.js', './vendor/supabase.js', './sw.js'].map(u => fetch(u, { cache: 'reload', signal })));
    if (l.some(r => !r.ok)) throw new Error('arquivo');
    const v = (await l.at(-1).text()).match(/CACHE = '(agendai-v\d+)'/)?.[1]; if (v) lsSet(LS_VER, `${v}|${Date.now()}`);
    navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
    location.reload();
  } catch (e) { atualizarApp.vai = false; toast('Não deu para atualizar agora. Confira a internet e tente de novo.', { erro: true }); }
}
// ao voltar para o app, confere se o acesso mudou (pagou em outro aparelho, prazo acabou)
let assEm = 0;
async function veAssinatura() {
  if (document.hidden || !S?.ass || ui.assinou === 'sim' || Date.now() - assEm < 60000) return; assEm = Date.now();
  const neg = S.biz.id, antes = JSON.stringify(S.ass); await lerAssinatura(); if (!S || S.biz.id !== neg || JSON.stringify(S.ass) === antes) return;
  const abriu = !JSON.parse(antes).liberado && S.ass?.liberado; if (abriu) await recarregar(); else if ($('#modal').hidden || !S.ass?.liberado) render();
}
document.addEventListener('visibilitychange', () => { veVersao(); veAssinatura(); }); addEventListener('pageshow', () => veVersao()); setInterval(veVersao, 15 * 60000);
setInterval(() => { if (S?.ass && !S.ass.liberado) veAssinatura(); }, 61000);   // tela pausada aberta: volta sozinha quando o pagamento entra
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
