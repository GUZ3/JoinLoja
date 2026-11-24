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
    return jwt.verify(header.slice(7), jwtSecret, { algorithms: ['HS256'] });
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
  const selecionada = req.headers['x-joinloja-loja'];
  if (selecionada !== undefined && !/^[1-9][0-9]*$/.test(selecionada)) throw httpError(400,'Loja inválida.');
  const [rows] = await pool.query(
    `SELECT l.id AS lojista_id, l.nome AS lojista_nome, l.email, l.versao_sessao, l.email_confirmado, l.ativo AS lojista_ativo, s.*
       FROM lojistas l JOIN lojas s ON s.lojista_id = l.id WHERE l.id = ? AND (? IS NULL OR s.id=?) ORDER BY s.id LIMIT 1`, [dados.id,selecionada ?? null,selecionada ?? null]);
  if (!rows.length) throw httpError(401, 'Sessão inválida. Entre novamente.');
  const { lojista_id, lojista_nome, email, versao_sessao, email_confirmado, lojista_ativo, ...loja } = rows[0];
  if (dados.versao !== versao_sessao || !email_confirmado || !lojista_ativo) throw httpError(401, 'Sessão inválida. Entre novamente.');
  req.lojista = { id: lojista_id, nome: lojista_nome, email };
  req.loja = loja;
  next();
});

// Os pedidos continuam ligados ao perfil comercial da loja atual.
async function contaCliente(req) {
  const dados = lerToken(req);
  if (dados?.tipo !== 'joinloja') return null;
  const [[conta]] = await pool.execute(`SELECT c.nome,c.email,p.id AS perfilId FROM contas_clientes c
    LEFT JOIN clientes p ON p.loja_id=? AND BINARY LOWER(TRIM(p.email))=BINARY c.email
    WHERE c.id=? AND c.versao_sessao=? AND c.email_confirmado=1`,[req.loja.id,dados.id,dados.versao]);
  return conta;
}
const exigirCliente = asyncHandler(async (req,res,next) => {
  const cliente = await contaCliente(req);
  if (!cliente) throw httpError(401,'Entre na sua conta JoinLoja.');
  req.clienteId = cliente.perfilId;
  next();
});
const clienteOpcional = asyncHandler(async (req,res,next) => {
  req.contaCliente = await contaCliente(req);
  next();
});

module.exports = { assinar, lerToken, exigirLojista, exigirCliente, clienteOpcional };
