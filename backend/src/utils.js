const crypto = require('crypto');

// Pequenas ferramentas usadas em várias rotas.

// Cria um erro com status HTTP que o errorHandler sabe responder.
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

// Mantém o encaminhamento de falhas assíncronas para o errorHandler.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// "Café da Ponte!" -> "cafe-da-ponte"
function slugify(texto = '') {
  return String(texto)
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

const emailValido = (e) => {
  if (typeof e !== 'string') return false;
  const valor = e.trim();
  // Um único endereço, sem nomes de exibição, grupos ou separadores de destinatários.
  if (valor.length > 160 || /[\s,;:<>()\[\]"\\\x00-\x1f\x7f]/.test(valor)) return false;
  return /^[^@]+@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)$/iu.test(valor);
};

function valorMonetario(valor, mensagem, { min = 0, max = 99999999.99 } = {}) {
  const n = Number(valor);
  if (!['number', 'string'].includes(typeof valor) || String(valor).trim() === '' || !Number.isFinite(n) || n < min || n > max || Math.abs(n * 100 - Math.round(n * 100)) > 0.00001) {
    throw httpError(400, mensagem);
  }
  return Math.round(n * 100) / 100;
}

const objeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function texto(valor, max = 255) {
  return String(valor ?? '').trim().slice(0, max);
}

function corValida(c, padrao = '#00A8E8') {
  return /^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? c : padrao;
}

// Regras de senha (as mesmas que a tela mostra): 8+ caracteres, letra maiúscula, número e caractere especial.
// Máximo de 72 porque o bcrypt ignora o que passa disso.
const REGRAS_SENHA = [
  [(s) => s.length >= 8, 'pelo menos 8 caracteres'],
  [(s) => /[A-Z]/.test(s), 'uma letra maiúscula'],
  [(s) => /[0-9]/.test(s), 'um número'],
  [(s) => /[^A-Za-z0-9]/.test(s), 'um caractere especial (ex.: ! @ # $ %)'],
];
function validarSenha(senha) {
  const s = String(senha || '');
  if (Buffer.byteLength(s, 'utf8') > 72) throw httpError(400, 'A senha pode ter no máximo 72 bytes (acentos e emojis ocupam mais espaço).');
  const faltando = REGRAS_SENHA.filter(([ok]) => !ok(s)).map(([, msg]) => msg);
  if (faltando.length) throw httpError(400, `A senha precisa ter ${faltando.join(', ')}.`);
  return s;
}

// 64 bits aleatórios; os códigos antigos de 6 caracteres continuam sendo reconhecidos.
const gerarCodigoPedido = () => 'JL-' + crypto.randomBytes(8).toString('hex').toUpperCase();
async function inserirPedido(conn, sql, valores, indiceCodigo) {
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    try { return await conn.query(sql, valores); }
    catch (e) {
      if (e.code !== 'ER_DUP_ENTRY' || tentativa === 4) throw e;
      valores[indiceCodigo] = gerarCodigoPedido();
    }
  }
}

function dataVenda(valor, agora = new Date()) {
  const data = String(valor);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(Date.parse(data + 'T12:00:00Z')) || new Date(data + 'T12:00:00Z').toISOString().slice(0, 10) !== data) throw httpError(400, 'Data da venda inválida.');
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
  if (data > hoje) throw httpError(400, 'A data da venda não pode ser no futuro.');
  // Texto SQL: preserva o dia escolhido mesmo se o container usar outro fuso.
  return data + ' 12:00:00';
}

// Dinheiro sempre com 2 casas (evita 19.900000001)
const centavos = (v) => Math.round(Number(v) * 100) / 100;

module.exports = { httpError, asyncHandler, slugify, emailValido, texto, corValida, validarSenha, gerarCodigoPedido, inserirPedido, dataVenda, centavos, valorMonetario, objeto };
