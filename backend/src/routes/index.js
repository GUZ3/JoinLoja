const express = require('express');
const pool = require('../db');
const env = require('../config/env');
const router = express.Router();

// Usado por monitoramento/Docker: confere se o servidor E o banco estão respondendo.
router.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', hora: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'erro', motivo: 'banco indisponível' });
  }
});

// O admin consulta isto para saber se mostra o botão "Criar minha loja".
router.get('/config', (req, res) => res.json({ cadastroLojaAberto: env.permitirCadastroLoja, reservaHoras: env.reservaHoras, modoEmail: require('../email').modoEnvio() }));

router.use('/clientes', require('./clientes.routes'));
router.use('/auth', require('./auth.routes'));       // login/cadastro do lojista
router.use('/supremo', require('./supremo.routes'));
router.use('/painel', require('./painel.routes'));   // admin
router.use('/lojas', require('./loja.routes'));      // vitrines públicas

module.exports = router;
