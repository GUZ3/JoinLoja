// Cadastro e login do LOJISTA (dono da loja). Ao se cadastrar, a loja dele já nasce junto.
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { assinar } = require('../middlewares/auth');
const limites = require('../middlewares/limites');
const env = require('../config/env');
const { httpError, asyncHandler, slugify, emailValido, texto, validarSenha } = require('../utils');

const router = express.Router();
const contas = require('../contas');
contas.rotasConta(router, 'lojista');

// Garante um endereço (slug) único: "cafe" -> "cafe", se existir "cafe-2", "cafe-3"...
async function slugLivre(base) {
  const raiz = slugify(base) || 'loja';
  let slug = raiz;
  for (let n = 2; ; n++) {
    const [rows] = await pool.query('SELECT id FROM lojas WHERE slug = ?', [slug]);
    if (!rows.length) return slug;
    slug = `${raiz}-${n}`;
  }
}

router.post('/registro', limites.auth, asyncHandler(async (req, res) => {
  if (!env.permitirCadastroLoja) throw httpError(403, 'O cadastro de novas lojas está desativado.');
  const nomeLoja = texto(req.body.nomeLoja, 120);
  const email = String(req.body.email || '').trim().toLowerCase();
  if (nomeLoja.length < 2) throw httpError(400, 'Informe o nome da sua loja.');
  if (!emailValido(email)) throw httpError(400, 'Email inválido.');
  const senha = validarSenha(req.body.senha);

  const [[reservado]]=await pool.query('SELECT id FROM administradores_plataforma WHERE email=?',[email]);
  if (reservado || (env.supremo.email && email===env.supremo.email)) throw httpError(409,'Este e-mail não está disponível para cadastro de loja.');

  const [existe] = await pool.query('SELECT id FROM lojistas WHERE email = ?', [email]);
  if (existe.length) throw httpError(409, 'Já existe uma conta com esse email.');

  const hash = await bcrypt.hash(senha, 10);
  const slug = await slugLivre(nomeLoja);

  const conn = await pool.getConnection();
  let lojistaId;
  try {
    await conn.beginTransaction();
    const [l] = await conn.query('INSERT INTO lojistas (nome, email, senha_hash, email_confirmado) VALUES (?,?,?,0)', [nomeLoja, email, hash]);
    const [s] = await conn.query('INSERT INTO lojas (lojista_id, nome, slug) VALUES (?,?,?)', [l.insertId, nomeLoja, slug]);
    await conn.query("INSERT INTO categorias (loja_id, nome, slug, icone) VALUES (?, 'Geral', 'geral', 'fa-tag')", [s.insertId]);
    await conn.commit();
    lojistaId = l.insertId;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  // O envio solicita outra conexão. Liberar a transação antes evita esgotar o pool
  // quando vários cadastros chegam juntos ou o serviço de e-mail demora.
  let modoEnvio = 'indisponivel';
  try { modoEnvio = await contas.enviarCodigo('lojista', { id: lojistaId, email }, 'confirmar'); }
  catch (e) { console.error('[email] Falha de envio:', e.code || 'serviço indisponível'); }
  res.status(201).json(contas.respostaCadastro('Loja', modoEnvio));
}));

router.post('/login', limites.auth, asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const senha = String(req.body.senha || '');
  const [[admin]]=await pool.query('SELECT * FROM administradores_plataforma WHERE email=?',[email]);
  if (admin) {
    if (!admin.ativo || !(await bcrypt.compare(senha,admin.senha_hash))) throw httpError(401,'Email ou senha incorretos.');
    await require('../plataforma-admin').registrar(pool,admin.id,null,'Entrou na administração');
    return res.json({tipo:'supremo',token:require('jsonwebtoken').sign({tipo:'supremo',id:admin.id,versao:admin.versao_sessao},env.jwtSecret,{expiresIn:'2h'}),administrador:{id:admin.id,nome:admin.nome,email:admin.email}});
  }
  const [rows] = await pool.query(
    `SELECT l.id, l.nome, l.email, l.senha_hash, l.versao_sessao, l.email_confirmado, l.ativo, s.nome AS loja_nome, s.slug, s.id AS loja_id
       FROM lojistas l JOIN lojas s ON s.lojista_id = l.id WHERE l.email = ? ORDER BY s.id LIMIT 1`, [email]);
  const u = rows[0];
  // Mesma mensagem para "email não existe" e "senha errada" (não ajuda quem tenta adivinhar).
  if (!u || !u.ativo || !(await bcrypt.compare(senha, u.senha_hash))) throw httpError(401, 'Email ou senha incorretos ou conta desativada.');

  if (!u.email_confirmado) throw httpError(403, 'Confirme seu e-mail antes de entrar. Use Reenviar confirmação.');
  res.json({
    token: assinar({ tipo: 'lojista', id: u.id, versao: u.versao_sessao }),
    lojista: { id: u.id, nome: u.nome, email: u.email },
    loja: { id: u.loja_id, nome: u.loja_nome, slug: u.slug },
  });
}));

module.exports = router;
