// Quem é você? Lê o "Authorization: Bearer <token>" e descobre se é lojista ou cliente.
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { jwtSecret } = require('../config/env');
const { httpError, asyncHandler } = require('../utils');

function assinar(payload) {
  return jwt.sign({ ...payload, versao: payload.versao ?? 1 }, jwtSecret, { expiresIn: '7d' });
}

function lerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try {
    return jwt.verify(header.slice(7), jwtSecret);
  } catch {
    return null;
  }
}

// Rotas do painel: só lojista logado. Anexa req.lojista e req.loja.
const exigirLojista = asyncHandler(async (req, res, next) => {
  const dados = lerToken(req);
  if (dados?.tipo==='supremo') {
    req.adminSupremo=await require('../plataforma-admin').validar(dados);
    const id=Number(req.headers['x-joinloja-loja']);
    if (!Number.isSafeInteger(id) || id<1) throw httpError(400,'Selecione uma loja no painel da plataforma.');
    if (/^\/(senha|conta)\/?$/i.test(req.path) && !['GET','HEAD'].includes(req.method)) throw httpError(403,'Para alterar o acesso do lojista, use Detalhes no painel da plataforma.');
    const [[loja]]=await pool.query('SELECT * FROM lojas WHERE id=?',[id]);
    if (!loja) throw httpError(404,'Loja não encontrada.');
    const [[dono]]=await pool.query('SELECT id,nome,email,ativo FROM lojistas WHERE id=?',[loja.lojista_id]);
    req.loja={...loja,lojista_ativo:dono.ativo};req.lojista=dono;
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) res.on('finish',()=>{
      if (res.statusCode<400) require('../plataforma-admin').registrar(pool,req.adminSupremo.id,id,`${req.method} /painel${req.path}`).catch(e=>console.error('[auditoria]',e.code||'falha ao registrar'));
    });
    return next();
  }
  if (!dados || dados.tipo !== 'lojista') throw httpError(401, 'Faça login para continuar.');
  const [rows] = await pool.query(
    `SELECT l.id AS lojista_id, l.nome AS lojista_nome, l.email, l.versao_sessao, l.email_confirmado, l.ativo AS lojista_ativo, s.*
       FROM lojistas l JOIN lojas s ON s.lojista_id = l.id WHERE l.id = ? LIMIT 1`, [dados.id]);
  if (!rows.length) throw httpError(401, 'Sessão inválida. Entre novamente.');
  const { lojista_id, lojista_nome, email, versao_sessao, email_confirmado, lojista_ativo, ...loja } = rows[0];
  if (dados.versao !== versao_sessao || !email_confirmado || !lojista_ativo) throw httpError(401, 'Sessão inválida. Entre novamente.');
  req.lojista = { id: lojista_id, nome: lojista_nome, email };
  req.loja = loja;
  next();
});

// Rotas de cliente da loja: precisa estar logado NESSA loja (req.loja vem do :slug).
const exigirCliente = asyncHandler(async (req, res, next) => {
  const dados = lerToken(req);
  if (!dados || dados.tipo !== 'cliente' || dados.lojaId !== req.loja.id) {
    return next(httpError(401, 'Entre na sua conta para continuar.'));
  }
  const [[c]] = await pool.query('SELECT versao_sessao, email_confirmado FROM clientes WHERE id = ? AND loja_id = ?', [dados.id, req.loja.id]);
  if (!c || !c.email_confirmado || dados.versao !== c.versao_sessao) throw httpError(401, 'Entre na sua conta para continuar.');
  req.clienteId = dados.id;
  next();
});

// Login opcional (ex.: comprar como visitante ou logado).
const clienteOpcional = asyncHandler(async (req, res, next) => {
  const dados = lerToken(req);
  req.clienteId = null;
  if (dados && dados.tipo === 'cliente' && dados.lojaId === req.loja.id) {
    const [[c]] = await pool.query('SELECT versao_sessao, email_confirmado FROM clientes WHERE id = ? AND loja_id = ?', [dados.id, req.loja.id]);
    if (c && c.email_confirmado && dados.versao === c.versao_sessao) req.clienteId = dados.id;
  }
  next();
});

module.exports = { assinar, lerToken, exigirLojista, exigirCliente, clienteOpcional };
