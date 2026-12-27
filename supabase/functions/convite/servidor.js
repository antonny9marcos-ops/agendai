// Convite da equipe sem depender de e-mail de confirmação.
// O dono manda pelo WhatsApp o link com o token secreto do convite (?convite=<token>).
// Quem tem o link escolhe a senha aqui; a conta já nasce confirmada e, ao entrar,
// aceitar_convites() coloca a pessoa na equipe.
// POST { acao: 'ver', token }            -> { situacao: 'nova'|'existe'|'aceito'|'invalido', email?, negocio? }
// POST { acao: 'aceitar', token, senha } -> { ok: true, email } | { erro } | { situacao: 'existe'|'aceito'|'invalido' }
// Novo acesso (funcionário que esqueceu a senha; link ?acesso=<token> gerado pelo administrador):
// POST { tipo: 'acesso', acao: 'ver', token }            -> { situacao: 'ok'|'invalido', email?, negocio? }
// POST { tipo: 'acesso', acao: 'salvar', token, senha }  -> { ok: true, email } | { erro } | { situacao: 'invalido' }
export const SENHA_MIN = 8;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const resp = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function criaServidor({ env, buscar = fetch }) {
  const chave = () => env('SUPABASE_SERVICE_ROLE_KEY');
  async function chama(caminho, metodo, corpo) {
    const k = chave();
    const r = await buscar(`${env('SUPABASE_URL')}${caminho}`, { method: metodo, headers: { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (_) { j = null; }
    return { ok: r.ok, status: r.status, j, t };
  }
  async function info(token) {
    const r = await chama('/rest/v1/rpc/convite_info', 'POST', { p_token: token });
    if (!r.ok) throw new Error(`banco convite_info: ${r.status} ${r.t.slice(0, 200)}`);
    return r.j;
  }
  async function rpc(nome, corpo) {
    const r = await chama(`/rest/v1/rpc/${nome}`, 'POST', corpo);
    if (!r.ok) throw new Error(`banco ${nome}: ${r.status} ${r.t.slice(0, 200)}`);
    return r.j;
  }
  const erroSenha = r => {
    const m = r.j?.msg || r.j?.message || r.j?.error_description || '';
    return /weak|password/i.test(m + (r.j?.error_code || '')) ? 'Essa senha é fraca. Escolha outra, sem sequências como 12345678.' : '';
  };
  async function novoAcesso(b, token) {
    const a = await rpc('acesso_info', { p_token: token });
    if (!a || !a.valido) return resp({ situacao: 'invalido' });
    if (b.acao === 'ver') return resp({ situacao: 'ok', email: a.email, negocio: a.negocio });
    if (b.acao !== 'salvar') return resp({ erro: 'Ação desconhecida' }, 400);
    const senha = String(b.senha || '');
    if (senha.length < SENHA_MIN) return resp({ erro: `A senha precisa ter pelo menos ${SENHA_MIN} caracteres` });
    // reserva o link antes de trocar a senha: dois toques não usam o mesmo link
    const uid = await rpc('acesso_usar', { p_token: token });
    if (!uid) return resp({ situacao: 'invalido' });
    const r = await chama(`/auth/v1/admin/users/${uid}`, 'PUT', { password: senha, email_confirm: true });
    if (!r.ok) {
      await rpc('acesso_devolver', { p_token: token }).catch(() => {});
      const fraca = erroSenha(r); if (fraca) return resp({ erro: fraca });
      console.error('auth admin:', r.status, r.t.slice(0, 300));
      return resp({ erro: 'Não foi possível salvar a senha agora. Tente de novo em instantes.' }, 502);
    }
    return resp({ ok: true, email: a.email });
  }
  const situacao = c => !c ? 'invalido' : c.aceito ? 'aceito' : c.user_id && c.confirmado ? 'existe' : 'nova';

  return async function (req) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return resp({ erro: 'Use POST' }, 405);
    let b; try { b = await req.json(); } catch (_) { return resp({ erro: 'Pedido inválido' }, 400); }
    const token = String(b?.token || '');
    if (!TOKEN.test(token)) return resp({ situacao: 'invalido' });
    try {
      if (b.tipo === 'acesso') return await novoAcesso(b, token);
      const c = await info(token), s = situacao(c);
      if (b.acao === 'ver') return resp(s === 'invalido' ? { situacao: s } : { situacao: s, email: c.email, negocio: c.negocio });
      if (b.acao !== 'aceitar') return resp({ erro: 'Ação desconhecida' }, 400);
      // conta já confirmada é da própria pessoa: nunca trocamos a senha dela por aqui
      if (s !== 'nova') return resp(s === 'invalido' ? { situacao: s } : { situacao: s, email: c.email });
      const senha = String(b.senha || '');
      if (senha.length < SENHA_MIN) return resp({ erro: `A senha precisa ter pelo menos ${SENHA_MIN} caracteres` });
      const r = c.user_id
        // cadastro antigo que nunca confirmou o e-mail: quem tem o link define a senha e confirma
        ? await chama(`/auth/v1/admin/users/${c.user_id}`, 'PUT', { password: senha, email_confirm: true })
        : await chama('/auth/v1/admin/users', 'POST', { email: c.email, password: senha, email_confirm: true });
      if (!r.ok) {
        const fraca = erroSenha(r); if (fraca) return resp({ erro: fraca });
        console.error('auth admin:', r.status, r.t.slice(0, 300));
        return resp({ erro: 'Não foi possível criar a conta agora. Tente de novo em instantes.' }, 502);
      }
      return resp({ ok: true, email: c.email });
    } catch (e) {
      console.error(e.message);
      return resp({ erro: 'Não foi possível abrir o convite agora. Tente de novo em instantes.' }, 502);
    }
  };
}
