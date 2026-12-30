// Assinatura do Agendaí pelo Asaas. O cartão nunca passa por aqui: a pessoa paga na página do Asaas.
// O plano só é liberado pelo aviso do Asaas, nunca pela volta da pessoa ao app.
// Publicar com verify_jwt desligado: o app manda o login da pessoa (conferido em quem()) e o Asaas manda o token dele.
// Secrets no Supabase (o usuário coloca, nunca no código nem no chat):
//   ASAAS_API_KEY, ASAAS_WEBHOOK_TOKEN (32 a 255 letras e números) e ASAAS_AMBIENTE ("producao"; qualquer outra coisa = testes)
// Do app:   POST { acao: 'assinar', negocio, plano, forma: 'pix'|'cartao', nome, documento, volta } -> { url } | { erro }
//           POST { acao: 'trocar', negocio, plano } | { acao: 'cancelar', negocio } -> { ok: true } | { erro }
//           POST { acao: 'fatura', negocio } -> { url } | { erro }
// Do Asaas: POST com o cabeçalho asaas-access-token
import { LOGO } from './logo.js';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const resp = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SITES = ['https://agendai.wiki.br/', 'https://antonny9marcos-ops.github.io/agendai/'];
const TENTE = 'Não foi possível falar com o serviço de pagamento agora. Tente de novo em instantes.';

export function documentoValido(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (/^(\d)\1+$/.test(d)) return '';
  const dig = (base, pesos) => { const s = [...base].reduce((t, x, i) => t + +x * pesos[i], 0) % 11; return s < 2 ? 0 : 11 - s; };
  if (d.length === 11) {
    const p = n => Array.from({ length: n - 1 }, (_, i) => n - i);
    return dig(d.slice(0, 9), p(10)) === +d[9] && dig(d.slice(0, 10), p(11)) === +d[10] ? d : '';
  }
  if (d.length === 14) {
    const a = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    return dig(d.slice(0, 12), a) === +d[12] && dig(d.slice(0, 13), [6, ...a]) === +d[13] ? d : '';
  }
  return '';
}
const igual = (a, b) => { if (!a || !b || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
const SEM_PIX = 'O pagamento por Pix não está disponível agora. Tente mais tarde ou escolha cartão de crédito.';
// DDD + número, sem o 55
export const telefoneValido = v => { const d = String(v || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return /^[1-9]{2}(9\d{8}|[2-5]\d{7})$/.test(d) ? d : ''; };
class Aviso extends Error {}   // mensagem que a pessoa pode ler

export function criaServidor({ env, buscar = fetch, espera = ms => new Promise(r => setTimeout(r, ms)) }) {
  const real = () => env('ASAAS_AMBIENTE') === 'producao';
  async function rpc(nome, corpo) {
    const k = env('SUPABASE_SERVICE_ROLE_KEY');
    const r = await buscar(`${env('SUPABASE_URL')}/rest/v1/rpc/${nome}`, { method: 'POST', headers: { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const t = await r.text(); if (!r.ok) throw new Error(`banco ${nome}: ${r.status} ${t.slice(0, 200)}`);
    return t ? JSON.parse(t) : null;
  }
  // some: o Asaas respondeu que aquilo não existe mais (apagado, ou criado em outro ambiente)
  async function asaas(metodo, caminho, corpo) {
    const r = await buscar(`https://${real() ? 'api' : 'api-sandbox'}.asaas.com/v3${caminho}`, {
      method: metodo, headers: { access_token: env('ASAAS_API_KEY'), 'User-Agent': 'Agendai', 'Content-Type': 'application/json' },
      body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(60000)
    });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (_) { j = null; }
    if (r.ok) return j || {};
    const e = j?.errors?.[0] || {}, some = r.status === 404 && metodo !== 'POST';
    console.error('asaas', metodo, caminho.replace(/\/[a-z]+_[^/]+/i, '/…'), r.status, e.code || '', e.description || t.slice(0, 200));
    if (some) return { some: true };
    if (r.status === 400 && /cpf|cnpj/i.test(`${e.code} ${e.description}`)) throw Object.assign(new Aviso('O CPF ou CNPJ não foi aceito. Confira os números.'), { cpf: true });
    throw Object.assign(new Aviso(TENTE), { recusa: r.status === 400 });
  }
  async function quem(req) {
    const a = req.headers.get('authorization') || ''; if (!/^Bearer .+/i.test(a)) return null;
    const r = await buscar(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: a } });
    return r.ok ? (await r.json())?.id || null : null;
  }

  async function doAsaas(req) {
    if (!igual(req.headers.get('asaas-access-token'), env('ASAAS_WEBHOOK_TOKEN'))) return resp({ erro: 'Não autorizado' }, 401);
    let b; try { b = await req.json(); } catch (_) { return resp({ erro: 'Pedido inválido' }, 400); }
    const dados = b?.payment || b?.subscription;
    if (!b?.id || !b.event || !dados) return resp({ ok: true, feito: 'sem efeito' });
    // se o banco falhar, responde erro e o Asaas manda de novo
    const feito = await rpc('assinatura_evento', { p_id: String(b.id), p_tipo: String(b.event), p: dados });
    if (feito === 'cliente desconhecido') console.error('asaas: aviso sem dono:', b.event, 'referência', !!dados.externalReference, 'página', !!dados.checkoutSession);
    // cliente criado pela página do cartão: desliga os avisos do Asaas, que são cobrados à parte
    if (b.event === 'SUBSCRIPTION_CREATED' && dados.billingType === 'CREDIT_CARD' && dados.customer && feito !== 'cliente desconhecido' && feito !== 'repetido')
      await asaas('PUT', `/customers/${dados.customer}`, { notificationDisabled: true }).catch(() => {});
    return resp({ ok: true, feito });
  }

  const cabe = (p, c) => { if (c.equipe > p.pros) throw new Aviso(`Sua equipe tem ${c.equipe} pessoas e o plano ${p.nome} vai até ${p.pros}. Escolha o plano maior ou remova pessoas em Equipe.`); };
  const planoDe = (c, id) => { const p = Object.hasOwn(c.planos || {}, id) ? c.planos[id] : null; if (!p) throw new Aviso('Escolha um dos planos.'); return p; };
  const ativa = a => !!a?.assinatura_ref && !a.cancelada_em;
  async function faturaDe(sub, vezes = 1) {
    for (let i = 0; i < vezes; i++) {
      if (i) await espera(1200);
      const l = await asaas('GET', `/subscriptions/${sub}/payments?limit=20`);
      const f = (l.data || []).filter(x => ['PENDING', 'OVERDUE'].includes(x.status) && x.invoiceUrl).sort((x, y) => String(x.dueDate).localeCompare(String(y.dueDate)))[0];
      if (f) return f;
    }
    return null;
  }
  // a página do Asaas abre mesmo quando não há como pagar: só mandamos a pessoa para lá se o código Pix existir
  async function temPix(id, vezes = 1) {
    for (let i = 0; i < vezes; i++) {
      if (i) await espera(1200);
      if ((await asaas('GET', `/payments/${id}/pixQrCode`).catch(() => ({}))).payload) return true;
    }
    const k = await asaas('GET', '/pix/addressKeys?limit=20').catch(() => ({}));   // só a situação de cada chave, para achar a causa no registro
    console.error('asaas: situação das chaves Pix:', (k.data || []).map(x => x.status).join(', ') || 'nenhuma');
    return false;
  }

  async function assinar(b, c, neg) {
    const p = planoDe(c, b.plano), a = c.assinatura, grava = x => rpc('assinatura_grava', { p_negocio: neg, p: x });
    if (c.cortesia) throw new Aviso('Seu acesso já está liberado, você não precisa pagar.');
    if (!['pix', 'cartao'].includes(b.forma)) throw new Aviso('Escolha Pix ou cartão.');
    cabe(p, c);
    if (ativa(a) && a.pago_ate && c.liberado) throw new Aviso('Você já tem uma assinatura. Para mudar, use Trocar de plano.');
    const nome = String(b.nome || '').trim().slice(0, 100), doc = documentoValido(b.documento);
    if (nome.length < 3) throw new Aviso('Escreva o nome completo de quem vai pagar.');
    if (!doc) throw new Aviso('Confira o CPF ou CNPJ: os números não batem.');
    if (!await rpc('assinatura_reserva', { p_negocio: neg })) throw new Aviso('Já estamos preparando o seu pagamento. Espere um minuto e tente de novo.');
    try {
      // tentativa anterior sem pagar: some antes, para nunca haver duas cobranças
      if (ativa(a)) await asaas('DELETE', `/subscriptions/${a.assinatura_ref}`);
      if (a?.checkout_ref) await asaas('POST', `/checkouts/${a.checkout_ref}/cancel`).catch(() => {});
      const pessoa = { name: nome, cpfCnpj: doc, email: c.email, externalReference: neg, notificationDisabled: true };
      // no cartão quem cria o cliente é a página do Asaas: com um cliente pronto ela exige telefone e endereço completo
      let cus = a?.cliente_ref || null;
      if (b.forma === 'pix') {
        if (cus && (await asaas('PUT', `/customers/${cus}`, pessoa)).some) cus = null;
        if (!cus) cus = (await asaas('POST', '/customers', pessoa)).id;
      }
      // até a nova assinatura existir, fica como cancelada: quem desiste na página de pagamento não vira assinante
      await grava({ plano_id: b.plano, forma: b.forma, cliente_ref: cus, assinatura_ref: null, checkout_ref: null, cancelada: true });

      // quem assina antes do fim do teste (ou do que já pagou) não perde os dias que faltam
      const vence = [c.hoje, c.teste_ate, a?.pago_ate].filter(Boolean).sort().at(-1);
      const site = SITES.find(s => String(b.volta || '').startsWith(s)) || SITES[0], valor = +p.preco, texto = `Agendaí, plano ${p.nome}`;
      if (b.forma === 'cartao') {
        const tel = telefoneValido(c.whatsapp), pagina = {
          billingTypes: ['CREDIT_CARD'], chargeTypes: ['RECURRENT'], minutesToExpire: 60, externalReference: neg,
          callback: { successUrl: `${site}?assinou=1#ajustes`, cancelUrl: `${site}#ajustes`, expiredUrl: `${site}#ajustes` },
          items: [{ name: texto.slice(0, 30), description: `Mensalidade do plano ${p.nome}`, quantity: 1, value: valor, imageBase64: LOGO }],
          subscription: { cycle: 'MONTHLY', nextDueDate: `${vence} 12:00:00` }
        };
        // já leva o que sabemos para a página; se o Asaas não aceitar pela metade, a pessoa digita tudo lá
        const k = await asaas('POST', '/checkouts', { ...pagina, customerData: { name: nome, cpfCnpj: doc, email: c.email, ...(tel && { phone: tel }) } })
          .catch(e => { if (!e.recusa) throw e; return asaas('POST', '/checkouts', pagina); });
        await grava({ checkout_ref: k.id });
        return { url: k.link || `https://${real() ? '' : 'sandbox.'}asaas.com/checkoutSession/show?id=${k.id}` };
      }
      const s = await asaas('POST', '/subscriptions', { customer: cus, billingType: 'PIX', value: valor, nextDueDate: vence, cycle: 'MONTHLY', description: texto, externalReference: neg, callback: { successUrl: `${site}?assinou=1#ajustes`, autoRedirect: true } });
      await grava({ assinatura_ref: s.id, cancelada: false });
      // às vezes o Asaas aceita o pedido de Pix e cria boleto calado: corrige e, se não houver como pagar por Pix, não cobra
      const desiste = async motivo => { console.error('asaas: Pix indisponível,', motivo); await asaas('DELETE', `/subscriptions/${s.id}`); await grava({ assinatura_ref: null, cancelada: true }); throw new Aviso(SEM_PIX); };
      if (s.billingType && s.billingType !== 'PIX') {
        const c2 = await asaas('PUT', `/subscriptions/${s.id}`, { billingType: 'PIX', updatePendingPayments: true }).catch(() => ({}));
        if (c2.billingType !== 'PIX') await desiste(`veio ${s.billingType}`);
      }
      const f = await faturaDe(s.id, 4);
      if (f && !await temPix(f.id, 3)) await desiste('sem código para pagar');
      return f ? { url: f.invoiceUrl } : { ok: true, espera: true };
    } finally { await grava({ solta: true }).catch(e => console.error(e.message)); }
  }
  async function trocar(b, c, neg) {
    const p = planoDe(c, b.plano), a = c.assinatura; cabe(p, c);
    if (!ativa(a)) throw new Aviso('Você ainda não tem uma assinatura. Escolha um plano para assinar.');
    if (a.plano_id === b.plano) return { ok: true };
    const r = await asaas('PUT', `/subscriptions/${a.assinatura_ref}`, { value: +p.preco, description: `Agendaí, plano ${p.nome}`, updatePendingPayments: true });
    if (r.some) throw new Aviso('Não encontramos a sua assinatura. Escolha o plano e assine de novo.');
    await rpc('assinatura_grava', { p_negocio: neg, p: { plano_id: b.plano, troca: true } });
    return { ok: true };
  }
  async function cancelar(c, neg) {
    const a = c.assinatura;
    if (a?.checkout_ref && !a.assinatura_ref) await asaas('POST', `/checkouts/${a.checkout_ref}/cancel`).catch(() => {});
    if (ativa(a)) await asaas('DELETE', `/subscriptions/${a.assinatura_ref}`);
    if (a) await rpc('assinatura_grava', { p_negocio: neg, p: { cancelada: true, checkout_ref: null } });
    return { ok: true };
  }

  return async function (req) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return resp({ erro: 'Use POST' }, 405);
    try {
      if (req.headers.get('asaas-access-token') != null) return await doAsaas(req);
      let b; try { b = await req.json(); } catch (_) { return resp({ erro: 'Pedido inválido' }, 400); }
      if (!UUID.test(String(b?.negocio || ''))) return resp({ erro: 'Pedido inválido' }, 400);
      const uid = await quem(req); if (!uid) return resp({ erro: 'Entre de novo na sua conta e tente outra vez.' }, 401);
      const c = await rpc('assinatura_contexto', { p_user: uid, p_negocio: b.negocio });
      if (!c) return resp({ erro: 'Só o administrador cuida da assinatura.' }, 403);
      if (b.acao === 'cancelar') return resp(await cancelar(c, b.negocio));   // cancelar funciona mesmo com a cobrança desligada
      if (!c.ligada) return resp({ erro: 'A assinatura ainda não está disponível.' });
      if (b.acao === 'assinar') return resp(await assinar(b, c, b.negocio));
      if (b.acao === 'trocar') return resp(await trocar(b, c, b.negocio));
      if (b.acao === 'fatura') {
        const a = c.assinatura, f = ativa(a) ? await faturaDe(a.assinatura_ref) : null;
        if (f && a.forma === 'pix' && !await temPix(f.id)) return resp({ erro: 'O pagamento por Pix não está disponível agora. Tente de novo mais tarde.' });
        return resp(f ? { url: f.invoiceUrl } : { erro: 'Não há nenhuma mensalidade em aberto.' });
      }
      return resp({ erro: 'Ação desconhecida' }, 400);
    } catch (e) {
      if (e instanceof Aviso) return resp({ erro: e.message });
      console.error(e.message);
      return resp({ erro: TENTE }, 502);
    }
  };
}
