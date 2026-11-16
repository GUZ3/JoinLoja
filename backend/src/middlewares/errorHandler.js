const { isProd } = require('../config/env');

function notFoundHandler(req, res) {
  res.status(404).json({ error: `Rota não encontrada: ${req.method} ${req.path}` });
}

// Traduz erros conhecidos do banco/express para uma resposta clara. O que não for conhecido
// vira "Erro interno" para o usuário, mas o motivo REAL é impresso no terminal do servidor.
function traduzir(err) {
  if (err.type === 'entity.parse.failed') return { status: 400, msg: 'Dados enviados em formato inválido.' };
  if (err.type === 'entity.too.large') return { status: 413, msg: 'Dados grandes demais.' };
  if (err.expose) return { status: err.status || 400, msg: err.message };
  if (err.code === 'ER_DUP_ENTRY') return { status: 409, msg: 'Esse registro já existe.' };
  if (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ER_BAD_FIELD_ERROR') {
    return { status: 500, msg: 'O banco de dados está desatualizado. Reinicie o servidor (ele se atualiza sozinho ao ligar).' };
  }
  if (['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ETIMEDOUT', 'ER_CON_COUNT_ERROR'].includes(err.code)) {
    return { status: 503, msg: 'Banco de dados indisponível no momento. Tente novamente em instantes.' };
  }
  return { status: 500, msg: 'Erro interno do servidor.' };
}

// Express reconhece que é tratador de erro pelos 4 parâmetros.
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const { status, msg } = traduzir(err);
  if (status >= 500 || !err.expose) {
    console.error(`❌ ${req.method} ${req.path} →`, err.code || '', isProd && !err.expose ? 'Falha interna.' : err.message);
    if (!isProd && err.stack) console.error(err.stack.split('\n').slice(0, 4).join('\n'));
  }
  const corpo = { error: msg };
  if (!isProd && !err.expose) corpo.detalhe = err.sqlMessage || err.message; // só em desenvolvimento
  res.status(status).json(corpo);
}

module.exports = { notFoundHandler, errorHandler };
