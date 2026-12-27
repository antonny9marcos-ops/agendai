// Rodar: node --test testes/convite.test.mjs  (não fala com o banco: tudo simulado)
import test from 'node:test'; import assert from 'node:assert/strict';
import { criaServidor } from '../supabase/functions/convite/servidor.js';
console.error = () => {};
const T = '3f2b8c1e-1a2b-4c3d-9e8f-0a1b2c3d4e5f';
function monta(conv, { auth = () => [200, { id: 'u1' }] } = {}) {
  const chamadas = [];
  const buscar = async (u, o) => {
    const c = JSON.parse(o.body); chamadas.push({ u, m: o.method, c, h: o.headers });
    if (u.endsWith('/rest/v1/rpc/convite_info')) return new Response(conv === undefined ? 'null' : JSON.stringify(conv));
    const [s, j] = auth(u, c); return new Response(JSON.stringify(j), { status: s });
  };
  return { at: criaServidor({ env: k => ({ SUPABASE_URL: 'https://b.test', SUPABASE_SERVICE_ROLE_KEY: 'srv' })[k], buscar }), chamadas };
}
const pede = corpo => new Request('https://x/convite', { method: 'POST', body: JSON.stringify(corpo) });
const nova = { email: 'ana@x.com', negocio: 'Studio', aceito: false, user_id: null, confirmado: false };

test('CORS do navegador', async () => { const r = await monta(nova).at(new Request('https://x/convite', { method: 'OPTIONS' })); assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*'); });
test('token malformado nem consulta o banco', async () => { const m = monta(nova); assert.deepEqual(await (await m.at(pede({ acao: 'ver', token: 'ana@x.com' }))).json(), { situacao: 'invalido' }); assert.equal(m.chamadas.length, 0); });
test('ver convite novo', async () => { const m = monta(nova); assert.deepEqual(await (await m.at(pede({ acao: 'ver', token: T }))).json(), { situacao: 'nova', email: 'ana@x.com', negocio: 'Studio' }); assert.equal(m.chamadas[0].h.Authorization, 'Bearer srv'); });
test('ver convite inexistente', async () => { assert.deepEqual(await (await monta(undefined).at(pede({ acao: 'ver', token: T }))).json(), { situacao: 'invalido' }); });
test('aceitar cria conta já confirmada', async () => {
  const m = monta(nova); const j = await (await m.at(pede({ acao: 'aceitar', token: T, senha: 'segredo123' }))).json();
  assert.deepEqual(j, { ok: true, email: 'ana@x.com' });
  const a = m.chamadas[1]; assert.equal(a.u, 'https://b.test/auth/v1/admin/users'); assert.equal(a.m, 'POST'); assert.deepEqual(a.c, { email: 'ana@x.com', password: 'segredo123', email_confirm: true });
});
test('cadastro antigo sem confirmar: define senha e confirma', async () => {
  const m = monta({ ...nova, user_id: 'u9' }); await m.at(pede({ acao: 'aceitar', token: T, senha: 'segredo123' }));
  const a = m.chamadas[1]; assert.equal(a.u, 'https://b.test/auth/v1/admin/users/u9'); assert.equal(a.m, 'PUT'); assert.deepEqual(a.c, { password: 'segredo123', email_confirm: true });
});
test('conta já confirmada nunca tem a senha trocada', async () => {
  const m = monta({ ...nova, user_id: 'u9', confirmado: true }); const j = await (await m.at(pede({ acao: 'aceitar', token: T, senha: 'segredo123' }))).json();
  assert.deepEqual(j, { situacao: 'existe', email: 'ana@x.com' }); assert.equal(m.chamadas.length, 1);
});
test('convite já aceito não mexe em nada', async () => { const m = monta({ ...nova, aceito: true, user_id: 'u9', confirmado: true }); assert.equal((await (await m.at(pede({ acao: 'aceitar', token: T, senha: 'segredo123' }))).json()).situacao, 'aceito'); assert.equal(m.chamadas.length, 1); });
test('senha curta é recusada antes de criar', async () => { const m = monta(nova); assert.match((await (await m.at(pede({ acao: 'aceitar', token: T, senha: '123' }))).json()).erro, /8 caracteres/); assert.equal(m.chamadas.length, 1); });
test('senha fraca vira mensagem em português', async () => { const m = monta(nova, { auth: () => [422, { error_code: 'weak_password', msg: 'Password is too weak' }] }); assert.match((await (await m.at(pede({ acao: 'aceitar', token: T, senha: '12345678' }))).json()).erro, /fraca/); });

// ---------- novo acesso (link ?acesso=<token> gerado pelo administrador) ----------
function montaAcesso(info, { usar = 'u7', auth = () => [200, { id: 'u7' }] } = {}) {
  const chamadas = [];
  const buscar = async (u, o) => {
    const c = JSON.parse(o.body); chamadas.push({ u, m: o.method, c });
    if (u.endsWith('/rest/v1/rpc/acesso_info')) return new Response(info === undefined ? 'null' : JSON.stringify(info));
    if (u.endsWith('/rest/v1/rpc/acesso_usar')) return new Response(JSON.stringify(usar));
    if (u.endsWith('/rest/v1/rpc/acesso_devolver')) return new Response('null');
    const [s, j] = auth(u, c); return new Response(JSON.stringify(j), { status: s });
  };
  return { at: criaServidor({ env: k => ({ SUPABASE_URL: 'https://b.test', SUPABASE_SERVICE_ROLE_KEY: 'srv' })[k], buscar }), chamadas };
}
const ac = { email: 'carol@x.com', negocio: 'Studio', user_id: 'u7', valido: true };
test('acesso: ver link válido', async () => { assert.deepEqual(await (await montaAcesso(ac).at(pede({ tipo: 'acesso', acao: 'ver', token: T }))).json(), { situacao: 'ok', email: 'carol@x.com', negocio: 'Studio' }); });
test('acesso: link usado ou vencido', async () => { const m = montaAcesso({ ...ac, valido: false }); assert.deepEqual(await (await m.at(pede({ tipo: 'acesso', acao: 'salvar', token: T, senha: 'segredo123' }))).json(), { situacao: 'invalido' }); assert.equal(m.chamadas.length, 1); });
test('acesso: link inexistente', async () => { assert.deepEqual(await (await montaAcesso(undefined).at(pede({ tipo: 'acesso', acao: 'ver', token: T }))).json(), { situacao: 'invalido' }); });
test('acesso: salvar reserva o link e depois troca a senha', async () => {
  const m = montaAcesso(ac); const j = await (await m.at(pede({ tipo: 'acesso', acao: 'salvar', token: T, senha: 'segredo123' }))).json();
  assert.deepEqual(j, { ok: true, email: 'carol@x.com' });
  assert.match(m.chamadas[1].u, /acesso_usar$/);
  assert.equal(m.chamadas[2].u, 'https://b.test/auth/v1/admin/users/u7'); assert.equal(m.chamadas[2].m, 'PUT'); assert.deepEqual(m.chamadas[2].c, { password: 'segredo123', email_confirm: true });
});
test('acesso: dois toques, o segundo não troca nada', async () => { const m = montaAcesso(ac, { usar: null }); assert.deepEqual(await (await m.at(pede({ tipo: 'acesso', acao: 'salvar', token: T, senha: 'segredo123' }))).json(), { situacao: 'invalido' }); assert.equal(m.chamadas.length, 2); });
test('acesso: senha curta nem reserva o link', async () => { const m = montaAcesso(ac); assert.match((await (await m.at(pede({ tipo: 'acesso', acao: 'salvar', token: T, senha: '123' }))).json()).erro, /8 caracteres/); assert.equal(m.chamadas.length, 1); });
test('acesso: senha fraca devolve o link', async () => {
  const m = montaAcesso(ac, { auth: () => [422, { error_code: 'weak_password' }] }); const j = await (await m.at(pede({ tipo: 'acesso', acao: 'salvar', token: T, senha: '12345678' }))).json();
  assert.match(j.erro, /fraca/); assert.match(m.chamadas[3].u, /acesso_devolver$/);
});
