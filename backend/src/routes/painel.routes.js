// API do PAINEL do lojista. Tudo aqui exige login de lojista e só enxerga os dados da PRÓPRIA loja
// (todo SQL filtra por req.loja.id — é isso que impede uma loja de ver a outra).
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { exigirLojista } = require('../middlewares/auth');
const limites = require('../middlewares/limites');
const { receberImagem, validarUrlImagem, validarListaImagens, apagarImagem, apagarRemovidas } = require('../middlewares/upload');
const { httpError, asyncHandler, slugify, texto, corValida, emailValido, validarSenha, gerarCodigoPedido, inserirPedido, dataVenda, centavos, valorMonetario, objeto } = require('../utils');
const { devolver } = require('../estoque');
const env = require('../config/env');
const { STATUS, CANAIS, PAGAMENTOS, ENTREGAS, LINK_INTERNO, UFS } = require('../constantes');

const mp = require('../mercadopago');
const { cifrar } = require('../crypto');
const { validarOpcoes, opcoesDoProduto, modelosDoProduto } = require('../variacoes');
const variantes = require('../variantes');
const router = express.Router();
router.use(exigirLojista);
router.get('/minhas-lojas', asyncHandler(async (req,res) => {
  const [lojas] = await pool.execute('SELECT id,nome,slug FROM lojas WHERE lojista_id=? ORDER BY id',[req.lojista.id]);
  res.json(lojas);
}));
router.param('id', (req, res, next, valor) => {
  if (!/^\d+$/.test(valor) || !Number.isSafeInteger(Number(valor)) || Number(valor) < 1) return next(httpError(400, 'Identificador inválido.'));
  next();
});

const MAX_FOTOS_PRODUTO = 8;
const MAX_BANNERS = 8;

// Roda várias consultas numa transação: ou tudo dá certo, ou nada é gravado.
async function emTransacao(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const r = await fn(conn);
    await conn.commit();
    return r;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
const icone = (v, padrao) => (/^fa-[a-z0-9-]{1,40}$/.test(String(v || '')) ? v : padrao);

// ---------------- upload de imagem ----------------
// Devolve o endereço da foto salva; o formulário guarda esse endereço junto com o produto/loja.
router.post('/upload', limites.upload, receberImagem, (req, res) => res.status(201).json({ url: req.imagemUrl }));

// ---------------- resumo (tela inicial) ----------------
router.get('/resumo', asyncHandler(async (req, res) => {
  const id = req.loja.id;
  const [[prod]] = await pool.query('SELECT COUNT(*) AS total, SUM(estoque <= 3 AND ativo = 1) AS estoque_baixo FROM produtos WHERE loja_id = ?', [id]);
  const [[ped]] = await pool.query("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status IN ('pago','enviado','entregue') AND COALESCE(mp_status, '') NOT IN ('refunded','charged_back') AND alerta_pagamento IS NULL THEN total END),0) AS faturamento, SUM(status = 'novo') AS novos FROM pedidos WHERE loja_id = ?", [id]);
  const [[cli]] = await pool.query('SELECT COUNT(*) AS total FROM clientes WHERE loja_id = ?', [id]);
  const [recentes] = await pool.query('SELECT id, codigo, nome_cliente, total, status, criado_em FROM pedidos WHERE loja_id = ? ORDER BY id DESC LIMIT 5', [id]);
  const [maisVendidos] = await pool.query(
    `SELECT p.id, p.nome, p.preco, p.estoque, p.ativo, COALESCE(SUM(CASE WHEN pe.status IN ('pago','enviado','entregue') AND COALESCE(pe.mp_status, '') NOT IN ('refunded','charged_back') AND pe.alerta_pagamento IS NULL THEN i.quantidade ELSE 0 END), 0) AS vendidos
       FROM produtos p LEFT JOIN pedido_itens i ON i.produto_id = p.id LEFT JOIN pedidos pe ON pe.id = i.pedido_id
      WHERE p.loja_id = ? GROUP BY p.id ORDER BY vendidos DESC, p.id DESC LIMIT 5`, [id]);
  const [vendasMensais] = await pool.query(
    `SELECT DATE_FORMAT(criado_em, '%Y-%m') AS mes, SUM(total) AS total
       FROM pedidos WHERE loja_id = ? AND status IN ('pago','enviado','entregue') AND COALESCE(mp_status, '') NOT IN ('refunded','charged_back') AND alerta_pagamento IS NULL
        AND criado_em >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
      GROUP BY mes ORDER BY mes`, [id]);
  res.json({
    produtos: prod.total, estoqueBaixo: Number(prod.estoque_baixo || 0),
    pedidos: ped.total, pedidosNovos: Number(ped.novos || 0), faturamento: ped.faturamento,
    clientes: cli.total, pedidosRecentes: recentes, maisVendidos, vendasMensais,
  });
}));


// ---------------- loja (configurações) ----------------
router.get('/loja', (req, res) => {
  const { id, lojista_id, mp_access_token, ...loja } = req.loja; // eslint-disable-line no-unused-vars
  res.json({ ...loja, mp_conectado: !!mp_access_token }); // o token NUNCA sai do servidor
});

// ---------------- Mercado Pago (conta do lojista) ----------------
router.post('/loja/mercadopago', asyncHandler(async (req, res) => {
  const token = String(req.body.access_token || '').trim();
  if (!/^(APP_USR|TEST)-[A-Za-z0-9_-]{20,}$/.test(token)) throw httpError(400, 'Esse não parece um Access Token do Mercado Pago. Ele começa com APP_USR-.');
  let conta;
  try { conta = await mp.validar(token); } catch (e) {
    throw httpError(400, 'O Mercado Pago não aceitou esse token. Confira se copiou o Access Token completo (credenciais de produção).');
  }
  await pool.query('UPDATE lojas SET mp_access_token = ? WHERE id = ?', [cifrar(token), req.loja.id]);
  res.json({ ok: true, conta: conta.nickname || conta.email || '' });
}));

router.delete('/loja/mercadopago', asyncHandler(async (req, res) => {
  await pool.query('UPDATE lojas SET mp_access_token = NULL WHERE id = ?', [req.loja.id]);
  res.json({ ok: true });
}));

router.put('/loja', asyncHandler(async (req, res) => {
  const nome = texto(req.body.nome, 120);
  if (nome.length < 2) throw httpError(400, 'Informe o nome da loja.');
  const frete = valorMonetario(req.body.frete_padrao, 'Valor de frete inválido. Use até duas casas decimais.');
  const gratis = valorMonetario(req.body.frete_gratis_acima, 'Limite de frete grátis inválido. Use até duas casas decimais.');
  const logo = validarUrlImagem(req.body.logo_url, req.loja.id);
  const favicon = validarUrlImagem(req.body.favicon_url, req.loja.id);

  await pool.query(
    `UPDATE lojas SET nome=?, descricao=?, cor=?, logo_url=?, favicon_url=?, whatsapp=?, cidade=?, frete_padrao=?, frete_gratis_acima=?,
            sobre=?, politica_trocas=?, chave_pix=? WHERE id=?`,
    [nome, texto(req.body.descricao) || null, corValida(req.body.cor), logo, favicon,
      texto(req.body.whatsapp, 30) || null, texto(req.body.cidade, 80) || 'Joinville', frete, gratis,
      texto(req.body.sobre, 3000) || null, texto(req.body.politica_trocas, 3000) || null, texto(req.body.chave_pix, 120) || null, req.loja.id]);
  apagarRemovidas([req.loja.logo_url, req.loja.favicon_url], [logo, favicon], req.loja.id);
  res.json({ ok: true });
}));

// ---------------- banners (carrossel da página inicial) ----------------
router.get('/banners', asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT id, imagem_url, titulo, link FROM banners WHERE loja_id = ? ORDER BY ordem, id', [req.loja.id]);
  res.json(rows);
}));

// Recebe a lista inteira, já na ordem da tela, e substitui a anterior.
router.put('/banners', asyncHandler(async (req, res) => {
  const lista = req.body.banners;
  if (!Array.isArray(lista) || lista.some(b => !objeto(b))) throw httpError(400, 'Lista de banners inválida.');
  if (lista.length > MAX_BANNERS) throw httpError(400, `No máximo ${MAX_BANNERS} banners.`);
  const banners = lista.map((b) => {
    const imagem = validarUrlImagem(b.imagem_url, req.loja.id);
    if (!imagem) throw httpError(400, 'Todo banner precisa de uma imagem.');
    const link = texto(b.link, 255);
    if (link && !LINK_INTERNO.test(link)) throw httpError(400, 'Link de banner inválido.');
    return [imagem, texto(b.titulo, 120) || null, link || null];
  });

  const [antes] = await pool.query('SELECT imagem_url FROM banners WHERE loja_id = ?', [req.loja.id]);
  await emTransacao(async (conn) => {
    await conn.query('DELETE FROM banners WHERE loja_id = ?', [req.loja.id]);
    for (const [i, [imagem, titulo, link]] of banners.entries()) {
      await conn.query('INSERT INTO banners (loja_id, imagem_url, titulo, link, ordem) VALUES (?,?,?,?,?)', [req.loja.id, imagem, titulo, link, i]);
    }
  });
  apagarRemovidas(antes.map((b) => b.imagem_url), banners.map((b) => b[0]), req.loja.id);
  res.json({ ok: true });
}));

// ---------------- categorias ----------------
router.get('/categorias', asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT id, parent_id, nome, slug, icone, cor, imagem_url FROM categorias WHERE loja_id = ? ORDER BY parent_id IS NOT NULL, nome', [req.loja.id]);
  res.json(rows);
}));

async function lerCategoria(req) {
  const nome = texto(req.body.nome, 80);
  if (!nome) throw httpError(400, 'Informe o nome da categoria.');
  let parentId = req.body.parent_id ? Number(req.body.parent_id) : null;
  if (parentId) {
    const [p] = await pool.query('SELECT id, parent_id FROM categorias WHERE id = ? AND loja_id = ?', [parentId, req.loja.id]);
    if (!p.length || p[0].parent_id) throw httpError(400, 'Categoria pai inválida.');
  } else parentId = null;
  return { nome, parentId, icone: icone(req.body.icone, 'fa-tag'), cor: corValida(req.body.cor), imagem: validarUrlImagem(req.body.imagem_url, req.loja.id) };
}

async function slugCategoria(lojaId, nome, ignorarId = 0) {
  const raiz = slugify(nome) || 'categoria';
  let slug = raiz;
  for (let n = 2; ; n++) {
    const [r] = await pool.query('SELECT id FROM categorias WHERE loja_id = ? AND slug = ? AND id <> ?', [lojaId, slug, ignorarId]);
    if (!r.length) return slug;
    slug = `${raiz}-${n}`;
  }
}

router.post('/categorias', asyncHandler(async (req, res) => {
  const c = await lerCategoria(req);
  const slug = await slugCategoria(req.loja.id, c.nome);
  const [r] = await pool.query('INSERT INTO categorias (loja_id, parent_id, nome, slug, icone, cor, imagem_url) VALUES (?,?,?,?,?,?,?)',
    [req.loja.id, c.parentId, c.nome, slug, c.icone, c.cor, c.imagem]);
  res.status(201).json({ id: r.insertId });
}));

router.put('/categorias/:id', asyncHandler(async (req, res) => {
  const c = await lerCategoria(req);
  const id = Number(req.params.id);
  if (c.parentId === id) throw httpError(400, 'Uma categoria não pode ser filha dela mesma.');
  const [[atual]] = await pool.query('SELECT imagem_url FROM categorias WHERE id = ? AND loja_id = ?', [id, req.loja.id]);
  if (!atual) throw httpError(404, 'Categoria não encontrada.');
  // uma categoria que já tem subcategorias não pode virar subcategoria (o menu só tem 2 níveis)
  if (c.parentId) {
    const [[filhas]] = await pool.query('SELECT COUNT(*) AS n FROM categorias WHERE parent_id = ? AND loja_id = ?', [id, req.loja.id]);
    if (filhas.n) throw httpError(400, 'Esta categoria tem subcategorias, então não pode ficar dentro de outra.');
  }
  const slug = await slugCategoria(req.loja.id, c.nome, id);
  await pool.query('UPDATE categorias SET parent_id=?, nome=?, slug=?, icone=?, cor=?, imagem_url=? WHERE id=? AND loja_id=?',
    [c.parentId, c.nome, slug, c.icone, c.cor, c.imagem, id, req.loja.id]);
  apagarRemovidas([atual.imagem_url], [c.imagem], req.loja.id);
  res.json({ ok: true });
}));

router.delete('/categorias/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  // fotos da categoria e das subcategorias dela (que somem junto, ON DELETE CASCADE)
  const [fotos] = await pool.query('SELECT imagem_url FROM categorias WHERE (id = ? OR parent_id = ?) AND loja_id = ?', [id, id, req.loja.id]);
  const [r] = await pool.query('DELETE FROM categorias WHERE id = ? AND loja_id = ?', [id, req.loja.id]);
  if (!r.affectedRows) throw httpError(404, 'Categoria não encontrada.');
  fotos.forEach((f) => apagarImagem(f.imagem_url, req.loja.id));
  res.json({ ok: true }); // produtos dessa categoria ficam "sem categoria" (ON DELETE SET NULL)
}));

// ---------------- produtos ----------------
router.get('/produtos', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.*, c.nome AS categoria_nome FROM produtos p
       LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE p.loja_id = ? ORDER BY p.id DESC`, [req.loja.id]);
  if (rows.length) {
    const [fotos] = await pool.query('SELECT produto_id, url FROM produto_imagens WHERE produto_id IN (?) ORDER BY ordem, id', [rows.map((p) => p.id)]);
    rows.forEach((p) => {
      p.imagens = fotos.filter((f) => f.produto_id === p.id).map((f) => f.url);
      if (!p.imagens.length && p.imagem_url) p.imagens = [p.imagem_url];
    });
  }
  await variantes.carregar(pool, rows);
  rows.forEach(p => { p.opcoes = opcoesDoProduto(p); p.modelos_lista = modelosDoProduto(p); });
  res.json(rows);
}));

const fotosDoProduto = async (conn, id) => (await conn.query('SELECT url FROM produto_imagens WHERE produto_id = ?', [id]))[0].map((f) => f.url);

async function gravarFotos(conn, produtoId, urls) {
  await conn.query('DELETE FROM produto_imagens WHERE produto_id = ?', [produtoId]);
  for (const [i, url] of urls.entries()) {
    await conn.query('INSERT INTO produto_imagens (produto_id, url, ordem) VALUES (?,?,?)', [produtoId, url, i]);
  }
}

async function lerProduto(req) {
  const b = req.body;
  const nome = texto(b.nome, 160);
  const preco = valorMonetario(b.preco, 'Preço inválido. Use um valor positivo com até duas casas decimais.', { min: 0.01, max: 9999999.99 });
  const antigo = b.preco_antigo === '' || b.preco_antigo == null ? null : valorMonetario(b.preco_antigo, 'Preço antigo inválido.', { min: 0.01, max: 9999999.99 });
  const estoque = Number(b.estoque);
  if (!nome) throw httpError(400, 'Informe o nome do produto.');
  if (!Number.isSafeInteger(estoque) || estoque < 0 || estoque>2000000000) throw httpError(400, 'O estoque precisa ser um número inteiro de 0 a 2 bilhões.');

  let categoriaId = b.categoria_id ? Number(b.categoria_id) : null;
  if (categoriaId) {
    const [c] = await pool.query('SELECT id FROM categorias WHERE id = ? AND loja_id = ?', [categoriaId, req.loja.id]);
    if (!c.length) throw httpError(400, 'Categoria inválida.');
  } else categoriaId = null;

  let opcoes;
  if (b.opcoes !== undefined) opcoes = validarOpcoes(b.opcoes);
  else if (req.params.id) {
    const [[atual]] = await pool.query('SELECT opcoes_json FROM produtos WHERE id = ? AND loja_id = ?', [Number(req.params.id), req.loja.id]);
    opcoes = atual ? opcoesDoProduto(atual) : [];
  } else opcoes = [];
  const modelos = opcoes.length ? 'Único' : texto(b.modelos, 255).split(',').map((m) => m.trim()).filter(Boolean).join(',') || 'Único';
  // Galeria: "imagens" é a lista na ordem da tela (a 1ª é a principal). "imagem_url" sozinho ainda é aceito.
  const imagens = Array.isArray(b.imagens) ? validarListaImagens(b.imagens, req.loja.id, MAX_FOTOS_PRODUTO)
    : [validarUrlImagem(b.imagem_url, req.loja.id)].filter(Boolean);
  for (const grupo of opcoes) {
    for (const url of Object.values(grupo.imagens || {})) {
      validarUrlImagem(url, req.loja.id);
      if (!imagens.includes(url)) throw httpError(400, 'A foto da opção precisa estar na galeria do produto. Remova a associação antes de excluir essa foto.');
    }
  }
  // "ativo" agora quer dizer só "aparece na loja". Disponível/esgotado sai do estoque, sozinho.
  const campos = [categoriaId, nome, texto(b.descricao, 5000) || null, preco, antigo, estoque,
    icone(b.icone, 'fa-box'), imagens[0] || null, modelos, opcoes.length ? JSON.stringify(opcoes) : null, b.ativo === false || b.ativo === 0 ? 0 : 1];
  const lista = b.variantes === undefined ? undefined : variantes.validarVariantes(b.variantes, {opcoes_json:opcoes,modelos}, imagens);
  return { campos, imagens, lista };
}

router.post('/produtos', asyncHandler(async (req, res) => {
  const { campos, imagens, lista } = await lerProduto(req);
  const id = await emTransacao(async (conn) => {
    const [r] = await conn.query(
      `INSERT INTO produtos (loja_id, categoria_id, nome, descricao, preco, preco_antigo, estoque, icone, imagem_url, modelos, opcoes_json, ativo)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [req.loja.id, ...campos]);
    await gravarFotos(conn, r.insertId, imagens);
    await variantes.gravar(conn, r.insertId, lista);
    return r.insertId;
  });
  res.status(201).json({ id });
}));

router.put('/produtos/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { campos, imagens, lista } = await lerProduto(req);
  const antes = await emTransacao(async (conn) => {
    const [[atual]] = await conn.query('SELECT * FROM produtos WHERE id=? AND loja_id=? FOR UPDATE',[id,req.loja.id]);
    if (!atual) throw httpError(404, 'Produto não encontrado.');
    if (req.body.versao!==undefined && (!Number.isInteger(req.body.versao) || req.body.versao!==atual.versao)) throw httpError(409, 'Este produto mudou desde que você abriu a edição (por exemplo, uma venda alterou o estoque). Reabra o cadastro antes de salvar para não sobrescrever o saldo atual.');
    if (atual.variacoes_ativas && lista === undefined) throw httpError(409, 'Atualize o painel para editar este produto com suas variações. Recarregue com Ctrl+F5.');
    const [r] = await conn.query(
      `UPDATE produtos SET categoria_id=?, nome=?, descricao=?, preco=?, preco_antigo=?, estoque=?, icone=?, imagem_url=?, modelos=?, opcoes_json=?, ativo=?, versao=versao+1
        WHERE id=? AND loja_id=?`, [...campos, id, req.loja.id]);
    if (!r.affectedRows) throw httpError(404, 'Produto não encontrado.');
    const fotosAntes = await fotosDoProduto(conn, id);
    await gravarFotos(conn, id, imagens);
    await variantes.gravar(conn, id, lista);
    return fotosAntes;
  });
  apagarRemovidas(antes, imagens, req.loja.id);
  res.json({ ok: true });
}));

router.delete('/produtos/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const [[p]] = await pool.query('SELECT imagem_url FROM produtos WHERE id = ? AND loja_id = ?', [id, req.loja.id]);
  if (!p) throw httpError(404, 'Produto não encontrado.');
  const fotos = await fotosDoProduto(pool, id);
  await pool.query('DELETE FROM produtos WHERE id = ? AND loja_id = ?', [id, req.loja.id]);
  [...new Set([p.imagem_url, ...fotos])].forEach((u) => apagarImagem(u, req.loja.id));
  res.json({ ok: true });
}));

// ---------------- pedidos ----------------
router.get('/pedidos', asyncHandler(async (req, res) => {
  const [pedidos] = await pool.query('SELECT * FROM pedidos WHERE loja_id = ? ORDER BY id DESC LIMIT 200', [req.loja.id]);
  if (pedidos.length) {
    const [itens] = await pool.query('SELECT * FROM pedido_itens WHERE pedido_id IN (?)', [pedidos.map((p) => p.id)]);
    pedidos.forEach((p) => { p.itens = itens.filter((i) => i.pedido_id === p.id); });
  }
  res.json(pedidos);
}));

// Pedido lançado à mão pelo lojista (venda no WhatsApp, na loja física, Instagram...).
// Aqui o PREÇO VEM DA TELA de propósito: é o valor pelo qual o lojista realmente vendeu.
router.post('/pedidos', asyncHandler(async (req, res) => {
  const b = req.body;
  const L = req.loja;
  const um = (valor, lista, erro) => { if (!lista.includes(valor)) throw httpError(400, erro); return valor; };
  const dinheiro = (v, erro) => { const n = v === '' || v == null ? 0 : Number(v); if (!(n >= 0) || n > 1e7) throw httpError(400, erro); return centavos(n); };

  const cliente = { nome: texto(b.cliente?.nome, 120), email: String(b.cliente?.email || '').trim().toLowerCase(), telefone: texto(b.cliente?.telefone, 30) };
  if (cliente.nome.length < 2) throw httpError(400, 'Informe o nome do cliente.');
  if (cliente.email && !emailValido(cliente.email)) throw httpError(400, 'Email do cliente inválido.');

  const canal = um(b.canal, CANAIS, 'Escolha o canal de venda.');
  const pagamento = um(b.pagamento, PAGAMENTOS, 'Escolha a forma de pagamento.');
  const status = um(b.status || 'novo', STATUS.filter((s) => s !== 'cancelado'), 'Status inválido.');
  const metodo = um(b.entrega?.metodo, ENTREGAS, 'Escolha o método de entrega.');

  const e = metodo === 'retirada' ? {} : b.entrega || {};
  const entrega = { endereco: texto(e.endereco, 255), cidade: texto(e.cidade, 80), estado: texto(e.estado, 2).toUpperCase(), cep: texto(e.cep, 12) };
  if (metodo !== 'retirada') {
    if (!entrega.endereco || !entrega.cidade) throw httpError(400, 'Informe o endereço de entrega (ou escolha "Retirada na loja").');
    if (!UFS.includes(entrega.estado)) throw httpError(400, 'Estado (UF) inválido.');
    if (entrega.cep && !/^\d{5}-?\d{3}$/.test(entrega.cep)) throw httpError(400, 'CEP inválido.');
  }
  const frete = metodo === 'retirada' ? 0 : dinheiro(b.frete, 'Valor de frete inválido.');
  const desconto = dinheiro(b.desconto, 'Valor de desconto inválido.');
  const baixarEstoque = b.baixarEstoque !== false;

  // Data da venda (opcional): permite lançar uma venda de dias atrás. Nunca no futuro.
  let data = null;
  if (b.data) data = dataVenda(b.data);

  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!itens.length) throw httpError(400, 'Adicione pelo menos um produto.');
  if (itens.length > 50) throw httpError(400, 'No máximo 50 itens por pedido.');
  if (itens.some(i => !objeto(i))) throw httpError(400, 'Itens do pedido inválidos.');
  const linhas = itens.map((i) => ({ produtoId: Number(i.produtoId), modelo: texto(i.modelo, 255), qtd: Number(i.quantidade), preco: Number(i.preco) }));
  if (linhas.some((l) => !Number.isInteger(l.produtoId) || !Number.isInteger(l.qtd) || l.qtd < 1 || l.qtd > 9999 || !(l.preco >= 0) || l.preco > 1e7)) {
    throw httpError(400, 'Confira os itens: produto, quantidade (1 ou mais) e preço vendido.');
  }

  const resultado = await emTransacao(async (conn) => {
    const ids = [...new Set(linhas.map((l) => l.produtoId))];
    const [prods] = await conn.query('SELECT * FROM produtos WHERE id IN (?) AND loja_id = ? ORDER BY id FOR UPDATE', [ids, L.id]);
    const mapa = new Map(prods.map((p) => [p.id, p]));
    await variantes.carregar(conn, prods);
    const reservas = new Map();
    let subtotal = 0;
    const itensPedido = linhas.map((l) => {
      const p = mapa.get(l.produtoId);
      if (!p) throw httpError(400, 'Um dos produtos não foi encontrado.');
      const modelos = modelosDoProduto(p);
      const modelo = l.modelo || modelos[0];
      if (!modelos.includes(modelo)) throw httpError(400, `Opção inválida para "${p.nome}".`);
      const variacao = variantes.escolher(p, modelo);
      variantes.reservar(reservas, p, variacao, l.qtd);
      subtotal += centavos(l.preco) * l.qtd;
      return [p.id, p.nome, modelo, centavos(l.preco), l.qtd, variacao?.id || null,variacao?.sku || null];
    });
    if (baixarEstoque) {
      await variantes.baixar(conn, reservas);
    }
    subtotal = centavos(subtotal);
    if (desconto > subtotal + frete) throw httpError(400, 'O desconto é maior que o valor do pedido.');
    const total = centavos(subtotal + frete - desconto);
    if (total>99999999.99 || subtotal>99999999.99) throw httpError(400, 'O valor do pedido excede o limite permitido.');

    // Se já existe um cliente cadastrado com esse email, o pedido aparece na conta dele
    let clienteId = null;
    if (cliente.email) {
      const [[c]] = await conn.query('SELECT id FROM clientes WHERE loja_id = ? AND email = ?', [L.id, cliente.email]);
      if (c) clienteId = c.id;
    }

    let codigo = gerarCodigoPedido();
    const valoresPedido = [L.id, clienteId, codigo, subtotal, frete, desconto, total, status, pagamento, cliente.nome, cliente.email,
      cliente.telefone, entrega.endereco, entrega.cidade, entrega.estado, entrega.cep, canal, metodo,
      texto(b.observacoes, 2000) || null, baixarEstoque ? 1 : 0, data];
    const [r] = await inserirPedido(conn,
      `INSERT INTO pedidos (loja_id, cliente_id, codigo, subtotal, frete, desconto, total, status, forma_pagamento, nome_cliente, email_cliente,
                            telefone, endereco, cidade, estado, cep, canal, metodo_entrega, observacoes, baixou_estoque, criado_em)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,COALESCE(?, CURRENT_TIMESTAMP))`,
      valoresPedido, 2);
    codigo = valoresPedido[2];
    if (status === 'novo') await conn.query('UPDATE pedidos SET expira_em = DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE id = ?', [env.reservaHoras, r.insertId]);
    for (const item of itensPedido) {
      await conn.query('INSERT INTO pedido_itens (pedido_id, produto_id, nome, modelo, preco, quantidade, variacao_id, sku) VALUES (?,?,?,?,?,?,?,?)', [r.insertId, ...item]);
    }
    return { id: r.insertId, codigo, total };
  });
  res.status(201).json(resultado);
}));

router.patch('/pedidos/:id/status', asyncHandler(async (req, res) => {
  const status = req.body.status;
  if (!STATUS.includes(status)) throw httpError(400, 'Status inválido.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[pedido]] = await conn.query('SELECT id, status, baixou_estoque, mp_status, alerta_pagamento FROM pedidos WHERE id = ? AND loja_id = ? FOR UPDATE', [Number(req.params.id), req.loja.id]);
    if (!pedido) throw httpError(404, 'Pedido não encontrado.');
    if ((pedido.alerta_pagamento || ['refunded', 'charged_back'].includes(pedido.mp_status)) && status !== 'cancelado') throw httpError(400, 'Este pedido tem uma ocorrência de pagamento. Confira no Mercado Pago antes de prosseguir.');
    if (pedido.status === 'cancelado' && status !== 'cancelado') throw httpError(400, 'Pedido cancelado não pode ser reaberto.');
    const andamento = ['novo', 'pago', 'enviado', 'entregue'];
    if (status !== 'cancelado' && andamento.indexOf(status) < andamento.indexOf(pedido.status)) throw httpError(400, 'O pedido não pode voltar para uma etapa anterior.');
    if (status === 'cancelado' && pedido.status !== 'cancelado' && pedido.baixou_estoque) {
      await devolver(conn, pedido);
    }
    await conn.query('UPDATE pedidos SET status = ? WHERE id = ?', [status, pedido.id]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

// ---------------- clientes ----------------
router.get('/clientes', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.id, c.nome, c.email, c.criado_em, COUNT(p.id) AS pedidos, COALESCE(SUM(CASE WHEN p.status IN ('pago','enviado','entregue') AND COALESCE(p.mp_status, '') NOT IN ('refunded','charged_back') AND p.alerta_pagamento IS NULL THEN p.total END),0) AS total_gasto
       FROM clientes c LEFT JOIN pedidos p ON p.cliente_id = c.id
      WHERE c.loja_id = ? GROUP BY c.id ORDER BY c.id DESC`, [req.loja.id]);
  res.json(rows);
}));


// ---------------- conta do lojista ----------------
router.get('/conta', (req, res) => res.json({ nome: req.lojista.nome, email: req.lojista.email }));

router.put('/conta', asyncHandler(async (req, res) => {
  const nome = texto(req.body.nome, 120);
  if (nome.length < 2) throw httpError(400, 'Informe seu nome.');
  await pool.query('UPDATE lojistas SET nome = ? WHERE id = ?', [nome, req.lojista.id]);
  res.json({ ok: true });
}));

router.put('/senha', limites.auth, asyncHandler(async (req, res) => {
  const atual = String(req.body.atual || '');
  const nova = validarSenha(req.body.nova);
  await emTransacao(async conn => {
    const [[u]] = await conn.query('SELECT senha_hash FROM lojistas WHERE id = ? FOR UPDATE', [req.lojista.id]);
    if (!(await bcrypt.compare(atual, u.senha_hash))) throw httpError(400, 'A senha atual está incorreta.');
    await conn.query('UPDATE lojistas SET senha_hash = ?, versao_sessao = versao_sessao + 1 WHERE id = ?', [await bcrypt.hash(nova, 10), req.lojista.id]);
    await conn.query("DELETE FROM tokens_conta WHERE tipo = 'lojista' AND usuario_id = ?", [req.lojista.id]);
    await conn.query("DELETE FROM codigos_conta WHERE tipo = 'lojista' AND usuario_id = ?", [req.lojista.id]);
  });
  res.json({ ok: true });
}));

// ---------------- fornecedores ----------------
router.get('/fornecedores', asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM fornecedores WHERE loja_id = ? ORDER BY id DESC', [req.loja.id]);
  res.json(rows);
}));

function lerFornecedor(req) {
  const b = req.body;
  const nome = texto(b.nome, 120);
  if (!nome) throw httpError(400, 'Informe o nome do fornecedor.');
  const email = String(b.email || '').trim();
  if (email && !emailValido(email)) throw httpError(400, 'Email do fornecedor inválido.');
  const t = (campo, max) => texto(b[campo], max) || null;
  return [t('codigo', 30), nome, t('documento', 20), t('cep', 12), t('endereco', 255), t('complemento', 120),
    (t('estado', 2) || '').toUpperCase() || null, t('cidade', 80), t('bairro', 80), t('contato', 120),
    t('telefone', 30), email || null, t('produto', 160), texto(b.observacoes, 3000) || null];
}
const CAMPOS_FORN = 'codigo, nome, documento, cep, endereco, complemento, estado, cidade, bairro, contato, telefone, email, produto, observacoes';

router.post('/fornecedores', asyncHandler(async (req, res) => {
  const v = lerFornecedor(req);
  const [r] = await pool.query(`INSERT INTO fornecedores (loja_id, ${CAMPOS_FORN}) VALUES (?,${v.map(() => '?').join(',')})`, [req.loja.id, ...v]);
  res.status(201).json({ id: r.insertId });
}));

router.put('/fornecedores/:id', asyncHandler(async (req, res) => {
  const v = lerFornecedor(req);
  const sets = CAMPOS_FORN.split(', ').map((c) => `${c}=?`).join(', ');
  const [r] = await pool.query(`UPDATE fornecedores SET ${sets} WHERE id=? AND loja_id=?`, [...v, Number(req.params.id), req.loja.id]);
  if (!r.affectedRows) throw httpError(404, 'Fornecedor não encontrado.');
  res.json({ ok: true });
}));

router.delete('/fornecedores/:id', asyncHandler(async (req, res) => {
  const [r] = await pool.query('DELETE FROM fornecedores WHERE id = ? AND loja_id = ?', [Number(req.params.id), req.loja.id]);
  if (!r.affectedRows) throw httpError(404, 'Fornecedor não encontrado.');
  res.json({ ok: true });
}));

module.exports = router;
