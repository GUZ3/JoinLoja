// Integração com o Mercado Pago. Cada lojista usa a PRÓPRIA conta: o dinheiro cai direto nela.
//  • Pix  → pagamento transparente (QR Code + "copia e cola" na própria loja)
//  • Cartão / Boleto → Checkout Pro (o cliente vai ao Mercado Pago e volta para a loja)
// A confirmação vem de duas formas: webhook (se o site tiver endereço https público) e consulta
// periódica da tela de confirmação — por isso funciona até em localhost.
const pool = require('./db');
const { decifrar } = require('./crypto');
const { devolver } = require('./estoque');

const API = 'https://api.mercadopago.com';

async function chamar(token, metodo, caminho, corpo, cabecalhos = {}) {
  const res = await fetch(API + caminho, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...cabecalhos },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(dados.message || `Mercado Pago respondeu ${res.status}`);
    e.status = res.status;
    e.detalhe = dados;
    throw e;
  }
  return dados;
}

const tokenDaLoja = (L) => (L.mp_access_token ? decifrar(L.mp_access_token) : null);
const validar = (token) => chamar(token, 'GET', '/users/me');

// Cria a cobrança. Devolve { paymentId, gateway } — "gateway" é o que a vitrine mostra ao cliente.
async function cobrar({ L, codigo, total, entrega, pagamento, base }) {
  const token = tokenDaLoja(L);
  const https = /^https:\/\//.test(base);
  const notificacao = https ? `${base}/api/lojas/${L.slug}/mp/webhook` : undefined;
  const [primeiro, ...resto] = entrega.nome.trim().split(/\s+/);
  const sobrenome = resto.join(' ') || primeiro;

  if (pagamento === 'pix') {
    const p = await chamar(token, 'POST', '/v1/payments', {
      transaction_amount: total,
      description: `Pedido ${codigo} - ${L.nome}`.slice(0, 200),
      payment_method_id: 'pix',
      external_reference: codigo,
      notification_url: notificacao,
      payer: { email: entrega.email, first_name: primeiro, last_name: sobrenome },
    }, { 'X-Idempotency-Key': `pix-${L.id}-${codigo}` });
    const t = (p.point_of_interaction && p.point_of_interaction.transaction_data) || {};
    if (!t.qr_code) throw new Error('O Mercado Pago não devolveu o QR Code do Pix.');
    return { paymentId: String(p.id), gateway: { tipo: 'pix', qr_code: t.qr_code, qr_base64: t.qr_code_base64 || '' } };
  }

  // cartão e boleto: página de pagamento do Mercado Pago
  const voltar = `${base}/loja.html?loja=${encodeURIComponent(L.slug)}#/pedido-confirmado`;
  const excluidos = pagamento === 'cartao'
    ? [{ id: 'ticket' }, { id: 'bank_transfer' }, { id: 'atm' }]
    : [{ id: 'credit_card' }, { id: 'debit_card' }, { id: 'prepaid_card' }, { id: 'bank_transfer' }, { id: 'atm' }];
  const pref = await chamar(token, 'POST', '/checkout/preferences', {
    items: [{ id: codigo, title: `Pedido ${codigo} - ${L.nome}`.slice(0, 120), quantity: 1, currency_id: 'BRL', unit_price: total }],
    payer: { email: entrega.email, name: primeiro, surname: sobrenome },
    external_reference: codigo,
    back_urls: { success: voltar, pending: voltar, failure: voltar },
    ...(https ? { auto_return: 'approved', notification_url: notificacao } : {}),
    payment_methods: { excluded_payment_types: excluidos, installments: 12 },
    statement_descriptor: L.nome.slice(0, 22),
  });
  if (!pref.init_point) throw new Error('O Mercado Pago não devolveu o link de pagamento.');
  return { paymentId: null, gateway: { tipo: 'redirect', url: pref.init_point } };
}

const buscarPagamento = (token, id) => chamar(token, 'GET', `/v1/payments/${encodeURIComponent(id)}`);

// Acha o pagamento do pedido pelo código (external_reference). Prefere um aprovado; senão o mais recente.
async function consultar(token, codigo) {
  const r = await chamar(token, 'GET', `/v1/payments/search?external_reference=${encodeURIComponent(codigo)}&sort=date_created&criteria=desc&limit=10`);
  const lista = r.results || [];
  return lista.find((p) => p.status === 'approved') || lista[0] || null;
}

// Confirmações são consultadas na API, nunca aceitas diretamente do corpo do webhook.
async function aplicar(pedido, pag) {
  if (!pag) return pedido.status;
  if (pag.external_reference !== pedido.codigo || pag.currency_id !== 'BRL') throw new Error('Pagamento não corresponde ao pedido.');
  if (pag.status === 'approved' && (!['number', 'string'].includes(typeof pag.transaction_amount) || !Number.isFinite(Number(pag.transaction_amount)) || Number(pag.transaction_amount) <= 0)) {
    throw new Error('Pagamento aprovado sem valor válido.');
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[p]] = await conn.query('SELECT * FROM pedidos WHERE id = ? FOR UPDATE', [pedido.id]);
    if (!p) throw new Error('Pedido não encontrado.');
    // Um pagamento recusado de outra tentativa não pode desfazer a aprovação já recebida.
    if (p.mp_payment_id && String(p.mp_payment_id) !== String(pag.id) && p.status !== 'novo') {
      if (pag.status === 'approved') await conn.query('UPDATE pedidos SET alerta_pagamento = ? WHERE id = ?', ['Outro pagamento aprovado para este pedido. Confira possível duplicidade no Mercado Pago.', p.id]);
      await conn.commit();
      return p.status;
    }
    // Uma notificação antiga de aprovação não desfaz um estorno/contestação.
    if (['refunded', 'charged_back'].includes(p.mp_status) && pag.status === 'approved') {
      await conn.commit(); return p.status;
    }
    if (p.mp_status === 'approved' && !['approved', 'refunded', 'charged_back'].includes(pag.status)) {
      await conn.commit(); return p.status;
    }
    let status = p.status;
    let alerta = p.alerta_pagamento;
    if (pag.status === 'approved') {
      if (Number(pag.transaction_amount) + 0.001 < Number(p.total)) {
        alerta = 'Pagamento aprovado com valor inferior ao pedido. Confira no Mercado Pago.';
      } else if (Number(pag.transaction_amount_refunded || 0) > 0) {
        alerta = 'Pagamento parcialmente estornado. Confira o valor no Mercado Pago.';
      } else if (p.status === 'cancelado') {
        alerta = 'Pagamento recebido após o cancelamento. Confira o estoque e providencie atendimento ou estorno no Mercado Pago.';
      } else if (p.status === 'novo') status = 'pago';
    } else if (['refunded', 'charged_back'].includes(pag.status)) {
      alerta = pag.status === 'refunded' ? 'Pagamento estornado no Mercado Pago.' : 'Pagamento contestado. Confira no Mercado Pago antes de enviar.';
      if (pag.status === 'refunded') {
        if (['novo', 'pago'].includes(p.status)) await devolver(conn, p);
        status = 'cancelado';
      }
    } else if (pag.payment_method_id === 'pix' && ['cancelled', 'expired'].includes(pag.status) && p.status === 'novo') {
      await devolver(conn, p);
      status = 'cancelado';
    }
    await conn.query('UPDATE pedidos SET status = ?, mp_payment_id = ?, mp_status = ?, alerta_pagamento = ? WHERE id = ?',
      [status, String(pag.id), pag.status, alerta || null, p.id]);
    await conn.commit();
    return status;
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

module.exports = { tokenDaLoja, validar, cobrar, consultar, buscarPagamento, aplicar };
