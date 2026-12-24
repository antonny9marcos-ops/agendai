// Rodar: node --test testes/whatsapp.test.mjs  (não fala com a Meta nem com o banco: tudo simulado)
import test from 'node:test'; import assert from 'node:assert/strict'; import { createHmac } from 'node:crypto';
import { criaServidor } from '../supabase/functions/whatsapp/servidor.js';
console.error = () => {};
const base = { SUPABASE_URL: 'https://banco.test', SUPABASE_SERVICE_ROLE_KEY: 'srv', WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_ID: '111', WHATSAPP_APP_SECRET: 'seg', WHATSAPP_VERIFY_TOKEN: 'ver' };
const item = n => ({ id: `id${n}`, para: '5594999990000', nome: 'Maria', negocio: 'Studio Bella', dia: 'sábado, 26/12', hora: '14:00' });
function monta({ itens = [], meta = () => [200, { messages: [{ id: 'wamid.1' }] }], resposta = null, env = {} } = {}) {
  const e = { ...base, ...env }, bd = [], mt = [];
  const buscar = async (u, o) => {
    const c = JSON.parse(o.body);
    if (u.startsWith('https://graph.facebook.com/')) { mt.push({ u, c, h: o.headers }); const r = meta(mt.length, c); if (r === 'cai') throw new Error('timeout'); return new Response(JSON.stringify(r[1]), { status: r[0] }); }
    const n = u.split('/').pop(); bd.push([n, c]);
    const r = n === 'confere_chave_lembretes' ? c.p === 'certa' : n === 'pega_lembretes' ? { modelo: 'lembrete_horario', idioma: 'pt_BR', itens } : n === 'recebe_resposta' ? resposta : null;
    return r === null ? new Response(null, { status: 204 }) : new Response(JSON.stringify(r));
  };
  return { at: criaServidor({ env: k => e[k], buscar }), bd, mt };
}
const cron = (chave = 'certa') => new Request('https://x/whatsapp', { method: 'POST', headers: { 'x-agendai-chave': chave }, body: '{}' });
const gancho = (corpo, seg = 'seg') => { const b = JSON.stringify(corpo); return new Request('https://x/whatsapp', { method: 'POST', headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', seg).update(b).digest('hex') }, body: b }); };
const val = v => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '111' }, ...v } }] }] });

test('conferência do endereço pela Meta', async () => {
  const { at } = monta(); const u = t => new Request(`https://x/whatsapp?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=42`);
  const r = await at(u('ver')); assert.equal(r.status, 200); assert.equal(await r.text(), '42');
  assert.equal((await at(u('errado'))).status, 403);
  assert.equal((await monta({ env: { WHATSAPP_VERIFY_TOKEN: undefined } }).at(new Request('https://x/w?hub.mode=subscribe&hub.verify_token=undefined'))).status, 403);
});
test('relógio com chave errada não envia', async () => { const m = monta({ itens: [item(1)] }); assert.equal((await m.at(cron('x'))).status, 401); assert.equal(m.mt.length, 0); });
test('sem os dados da Meta não reserva nada', async () => { const m = monta({ itens: [item(1)], env: { WHATSAPP_TOKEN: '' } }); assert.equal((await m.at(cron())).status, 503); assert.ok(!m.bd.some(x => x[0] === 'pega_lembretes')); });
test('envia o modelo com os dados e os botões', async () => {
  const m = monta({ itens: [item(1)] }); assert.deepEqual(await (await m.at(cron())).json(), { enviados: 1, falhas: 0, devolvidos: 0 });
  const { u, c, h } = m.mt[0]; assert.equal(u, 'https://graph.facebook.com/v27.0/111/messages'); assert.equal(h.Authorization, 'Bearer tok');
  assert.equal(c.type, 'template'); assert.equal(c.to, '5594999990000'); assert.equal(c.biz_opaque_callback_data, 'id1');
  assert.deepEqual(c.template.components[0].parameters.map(p => p.text), ['Maria', 'Studio Bella', 'sábado, 26/12', '14:00']);
  assert.deepEqual(m.bd.at(-1), ['registra_envio', { p_id: 'id1', p_situacao: 'enviado', p_wamid: 'wamid.1' }]);
});
const situ = m => m.bd.filter(x => x[0] === 'registra_envio').map(x => x[1].p_situacao);
test('número sem WhatsApp falha e os outros seguem', async () => { const m = monta({ itens: [item(1), item(2)], meta: n => n === 1 ? [400, { error: { code: 131026, message: 'x' } }] : [200, { messages: [{ id: 'w' }] }] }); await m.at(cron()); assert.deepEqual(situ(m), ['falhou', 'enviado']); });
test('token vencido para o lote e devolve tudo', async () => { const m = monta({ itens: [1, 2, 3].map(item), meta: () => [401, { error: { code: 190, message: 'x' } }] }); assert.equal((await m.at(cron())).status, 502); assert.equal(m.mt.length, 1); assert.deepEqual(situ(m), ['devolver', 'devolver', 'devolver']); });
test('erro desconhecido para depois de 3', async () => { const m = monta({ itens: [1, 2, 3, 4, 5].map(item), meta: () => [400, { error: { code: 132001, message: 'x' } }] }); await m.at(cron()); assert.equal(m.mt.length, 3); assert.equal(situ(m).length, 5); });
test('sem resposta da Meta fica incerto e não repete', async () => { const m = monta({ itens: [item(1)], meta: () => 'cai' }); await m.at(cron()); assert.deepEqual(situ(m), ['incerto']); });
test('aviso com assinatura falsa é recusado', async () => { const m = monta(); assert.equal((await m.at(gancho(val({ statuses: [{ id: 'w', status: 'read' }] }), 'outro'))).status, 401); assert.equal(m.bd.length, 0); });
test('sem assinatura é recusado', async () => assert.equal((await monta().at(new Request('https://x/w', { method: 'POST', body: '{}' }))).status, 401));
test('entrega e falha chegam ao banco', async () => {
  const m = monta(); assert.equal((await m.at(gancho(val({ statuses: [{ id: 'w', status: 'delivered', biz_opaque_callback_data: 'id1' }, { id: 'w2', status: 'failed', errors: [{ code: 131049, title: 'limite' }] }] })))).status, 200);
  assert.deepEqual(m.bd.map(x => x[1]), [{ p_wamid: 'w', p_ref: 'id1', p_status: 'delivered', p_erro: null }, { p_wamid: 'w2', p_ref: null, p_status: 'failed', p_erro: '131049: limite' }]);
});
test('botão do cliente vira resposta', async () => {
  const m = monta({ resposta: 'Horário confirmado.' }); await m.at(gancho(val({ messages: [{ id: 'm1', from: '5594999990000', type: 'button', button: { payload: 'confirmar', text: 'Confirmar' }, context: { id: 'wamid.1' } }] })));
  assert.deepEqual(m.bd[0], ['recebe_resposta', { p_msg: 'm1', p_de: '5594999990000', p_contexto: 'wamid.1', p_texto: 'confirmar' }]);
  assert.equal(m.mt[0].c.text.body, 'Horário confirmado.');
});
test('banco calado = nenhuma resposta', async () => { const m = monta(); await m.at(gancho(val({ messages: [{ id: 'm1', from: '5594999990000', type: 'text', text: { body: 'oi' } }] }))); assert.equal(m.mt.length, 0); });
test('aviso de outro número é ignorado', async () => { const m = monta(); await m.at(gancho({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '999' }, statuses: [{ id: 'w', status: 'read' }] } }] }] })); assert.equal(m.bd.length, 0); });
