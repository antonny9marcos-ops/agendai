// node --test testes/assinatura.test.mjs  (Asaas e banco de mentira; nada sai deste computador)
import test from 'node:test';
import assert from 'node:assert/strict';
import { criaServidor, documentoValido, telefoneValido } from '../supabase/functions/assinatura/servidor.js';

const NEG = '11111111-1111-4111-8111-111111111111', TOKEN = 'x'.repeat(40), CPF = '52998224725';
const j = (o, status = 200) => new Response(JSON.stringify(o), { status });
function mundo(o = {}) {
  const m = { asaas: [], grava: [], rpcs: [], ass: o.ass ?? null, preso: false };
  const ctx = () => ({ ligada: true, cortesia: false, liberado: true, hoje: '2027-01-10', teste_ate: '2027-01-05', email: 'd@x', equipe: 2, plano: 'profissional',
    planos: { profissional: { nome: 'Básico', preco: 19.99, pros: 3 }, equipe: { nome: 'Equipe', preco: 39.99, pros: 10 } }, ...o.ctx, assinatura: m.ass });
  const env = k => ({ SUPABASE_URL: 'https://sb', SUPABASE_SERVICE_ROLE_KEY: 'srv', SUPABASE_ANON_KEY: 'anon', ASAAS_API_KEY: 'chave-secreta', ASAAS_WEBHOOK_TOKEN: TOKEN, ASAAS_AMBIENTE: o.ambiente })[k];
  const buscar = async (url, op) => {
    const corpo = op?.body ? JSON.parse(op.body) : null;
    if (url.endsWith('/auth/v1/user')) return op.headers.Authorization === 'Bearer bom' ? j({ id: 'u1' }) : j({}, 401);
    if (url.includes('/rpc/')) {
      const f = url.split('/rpc/')[1]; m.rpcs.push([f, corpo]);
      if (f === 'assinatura_contexto') return j(o.semDono ? null : ctx());
      if (f === 'assinatura_reserva') { if (m.preso) return j(false); m.preso = true; return j(true); }
      if (f === 'assinatura_grava') { if (corpo.p.solta) m.preso = false; else { m.grava.push(corpo.p); m.ass = { ...m.ass, ...corpo.p }; } return new Response(null, { status: 204 }); }
      if (f === 'assinatura_evento') return o.bancoFora ? j({}, 500) : j('ok');
    }
    const c = url.replace(/^https:\/\/[^/]+\/v3/, ''); m.asaas.push([op.method, c, corpo, url, op.headers]);
    const r = o.asaas?.(op.method, c, corpo); if (r) return r;
    if (c === '/customers') return j({ id: 'cus_1' });
    if (c.startsWith('/customers/')) return j({ id: c.split('/')[2] });
    if (c === '/checkouts') return j({ id: 'chk_1', link: 'https://asaas/chk_1' });
    if (c === '/subscriptions') return j({ id: 'sub_1' });
    if (c.endsWith('/pixQrCode')) return o.semPix ? j({ errors: [{ code: 'x', description: 'sem chave' }] }, o.semPix) : j({ payload: '000201' });
    if (c.includes('/payments')) return j({ data: [{ status: 'PENDING', dueDate: '2027-02-10', invoiceUrl: 'https://asaas/i/2' }, { id: 'pay_1', status: 'PENDING', dueDate: '2027-01-10', invoiceUrl: 'https://asaas/i/1' }, { status: 'RECEIVED', dueDate: '2026-12-10', invoiceUrl: 'https://asaas/i/0' }] });
    return j({ deleted: true });
  };
  const srv = criaServidor({ env, buscar, espera: async () => {} });
  m.pede = async (b, h = { authorization: 'Bearer bom' }) => { const r = await srv(new Request('https://f', { method: 'POST', headers: h, body: JSON.stringify(b) })); return { status: r.status, ...(await r.json()) }; };
  m.assina = (x = {}) => m.pede({ acao: 'assinar', negocio: NEG, plano: 'profissional', forma: 'pix', nome: 'Ana Souza', documento: '529.982.247-25', volta: 'https://agendai.wiki.br/#ajustes', ...x });
  m.fez = (met, c) => m.asaas.filter(a => a[0] === met && a[1].startsWith(c));
  return m;
}

test('CPF e CNPJ', () => {
  assert.equal(documentoValido('529.982.247-25'), CPF); assert.equal(documentoValido('11.222.333/0001-81'), '11222333000181');
  for (const x of ['529.982.247-26', '11111111111', '11.222.333/0001-82', '', '123', null]) assert.equal(documentoValido(x), '');
});
test('telefone', () => {
  for (const [a, b] of [['(94) 99999-0000', '94999990000'], ['55 94 99999-0000', '94999990000'], ['(55) 99999-0000', '55999990000'], ['94 3333-0000', '9433330000'], ['99999-0000', ''], ['', ''], [null, ''], ['00999990000', '']]) assert.equal(telefoneValido(a), b, String(a));
});
test('cartão: leva o telefone do negócio; se o Asaas recusar os dados pela metade, abre a página em branco', async () => {
  let m = mundo({ ctx: { whatsapp: '94988880000' } }); await m.assina({ forma: 'cartao' }); assert.equal(m.fez('POST', '/checkouts')[0][2].customerData.phone, '94988880000');
  m = mundo({ asaas: (a, c, b) => c === '/checkouts' && b.customerData ? j({ errors: [{ code: 'invalid_object', description: 'O campo address deve existir' }] }, 400) : null });
  const r = await m.assina({ forma: 'cartao' }); assert.equal(r.url, 'https://asaas/chk_1'); assert.equal(m.fez('POST', '/checkouts').length, 2); assert.equal(m.fez('POST', '/checkouts')[1][2].customerData, undefined); assert.equal(m.ass.checkout_ref, 'chk_1');
  m = mundo({ asaas: (a, c) => c === '/checkouts' ? j({}, 500) : null }); assert.match((await m.assina({ forma: 'cartao' })).erro, /Tente de novo/); assert.equal(m.fez('POST', '/checkouts').length, 1); assert.equal(m.preso, false);
});
test('cartão pago: desliga os avisos cobrados do cliente novo', async () => {
  const h = { 'asaas-access-token': TOKEN }, sub = x => ({ id: 'e1', event: 'SUBSCRIPTION_CREATED', subscription: { id: 'sub_9', customer: 'cus_9', ...x } });
  let m = mundo(); await m.pede(sub({ billingType: 'CREDIT_CARD' }), h); assert.deepEqual(m.fez('PUT', '/customers/cus_9')[0][2], { notificationDisabled: true });
  m = mundo(); await m.pede(sub({ billingType: 'PIX' }), h); assert.equal(m.asaas.length, 0);
});
test('Pix: cria cliente, assinatura e devolve a primeira cobrança', async () => {
  const m = mundo(), r = await m.assina(); assert.equal(r.url, 'https://asaas/i/1');
  assert.deepEqual(m.fez('POST', '/customers')[0][2], { name: 'Ana Souza', cpfCnpj: CPF, email: 'd@x', externalReference: NEG, notificationDisabled: true });
  const s = m.fez('POST', '/subscriptions')[0][2]; assert.equal(s.value, 19.99); assert.equal(s.nextDueDate, '2027-01-10'); assert.equal(s.billingType, 'PIX'); assert.equal(s.callback.successUrl, 'https://agendai.wiki.br/?assinou=1#ajustes');
  assert.equal(m.ass.assinatura_ref, 'sub_1'); assert.equal(m.ass.cliente_ref, 'cus_1'); assert.equal(m.ass.cancelada, false); assert.equal(m.preso, false);
  assert.ok(!JSON.stringify(m.rpcs).includes(CPF), 'CPF não vai para o nosso banco');
});
test('pediu Pix e o Asaas criou boleto: corrige para Pix', async () => {
  const m = mundo({ asaas: (met, c) => c === '/subscriptions' ? j({ id: 'sub_1', billingType: 'BOLETO' }) : met === 'PUT' && c === '/subscriptions/sub_1' ? j({ id: 'sub_1', billingType: 'PIX' }) : null });
  const r = await m.assina(); assert.equal(r.url, 'https://asaas/i/1'); assert.deepEqual(m.fez('PUT', '/subscriptions/sub_1')[0][2], { billingType: 'PIX', updatePendingPayments: true }); assert.equal(m.fez('DELETE', '/subscriptions').length, 0); assert.equal(m.ass.assinatura_ref, 'sub_1');
});
for (const [n, resposta] of [['continua boleto', () => j({ id: 'sub_1', billingType: 'BOLETO' })], ['recusa a troca', () => j({ errors: [{ code: 'x' }] }, 400)]]) test('Pix indisponível (' + n + '): apaga e avisa, nunca entrega boleto', async () => {
  const m = mundo({ asaas: (met, c) => c === '/subscriptions' ? j({ id: 'sub_1', billingType: 'BOLETO' }) : met === 'PUT' && c.startsWith('/subscriptions') ? resposta() : null });
  const r = await m.assina(); assert.match(r.erro, /Pix não está disponível/); assert.equal(m.fez('DELETE', '/subscriptions/sub_1').length, 1); assert.equal(m.ass.assinatura_ref, null); assert.equal(m.ass.cancelada, true); assert.equal(m.preso, false);
});
for (const st of [400, 404]) test('sem código Pix (' + st + '): não manda para página sem como pagar', async () => {
  const m = mundo({ semPix: st }), r = await m.assina(); assert.match(r.erro, /Pix não está disponível/); assert.equal(r.url, undefined);
  assert.equal(m.fez('GET', '/payments/pay_1/pixQrCode').length, 3); assert.equal(m.fez('DELETE', '/subscriptions/sub_1').length, 1); assert.equal(m.ass.assinatura_ref, null); assert.equal(m.preso, false);
  const n = mundo({ semPix: st, ass: { assinatura_ref: 'sub_1', forma: 'pix', plano_id: 'profissional' } }), q = await n.pede({ acao: 'fatura', negocio: NEG }); assert.match(q.erro, /Pix não está disponível/); assert.equal(n.fez('DELETE', '/').length, 0);
});
test('Asaas cai depois de criar: a assinatura fica guardada, e a próxima tentativa apaga a anterior', async () => {
  let fora = true; const m = mundo({ asaas: (met, c) => fora && c.startsWith('/subscriptions/sub_1/payments') ? j({}, 500) : null });
  assert.match((await m.assina()).erro, /Tente de novo/); assert.equal(m.ass.assinatura_ref, 'sub_1'); fora = false; await m.assina(); assert.equal(m.fez('DELETE', '/subscriptions/sub_1').length, 1);
});
test('quem assina antes do fim do teste não perde dias', async () => { const m = mundo({ ctx: { teste_ate: '2027-01-20' } }); await m.assina(); assert.equal(m.fez('POST', '/subscriptions')[0][2].nextDueDate, '2027-01-20'); });
test('cartão: página do Asaas, sem dado de cartão aqui', async () => {
  const m = mundo(), r = await m.assina({ forma: 'cartao', plano: 'equipe' }); assert.equal(r.url, 'https://asaas/chk_1');
  const k = m.fez('POST', '/checkouts')[0][2]; assert.deepEqual(k.chargeTypes, ['RECURRENT']); assert.equal(k.items[0].value, 39.99); assert.equal(k.customer, undefined); assert.deepEqual(k.customerData, { name: 'Ana Souza', cpfCnpj: CPF, email: 'd@x' }); assert.equal(k.externalReference, NEG); assert.equal(m.fez('POST', '/customers').length, 0); assert.match(k.subscription.nextDueDate, /^2027-01-10 \d\d:/);
  assert.equal(m.ass.checkout_ref, 'chk_1'); assert.equal(m.ass.assinatura_ref, null); assert.equal(m.ass.cancelada, true, 'só vira assinante quando paga');
});
test('ambiente: só vai para o de verdade com "producao"', async () => {
  for (const [a, h] of [[undefined, 'api-sandbox.asaas.com'], ['sandbox', 'api-sandbox.asaas.com'], ['producao', 'api.asaas.com']]) { const m = mundo({ ambiente: a }); await m.assina(); assert.ok(m.asaas.every(x => new URL(x[3]).host === h)); }
});
test('tentar de novo sem ter pago apaga a cobrança anterior', async () => {
  const m = mundo({ ass: { plano_id: 'profissional', cliente_ref: 'cus_9', assinatura_ref: 'sub_velha', checkout_ref: 'chk_velho', cancelada_em: null, pago_ate: null } }); await m.assina();
  assert.equal(m.fez('DELETE', '/subscriptions/sub_velha').length, 1); assert.equal(m.fez('POST', '/checkouts/chk_velho/cancel').length, 1); assert.equal(m.fez('PUT', '/customers/cus_9').length, 1); assert.equal(m.fez('POST', '/customers').length, 0);
});
test('se não der para apagar a anterior, não cria outra', async () => {
  const m = mundo({ ass: { plano_id: 'profissional', cliente_ref: 'cus_9', assinatura_ref: 'sub_velha', cancelada_em: null }, asaas: (a, c) => a === 'DELETE' ? j({}, 500) : null }), r = await m.assina();
  assert.match(r.erro, /Tente de novo/); assert.equal(m.fez('POST', '/subscriptions').length, 0); assert.equal(m.preso, false);
});
test('cliente que sumiu do Asaas (troca de ambiente) é criado de novo', async () => { const m = mundo({ ass: { cliente_ref: 'cus_teste' }, asaas: (a, c) => a === 'PUT' ? j({}, 404) : null }); assert.ok((await m.assina()).url); assert.equal(m.ass.cliente_ref, 'cus_1'); });
test('dois toques: só um passa', async () => { const m = mundo(); const [a, b] = await Promise.all([m.assina(), m.assina()]); assert.equal([a, b].filter(x => x.url).length, 1); assert.equal(m.fez('POST', '/subscriptions').length, 1); });
test('recusas em português', async () => {
  const casos = [[{ documento: '1' }, {}, /CPF ou CNPJ/], [{ nome: 'A' }, {}, /nome completo/], [{ plano: 'essencial' }, {}, /Escolha um dos planos/], [{ plano: 'constructor' }, {}, /Escolha um dos planos/], [{ forma: 'boleto' }, {}, /Pix ou cartão/],
    [{}, { equipe: 5 }, /vai até 3/], [{}, { cortesia: true }, /já está liberado/], [{}, { ligada: false }, /ainda não está disponível/]];
  for (const [b, ctx, re] of casos) { const m = mundo({ ctx }); const r = await m.assina(b); assert.match(r.erro, re); assert.equal(m.asaas.length, 0); }
  const m = mundo({ ass: { assinatura_ref: 'sub_1', pago_ate: '2027-02-01', cancelada_em: null } }); assert.match((await m.assina()).erro, /Trocar de plano/);
});
test('erro de CPF do Asaas vira aviso claro e não vaza detalhe', async () => {
  let m = mundo({ asaas: (a, c) => c === '/customers' ? j({ errors: [{ code: 'invalid_cpfCnpj', description: 'O CPF/CNPJ informado é inválido.' }] }, 400) : null }); assert.match((await m.assina()).erro, /não foi aceito/);
  m = mundo({ asaas: () => j({ errors: [{ code: 'invalid_access_token', description: 'segredo interno' }] }, 401) }); const r = await m.assina(); assert.match(r.erro, /Tente de novo/); assert.ok(!JSON.stringify(r).includes('segredo'));
});
test('volta só para os nossos endereços', async () => { const m = mundo(); await m.assina({ volta: 'https://golpe.com/' }); assert.equal(m.fez('POST', '/subscriptions')[0][2].callback.successUrl, 'https://agendai.wiki.br/?assinou=1#ajustes'); });
test('cobrança demora: pede para esperar em vez de dar erro', async () => { const m = mundo({ asaas: (a, c) => c.includes('/payments') ? j({ data: [] }) : null }); assert.equal((await m.assina()).espera, true); });
const A = { plano_id: 'profissional', assinatura_ref: 'sub_1', cliente_ref: 'cus_1', pago_ate: '2027-02-01', cancelada_em: null };
test('trocar de plano muda o valor e as cobranças em aberto', async () => {
  const m = mundo({ ass: { ...A } }); assert.equal((await m.pede({ acao: 'trocar', negocio: NEG, plano: 'equipe' })).ok, true);
  assert.deepEqual(m.fez('PUT', '/subscriptions/sub_1')[0][2], { value: 39.99, description: 'Agendaí, plano Equipe', updatePendingPayments: true }); assert.deepEqual(m.grava, [{ plano_id: 'equipe', troca: true }]);
  const n = mundo({ ass: { ...A, plano_id: 'equipe' }, ctx: { equipe: 6 } }); assert.match((await n.pede({ acao: 'trocar', negocio: NEG, plano: 'profissional' })).erro, /vai até 3/); assert.equal(n.asaas.length, 0);
});
test('cancelar', async () => {
  let m = mundo({ ass: { ...A }, ctx: { ligada: false } }); assert.equal((await m.pede({ acao: 'cancelar', negocio: NEG })).ok, true); assert.equal(m.fez('DELETE', '/subscriptions/sub_1').length, 1); assert.equal(m.grava[0].cancelada, true);
  m = mundo({ ass: { ...A }, asaas: () => j({}, 500) }); assert.match((await m.pede({ acao: 'cancelar', negocio: NEG })).erro, /Tente/); assert.equal(m.grava.length, 0, 'não diz que cancelou se o Asaas não cancelou');
  m = mundo({ ass: { ...A }, asaas: () => j({}, 404) }); assert.equal((await m.pede({ acao: 'cancelar', negocio: NEG })).ok, true);
});
test('quem pode', async () => {
  const m = mundo(); assert.equal((await m.pede({ acao: 'cancelar', negocio: NEG }, {})).status, 401); assert.equal((await m.pede({ acao: 'cancelar', negocio: NEG }, { authorization: 'Bearer ruim' })).status, 401); assert.equal((await m.pede({ acao: 'assinar', negocio: 'x' })).status, 400);
  assert.equal((await mundo({ semDono: true }).pede({ acao: 'cancelar', negocio: NEG })).status, 403);
});
test('avisos do Asaas', async () => {
  const m = mundo(), h = { 'asaas-access-token': TOKEN }, ev = { id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', customer: 'cus_1' } };
  assert.equal((await m.pede(ev, { 'asaas-access-token': 'errado' })).status, 401); assert.equal((await m.pede(ev, { 'asaas-access-token': '', authorization: 'Bearer bom' })).status, 401); assert.equal(m.rpcs.length, 0);
  assert.equal((await m.pede(ev, h)).feito, 'ok'); assert.deepEqual(m.rpcs[0], ['assinatura_evento', { p_id: 'evt_1', p_tipo: 'PAYMENT_RECEIVED', p: ev.payment }]);
  assert.equal((await m.pede({ id: 'e2', event: 'CHECKOUT_PAID', checkout: {} }, h)).status, 200);
  assert.equal((await mundo({ bancoFora: true }).pede(ev, h)).status, 502, 'o Asaas tenta de novo');
});
