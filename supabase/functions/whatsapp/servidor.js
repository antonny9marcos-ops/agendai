// Lembretes do Agendaí pelo WhatsApp oficial (Cloud API da Meta).
// Três portas: GET = conferência do endereço pela Meta; POST com x-agendai-chave = relógio do banco;
// POST com x-hub-signature-256 = avisos de entrega e respostas dos clientes.
// Os segredos ficam em Supabase > Edge Functions > Secrets, nunca no código.
const resp = (corpo, status = 200) => new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status, headers: { 'Content-Type': typeof corpo === 'string' ? 'text/plain; charset=utf-8' : 'application/json' } });

export function criaServidor({ env, buscar = fetch }) {
  const grafo = () => `https://graph.facebook.com/${env('WHATSAPP_VERSAO') || 'v27.0'}/${env('WHATSAPP_PHONE_ID')}/messages`;
  async function rpc(nome, args) {
    const k = env('SUPABASE_SERVICE_ROLE_KEY');
    const r = await buscar(`${env('SUPABASE_URL')}/rest/v1/rpc/${nome}`, { method: 'POST', headers: { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const t = await r.text();
    if (!r.ok) throw new Error(`banco ${nome}: ${r.status} ${t.slice(0, 200)}`);
    return t ? JSON.parse(t) : null;
  }
  const mandar = corpo => buscar(grafo(), { method: 'POST', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...corpo }) });

  // enviado | falhou (número ou texto recusado) | incerto (sem resposta) | devolver (problema nosso: parar e tentar depois)
  async function enviarLembrete(i, modelo, idioma) {
    const texto = t => ({ type: 'text', text: String(t).slice(0, 60) });
    const botao = (n, payload) => ({ type: 'button', sub_type: 'quick_reply', index: String(n), parameters: [{ type: 'payload', payload }] });
    let r, j;
    try {
      r = await mandar({ to: i.para, type: 'template', biz_opaque_callback_data: i.id, template: { name: modelo, language: { code: idioma }, components: [
        { type: 'body', parameters: [texto(i.nome), texto(i.negocio), texto(i.dia), texto(i.hora)] }, botao(0, 'confirmar'), botao(1, 'nao vou conseguir')] } });
      j = await r.json().catch(() => ({}));
    } catch (_) { return { p_situacao: 'incerto', p_erro: 'A Meta não respondeu a tempo' }; }
    const wamid = j.messages?.[0]?.id;
    if (r.ok && wamid) return { p_situacao: 'enviado', p_wamid: wamid };
    if (r.ok) return { p_situacao: 'incerto', p_erro: 'Resposta da Meta sem número da mensagem' };
    const cod = j.error?.code, erro = `${cod || r.status}: ${j.error?.message || 'erro da Meta'}`;
    // 131026 não recebe WhatsApp · 131030 fora da lista de teste · 131049/131050 a Meta ou a pessoa não quer
    if (r.status === 400 && [131026, 131030, 131049, 131050, 131009, 100].includes(cod)) return { p_situacao: 'falhou', p_erro: erro };
    return { p_situacao: 'devolver', p_erro: erro, grave: r.status !== 400 || cod === 190 };
  }

  async function lembretes() {
    if (!env('WHATSAPP_TOKEN') || !env('WHATSAPP_PHONE_ID')) return resp({ erro: 'Faltam os dados da Meta' }, 503);
    const lote = await rpc('pega_lembretes', { p_max: 15 }), saida = { enviados: 0, falhas: 0, devolvidos: 0 };
    // chave vencida, limite ou Meta fora do ar param o lote na hora; erro de um item só para depois de 3
    let parar = '', ultimo = '';
    for (const i of lote.itens) {
      const { grave, ...x } = parar ? { p_situacao: 'devolver', p_erro: parar } : await enviarLembrete(i, lote.modelo, lote.idioma);
      if (x.p_situacao === 'devolver' && !parar) { ultimo = x.p_erro; console.error('Não enviado:', ultimo); if (grave || saida.devolvidos >= 2) parar = ultimo; }
      // se o banco falhar aqui, o aviso de entrega da Meta traz o id e acerta depois
      await rpc('registra_envio', { p_id: i.id, ...x }).catch(e => console.error(e.message));
      saida[x.p_situacao === 'enviado' ? 'enviados' : x.p_situacao === 'devolver' ? 'devolvidos' : 'falhas']++;
    }
    return resp({ ...saida, ...(ultimo ? { erro: ultimo } : {}) }, ultimo ? 502 : 200);
  }

  async function assinaturaOk(bruto, cab) {
    const hex = /^sha256=([0-9a-f]{64})$/i.exec(cab || '')?.[1], seg = env('WHATSAPP_APP_SECRET');
    if (!hex || !seg) return false;
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(seg), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    return crypto.subtle.verify('HMAC', k, Uint8Array.from(hex.match(/../g), h => parseInt(h, 16)), bruto);
  }

  async function avisos(corpo) {
    for (const v of (corpo.entry || []).flatMap(e => e.changes || []).filter(c => c.field === 'messages').map(c => c.value || {})) {
      if (v.metadata?.phone_number_id && v.metadata.phone_number_id !== env('WHATSAPP_PHONE_ID')) continue;
      for (const s of v.statuses || []) await rpc('status_envio', { p_wamid: s.id, p_ref: s.biz_opaque_callback_data || null, p_status: s.status, p_erro: s.errors?.[0] ? `${s.errors[0].code}: ${s.errors[0].title || ''}` : null });
      for (const m of v.messages || []) {
        const texto = m.button?.payload || m.button?.text || m.interactive?.button_reply?.title || m.text?.body || '';
        const t = await rpc('recebe_resposta', { p_msg: m.id, p_de: m.from || null, p_contexto: m.context?.id || null, p_texto: texto.slice(0, 200) });
        if (t && m.from) {
          // se a resposta falhar não vale repetir: a confirmação já está gravada
          const r = await mandar({ to: m.from, type: 'text', text: { preview_url: false, body: t } }).catch(() => null);
          if (!r?.ok) console.error('Resposta não enviada', r?.status);
        }
      }
    }
  }

  return async function atender(req) {
    try {
      if (req.method === 'GET') {
        const q = new URL(req.url).searchParams, segredo = env('WHATSAPP_VERIFY_TOKEN');
        return segredo && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === segredo ? resp(q.get('hub.challenge') || '') : resp('Não autorizado', 403);
      }
      if (req.method !== 'POST') return resp('Método não aceito', 405);
      const chave = req.headers.get('x-agendai-chave');
      if (chave) return await rpc('confere_chave_lembretes', { p: chave }) ? await lembretes() : resp('Não autorizado', 401);
      const bruto = await req.arrayBuffer();
      if (!await assinaturaOk(bruto, req.headers.get('x-hub-signature-256'))) return resp('Não autorizado', 401);
      await avisos(JSON.parse(new TextDecoder().decode(bruto)));
      return resp('ok');
    } catch (e) { console.error(e?.message || e); return resp('Erro interno', 500); }   // a Meta tenta de novo; o banco ignora repetidas
  };
}
