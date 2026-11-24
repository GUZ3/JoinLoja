// Guarda o token do Mercado Pago de cada lojista CRIPTOGRAFADO no banco (AES-256-GCM).
// A chave vem de MP_CRYPTO_KEY (se existir) ou do JWT_SECRET. Se mudar essa chave, os lojistas precisam reconectar.
const crypto = require('crypto');
const env = require('./config/env');

const chave = (segredo = process.env.MP_CRYPTO_KEY || env.jwtSecret) => crypto.createHash('sha256').update('joinloja-mp:' + segredo).digest();

function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', chave(), iv);
  const dados = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return [env.mpChaveLegada ? 'v2' : 'v1', iv.toString('base64'), c.getAuthTag().toString('base64'), dados.toString('base64')].join('.');
}

function decifrar(valor) {
  const [v, iv, tag, dados] = String(valor).split('.');
  if (!['v1', 'v2'].includes(v) || !iv || !tag || !dados) throw new Error('Token guardado em formato inválido.');
  const segredoAntigo = v === 'v1' && env.mpChaveLegada;
  const d = crypto.createDecipheriv('aes-256-gcm', chave(segredoAntigo || undefined), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(dados, 'base64')), d.final()]).toString('utf8');
}

module.exports = { cifrar, decifrar };
