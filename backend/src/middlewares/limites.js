// Limites de uso por IP — barram quem tenta adivinhar senha ou sobrecarregar o servidor.
const rateLimit = require('express-rate-limit');
const { limiteAuth } = require('../config/env');

const criar = (janelaMin, limite, mensagem) => rateLimit({
  windowMs: janelaMin * 60 * 1000,
  limit: limite,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: mensagem },
});

module.exports = {
  // login e cadastro: poucas tentativas
  auth: criar(15, limiteAuth, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'),
  // finalizar pedido
  pedidos: criar(1, 15, 'Muitos pedidos em pouco tempo. Aguarde um minuto.'),
  // envio de fotos
  upload: criar(1, 30, 'Muitos envios em pouco tempo. Aguarde um minuto.'),
  // proteção geral da API
  geral: criar(1, 600, 'Muitas requisições. Aguarde um instante.'),
};
