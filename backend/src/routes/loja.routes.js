// API PÚBLICA das vitrines. Cada loja é acessada pelo seu "slug": /api/lojas/cafe-da-ponte/...
const express = require('express');
const crypto = require('node:crypto');
const pool = require('../db');
const { exigirCliente, clienteOpcional } = require('../middlewares/auth');
const limites = require('../middlewares/limites');
const { httpError, asyncHandler, emailValido, texto, gerarCodigoPedido, inserirPedido, centavos, objeto } = require('../utils');
const { PAGAMENTOS_VITRINE, UFS } = require('../constantes');
const env = require('../config/env');
const mp = require('../mercadopago');
const { opcoesDoProduto, modelosDoProduto } = require('../variacoes');
const variantes = require('../variantes');

const router = express.Router();

// GET /api/lojas  — lista das lojas da plataforma (vitrine na landing page)
router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT s.nome, s.slug, s.descricao, s.cor, s.logo_url, s.favicon_url, s.cidade,
            (SELECT COUNT(*) FROM produtos p WHERE p.loja_id = s.id AND p.ativo = 1) AS produtos
       FROM lojas s JOIN lojistas l ON l.id=s.lojista_id WHERE s.ativa=1 AND l.ativo=1 ORDER BY s.id`);
  res.json(rows);
}));

// Tudo abaixo vale para UMA loja: /api/lojas/:slug/...
const loja = express.Router({ mergeParams: true });
router.use('/:slug', loja);

// Antes de qualquer rota, acha a loja pelo slug (e dá 404 se não existir).
loja.use(asyncHandler(async (req, res, next) => {
  if (!/^[a-z0-9-]{1,80}$/.test(req.params.slug)) throw httpError(404, 'Loja não encontrada.');
  const [rows] = await pool.query('SELECT s.*,l.ativo AS lojista_ativo FROM lojas s JOIN lojistas l ON l.id=s.lojista_id WHERE s.slug = ?', [req.params.slug]);
  if (!rows.length) throw httpError(404, 'Loja não encontrada.');
  // Permite acompanhar cobranças já criadas e receber o webhook, mesmo com a vitrine suspensa.
  if ((!rows[0].ativa || !rows[0].lojista_ativo) && req.path!=='/mp/webhook' && !/^\/pedidos\/[^/]+\/status$/.test(req.path)) throw httpError(403,'Esta loja está temporariamente indisponível.');
  req.loja = rows[0];
  next();
}));

// ---------- catálogo: a vitrine carrega tudo isso de uma vez ----------
loja.get('/catalogo', asyncHandler(async (req, res) => {
  const L = req.loja;
  const [cats] = await pool.query('SELECT * FROM categorias WHERE loja_id = ? ORDER BY nome', [L.id]);
  const porId = new Map(cats.map((c) => [c.id, c]));

  const categorias = cats.filter((c) => !c.parent_id).map((c) => ({
    slug: c.slug, name: c.nome, icon: c.icone, color: c.cor, image: c.imagem_url,
    subcategories: cats.filter((s) => s.parent_id === c.id).map((s) => ({ slug: s.slug, name: s.nome, image: s.imagem_url })),
  }));

  const [prods] = await pool.query(
    `SELECT p.*, COALESCE((SELECT SUM(i.quantidade) FROM pedido_itens i JOIN pedidos pe ON pe.id = i.pedido_id WHERE i.produto_id = p.id AND pe.status IN ('pago','enviado','entregue') AND COALESCE(pe.mp_status, '') NOT IN ('refunded','charged_back') AND pe.alerta_pagamento IS NULL), 0) AS vendidos
       FROM produtos p WHERE p.loja_id = ? AND p.ativo = 1 ORDER BY p.id DESC`, [L.id]);
  const [fotos] = prods.length
    ? await pool.query('SELECT produto_id, url FROM produto_imagens WHERE produto_id IN (?) ORDER BY ordem, id', [prods.map((p) => p.id)])
    : [[]];
  const [banners] = await pool.query('SELECT imagem_url AS image, titulo AS title, link FROM banners WHERE loja_id = ? ORDER BY ordem, id', [L.id]);

  await variantes.carregar(pool, prods);
  const produtos = prods.map((p) => {
    const cat = porId.get(p.categoria_id);
    const pai = cat && cat.parent_id ? porId.get(cat.parent_id) : cat;
    const antigo = p.preco_antigo && p.preco_antigo > p.preco ? p.preco_antigo : null;
    const images = fotos.filter((f) => f.produto_id === p.id).map((f) => f.url);
    if (!images.length && p.imagem_url) images.push(p.imagem_url);
    return {
      id: p.id, name: p.nome, description: p.descricao || '',
      price: p.preco, old: antigo, off: antigo ? Math.round((1 - p.preco / antigo) * 100) : 0,
      stock: p.estoque, icon: p.icone, image: images[0] || null, images,
      models: modelosDoProduto(p), optionGroups: opcoesDoProduto(p),
      hasVariants: Boolean(p.variacoes_ativas),
      variants: p.variacoes_ativas ? p.variantes.filter(v=>v.ativo).map(v=>({id:v.id,model:v.modelo,price:v.preco,old:v.preco_antigo,stock:v.estoque,sku:v.sku,image:v.imagem_url})) : [],
      priceVaries: p.variacoes_ativas ? new Set(p.variantes.filter(v=>v.ativo && v.estoque>0).map(v=>v.preco)).size>1 : false,
      category: pai ? pai.slug : '', subcategory: cat && cat.parent_id ? cat.slug : '',
      sold: Number(p.vendidos),
    };
  });

  res.json({
    loja: {
      nome: L.nome, slug: L.slug, descricao: L.descricao, cor: L.cor, logo_url: L.logo_url,
      whatsapp: L.whatsapp, cidade: L.cidade, frete_padrao: L.frete_padrao, frete_gratis_acima: L.frete_gratis_acima,
      sobre: L.sobre, politica_trocas: L.politica_trocas, favicon_url: L.favicon_url, pagamento_online: !!L.mp_access_token,
      reserva_horas: env.reservaHoras,
    },
    banners, categorias, produtos,
  });
}));

loja.use('/clientes', require('./clientes.routes'));

loja.get('/meus-pedidos', exigirCliente, asyncHandler(async (req, res) => {
  const [pedidos] = await pool.query('SELECT id, codigo, total, status, mp_status, alerta_pagamento, criado_em FROM pedidos WHERE loja_id = ? AND cliente_id = ? ORDER BY id DESC', [req.loja.id, req.clienteId]);
  if (pedidos.length) {
    const [itens] = await pool.query('SELECT pedido_id, nome, modelo, quantidade FROM pedido_itens WHERE pedido_id IN (?)', [pedidos.map((p) => p.id)]);
    pedidos.forEach((p) => { p.itens = itens.filter((i) => i.pedido_id === p.id); });
  }
  res.json(pedidos);
}));

// ---------- criar pedido ----------
// IMPORTANTE: o navegador manda só "qual produto e quantas unidades". Preço e frete são
// calculados AQUI, no servidor — nunca confie em preço que vem do navegador.
loja.post('/pedidos', limites.pedidos, clienteOpcional, asyncHandler(async (req, res) => {
  const L = req.loja;
  const itens = Array.isArray(req.body.itens) ? req.body.itens : [];
  const e = req.body.entrega || {};
  const pagamento = String(req.body.pagamento || '');

  if (!itens.length) throw httpError(400, 'Seu carrinho está vazio.');
  if (itens.length>50) throw httpError(400, 'No máximo 50 itens por pedido.');
  if (itens.some(i => !objeto(i))) throw httpError(400, 'Itens do carrinho inválidos.');
  if (!PAGAMENTOS_VITRINE.includes(pagamento)) throw httpError(400, 'Escolha uma forma de pagamento.');
  const entrega = {
    nome: texto(e.nome, 120), email: String(e.email || '').trim().toLowerCase(), telefone: texto(e.telefone, 30),
    endereco: texto(e.endereco, 255), cidade: texto(e.cidade, 80), estado: texto(e.estado, 2).toUpperCase(), cep: texto(e.cep, 12),
  };
  if (!entrega.nome || !entrega.email || !entrega.endereco || !entrega.cidade || !entrega.estado || !entrega.cep) throw httpError(400, 'Preencha os dados obrigatórios de entrega.');
  if (!emailValido(entrega.email)) throw httpError(400, 'Email inválido.');
  if (!/^\d{5}-?\d{3}$/.test(entrega.cep)) throw httpError(400, 'CEP inválido. Use o formato 00000-000.');
  if (!UFS.includes(entrega.estado)) throw httpError(400, 'Estado (UF) inválido.');

  const linhas = itens.map((i) => ({ produtoId: Number(i.produtoId), modelo: texto(i.modelo, 255), qtd: Number(i.quantidade),precoEsperado:i.precoEsperado }));
  if (linhas.some((l) => !Number.isInteger(l.produtoId) || !Number.isInteger(l.qtd) || l.qtd < 1 || l.qtd > 99)) {
    throw httpError(400, 'Itens do carrinho inválidos.');
  }
  const chave = req.body.chaveCheckout;
  if (chave !== undefined && (typeof chave !== 'string' || !/^[a-f0-9]{32}$/.test(chave))) {
    throw httpError(400, 'Identificador de checkout inválido.');
  }
  if (chave && req.headers.authorization && !req.contaCliente) throw httpError(401, 'Entre novamente para conferir o pedido.');

  let pedidoId;
  let liberada = false; // true depois do commit: a conexão já voltou para o pool
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (chave) {
      const resumo = crypto.createHash('sha256').update(JSON.stringify([
        req.contaCliente?.email ?? null, entrega, pagamento, linhas, req.body.freteEsperado
      ])).digest('hex');
      // A chave única serializa inclusive duas requisições que chegam antes da baixa do estoque.
      await conn.execute(`INSERT INTO tentativas_checkout (loja_id,chave,resumo) VALUES (?,?,?)
        ON DUPLICATE KEY UPDATE chave=VALUES(chave)`, [L.id, chave, resumo]);
      const [[anterior]] = await conn.execute(`SELECT resumo,resposta,
        cobranca_pendente_em > DATE_SUB(NOW(), INTERVAL 1 MINUTE) AS processando
        FROM tentativas_checkout WHERE loja_id=? AND chave=? FOR UPDATE`, [L.id, chave]);
      if (anterior.resumo !== resumo) throw httpError(409, 'Esta tentativa pertence a outro checkout.');
      if (anterior.processando) throw httpError(503, 'O pagamento ainda está sendo preparado. Confira o pedido novamente em instantes.');
      if (anterior.resposta) {
        await conn.commit();
        return res.status(200).json(comInstrucaoPix(JSON.parse(anterior.resposta), L));
      }
    }

    // "FOR UPDATE" trava essas linhas até o fim: duas pessoas comprando a última unidade ao mesmo tempo não passam as duas.
    const ids = [...new Set(linhas.map((l) => l.produtoId))];
    const [prods] = await conn.query('SELECT * FROM produtos WHERE id IN (?) AND loja_id = ? AND ativo = 1 ORDER BY id FOR UPDATE', [ids, L.id]);
    const mapa = new Map(prods.map((p) => [p.id, p]));
    await variantes.carregar(conn, prods);
    const reservas = new Map();

    let subtotal = 0;
    const itensPedido = linhas.map((l) => {
      const p = mapa.get(l.produtoId);
      if (!p) throw httpError(400, 'Um dos produtos não está mais disponível.');
      const modelos = modelosDoProduto(p);
      if (!modelos.includes(l.modelo)) throw httpError(400, `Modelo inválido para "${p.nome}".`);
      const variacao = variantes.escolher(p, l.modelo);
      variantes.reservar(reservas,p,variacao,l.qtd);
      const preco=variacao?variacao.preco:p.preco;
      if (l.precoEsperado!==undefined && (!Number.isFinite(Number(l.precoEsperado)) || Math.round(Number(l.precoEsperado)*100)!==Math.round(preco*100))) throw httpError(409, 'Um preço mudou. Atualize o carrinho e confira os valores antes de finalizar.');
      subtotal += Math.round(preco*100) * l.qtd;
      return { produto_id: p.id, nome: p.nome, modelo: l.modelo, preco, quantidade: l.qtd, variacao_id:variacao?.id || null,sku:variacao?.sku || null };
    });

    await variantes.baixar(conn, reservas);

    subtotal = centavos(subtotal / 100);
    const frete = subtotal >= L.frete_gratis_acima ? 0 : L.frete_padrao;
    if (req.body.freteEsperado !== undefined && (!Number.isFinite(Number(req.body.freteEsperado)) || Math.round(Number(req.body.freteEsperado) * 100) !== Math.round(frete * 100))) {
      throw httpError(409, 'O frete mudou. Confira os valores atualizados antes de finalizar novamente.');
    }
    const total = centavos(subtotal + frete);
    if (total>99999999.99) throw httpError(400, 'O valor do pedido excede o limite permitido.');
    let codigo = gerarCodigoPedido();

    let clienteId = req.contaCliente?.perfilId ?? null;
    if (req.contaCliente && !clienteId) {
      const {nome,email} = req.contaCliente;
      const [perfil] = await conn.execute("INSERT INTO clientes (loja_id,nome,email,senha_hash,email_confirmado) VALUES (?,?,?,'!',1) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)",[L.id,nome,email]);
      clienteId = perfil.insertId;
    }
    const valoresPedido = [L.id, clienteId, codigo, subtotal, frete, total, pagamento, entrega.nome, entrega.email, entrega.telefone, entrega.endereco, entrega.cidade, entrega.estado, entrega.cep];
    const [r] = await inserirPedido(conn,
      `INSERT INTO pedidos (loja_id, cliente_id, codigo, subtotal, frete, total, forma_pagamento, nome_cliente, email_cliente, telefone, endereco, cidade, estado, cep, canal, metodo_entrega)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'loja_virtual','entrega')`,
      valoresPedido, 2);
    codigo = valoresPedido[2];
    await conn.query("UPDATE pedidos SET expira_em = DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE id = ?", [env.reservaHoras, r.insertId]);

    pedidoId = r.insertId;
    for (const i of itensPedido) {
      await conn.query('INSERT INTO pedido_itens (pedido_id, produto_id, nome, modelo, preco, quantidade, variacao_id,sku) VALUES (?,?,?,?,?,?,?,?)',
        [r.insertId, i.produto_id, i.nome, i.modelo, i.preco, i.quantidade, i.variacao_id,i.sku]);
    }

    const resposta = { codigo, subtotal, frete, total, pagamento, gateway: L.mp_access_token ? {tipo:'erro'} : null };
    if (chave) {
      await conn.execute(`UPDATE tentativas_checkout SET pedido_id=?, resposta=?,
        cobranca_pendente_em=IF(?,NOW(),NULL) WHERE loja_id=? AND chave=?`,
        [pedidoId, JSON.stringify(resposta), Boolean(L.mp_access_token), L.id, chave]);
    }
    await conn.commit();
    conn.release();
    liberada = true;

    // Se a resposta falhar, a cobrança pode ter sido criada no gateway.
    // Preserva o pedido e pede conferência antes de orientar outro pagamento.
    let gateway = null;
    if (L.mp_access_token) {
      try {
        const base = env.urlBase();
        const c = await mp.cobrar({ L, codigo, total, entrega, pagamento, base });
        gateway = c.gateway;
        if (c.paymentId) await pool.query('UPDATE pedidos SET mp_payment_id = ? WHERE id = ?', [c.paymentId, pedidoId]);
      } catch (e) {
        console.error('[mercadopago] cobrança sem confirmação para o pedido', codigo, '-', e.code || e.status || 'falha de comunicação');
        gateway = { tipo: 'erro' };
      }
    }
    resposta.gateway = gateway;
    if (chave && L.mp_access_token) {
      await pool.execute('UPDATE tentativas_checkout SET resposta=?, cobranca_pendente_em=NULL WHERE loja_id=? AND chave=?',
        [JSON.stringify(resposta), L.id, chave]);
    }
    return res.status(201).json(comInstrucaoPix(resposta, L));
  } catch (err) {
    if (!liberada) await conn.rollback();
    throw err;
  } finally {
    if (!liberada) conn.release();
  }
}));

// ---------- Mercado Pago: a tela de confirmação pergunta aqui se o pedido já foi pago ----------
// A chave do lojista só acompanha um pedido Pix manual, inclusive ao retomá-lo.
function comInstrucaoPix(pedido, loja) {
  if (pedido.pagamento === 'pix' && !pedido.gateway && loja.chave_pix) return { ...pedido, chave_pix: loja.chave_pix };
  return pedido;
}

const ultimaConsulta = new Map();
loja.post('/pedidos/:codigo/status', asyncHandler(async (req, res) => {
  const codigo = String(req.params.codigo).toUpperCase();
  const email = texto(req.body.email, 160).toLowerCase();
  if (!/^JL-[0-9A-F]{6}(?:[0-9A-F]{10})?$/.test(codigo) || !email) throw httpError(404, 'Pedido não encontrado.');
  const [[p]] = await pool.query('SELECT * FROM pedidos WHERE codigo = ? AND loja_id = ? AND BINARY LOWER(email_cliente) = BINARY ?', [codigo, req.loja.id, email]);
  if (!p) throw httpError(404, 'Pedido não encontrado.');
  let status = p.status;
  if (status === 'novo' && req.loja.mp_access_token && Date.now() - (ultimaConsulta.get(codigo) || 0) > 4000) {
    if (ultimaConsulta.size > 2000) ultimaConsulta.clear();
    ultimaConsulta.set(codigo, Date.now());
    try {
      const pag = await mp.consultar(mp.tokenDaLoja(req.loja), codigo);
      status = await mp.aplicar(p, pag);
    } catch (e) { console.error('[mercadopago] consulta do pedido', codigo, '-', e.message); }
  }
  const [[atual]] = await pool.query('SELECT mp_status, alerta_pagamento FROM pedidos WHERE id = ?', [p.id]);
  res.json({ status, mp_status: atual.mp_status, alerta_pagamento: atual.alerta_pagamento });
}));

// Aviso automático do Mercado Pago (só chega se o site tiver endereço https público).
// O corpo do aviso NÃO é confiável: só usamos o id e confirmamos direto na API do Mercado Pago.
loja.post('/mp/webhook', asyncHandler(async (req, res) => {
  const tipo = req.query.type || req.query.topic || (req.body && req.body.type);
  const id = req.query['data.id'] || req.query.id || (req.body && req.body.data && req.body.data.id);
  if (!id || !/^\d{1,20}$/.test(String(id)) || (tipo && tipo !== 'payment') || !req.loja.mp_access_token) return res.sendStatus(200);
  const pag = await mp.buscarPagamento(mp.tokenDaLoja(req.loja), id);
  if (!/^JL-[0-9A-F]{6}(?:[0-9A-F]{10})?$/.test(pag.external_reference || '')) return res.sendStatus(200);
  const [[pedido]] = await pool.query('SELECT * FROM pedidos WHERE codigo = ? AND loja_id = ?', [pag.external_reference, req.loja.id]);
  if (pedido) await mp.aplicar(pedido, pag);
  res.sendStatus(200);
}));

module.exports = router;
