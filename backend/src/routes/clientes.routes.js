const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { assinar } = require('../middlewares/auth');
const limites = require('../middlewares/limites');
const { httpError, asyncHandler, emailValido, texto, validarSenha } = require('../utils');

const clientesConta = express.Router();
require('../contas').rotasConta(clientesConta, 'joinloja');

const dadosCliente = (c) => ({ id: c.id, nome: c.nome, email: c.email });

clientesConta.post('/registro', limites.auth, asyncHandler(async (req, res) => {
  const nome = texto(req.body.nome, 120);
  const email = String(req.body.email || '').trim().toLowerCase();
  if (nome.length < 2) throw httpError(400, 'Informe seu nome.');
  if (!emailValido(email)) throw httpError(400, 'Email inválido.');
  const senha = validarSenha(req.body.senha);

  const [existe] = await pool.query('SELECT id FROM contas_clientes WHERE email = ?', [email]);
  if (existe.length) throw httpError(409, 'Já existe uma conta JoinLoja com esse e-mail.');

  const [r] = await pool.query('INSERT INTO contas_clientes (nome, email, senha_hash, email_confirmado) VALUES (?,?,?,0)',
    [nome, email, await bcrypt.hash(senha, 10)]);
  let modoEnvio = 'indisponivel';
  try { modoEnvio = await require('../contas').enviarCodigo('joinloja', { id: r.insertId, email }, 'confirmar'); }
  catch (e) { console.error('[email] Falha de envio:', e.code || 'serviço indisponível'); }
  res.status(201).json(require('../contas').respostaCadastro('Conta', modoEnvio));
}));

clientesConta.post('/login', limites.auth, asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const [rows] = await pool.query('SELECT * FROM contas_clientes WHERE email = ?', [email]);
  const c = rows[0];
  if (!c || !(await bcrypt.compare(String(req.body.senha || ''), c.senha_hash))) throw httpError(401, 'Email ou senha incorretos.');
  if (!c.email_confirmado) throw httpError(403, 'Confirme seu e-mail antes de entrar. Use Reenviar confirmação.');
  res.json({ token: assinar({ tipo: 'joinloja', id: c.id, versao: c.versao_sessao }), cliente: dadosCliente(c) });
}));


module.exports = clientesConta;
