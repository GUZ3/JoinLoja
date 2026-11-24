// Lê o .env uma vez só. O resto do código usa este objeto — nunca process.env direto.
const path = require('path');
// Funciona também com "node backend/src/server.js" executado na raiz do projeto.
// As variáveis recebidas do Docker continuam tendo prioridade sobre este arquivo.
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const { origemPublica } = require('./url');

const e = process.env;
const flag = (valor, padrao) => (valor === undefined || valor === '' ? padrao : ['1', 'true', 'sim', 'yes'].includes(String(valor).toLowerCase()));
const isProd = e.NODE_ENV === 'production';
const SEGREDO_PADRAO = 'segredo-de-desenvolvimento';
const segredoInseguro = (s) => !s || s.length < 32 || /troque|segredo|exemplo|changeme|senha/i.test(s);
const usarChaveLocal = !isProd && segredoInseguro(e.JWT_SECRET);

const env = {
  isProd,
  port: Number(e.PORT) || 3000,
  // Hospedagens como alwaysdata fornecem o endereço interno em HOST ou IP.
  host: e.HOST || e.IP || (isProd ? undefined : '127.0.0.1'),
  jwtSecret: usarChaveLocal ? require('./segredo-local')(path.resolve(__dirname, '../..')) : e.JWT_SECRET,
  // Permite ler tokens de pagamento locais anteriores à criação da chave privada.
  mpChaveLegada: usarChaveLocal && !e.MP_CRYPTO_KEY ? (e.JWT_SECRET || SEGREDO_PADRAO) : null,
  supremo: {email:(e.SUPREMO_EMAIL||'').trim().toLowerCase(),senhaHash:e.SUPREMO_SENHA_HASH||''},
  db: {
    host: e.DB_HOST || '127.0.0.1',
    port: Number(e.DB_PORT) || 3306,
    user: e.DB_USER || 'root',
    password: e.DB_PASSWORD || '',
    database: e.DB_NAME || 'joinloja',
  },
  // false quando o banco já foi criado pelo painel da hospedagem.
  dbAutoCreate: flag(e.DB_AUTO_CREATE, true),
  // Onde ficam as fotos enviadas pelos lojistas (em produção, monte um volume/disco aqui)
  uploadDir: path.resolve(e.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads')),
  maxUploadMb: Number(e.MAX_UPLOAD_MB) || 3,
  // Só preencha se o site for chamado de OUTRO domínio (ex.: "https://meusite.com.br"). Vazio = mesmo domínio.
  corsOrigin: (e.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
  // Atrás de Nginx/Caddy/Cloudflare use TRUST_PROXY=1 (para o limite por IP enxergar o IP real)
  trustProxy: e.TRUST_PROXY ? (Number.isNaN(Number(e.TRUST_PROXY)) ? e.TRUST_PROXY : Number(e.TRUST_PROXY)) : false,
  // Opcional: slug de uma loja. Se definido, o endereço principal do site (/) abre direto essa vitrine.
  lojaPadrao: (e.LOJA_PADRAO || '').trim(),
  privacidade: {
    controlador: (e.PRIVACIDADE_CONTROLADOR || '').trim(),
    email: (e.PRIVACIDADE_EMAIL || '').trim(),
    encarregado: (e.PRIVACIDADE_ENCARREGADO || '').trim(),
  },
  // Endereço público do site (ex.: https://joinloja.com.br). Com https, o Mercado Pago avisa pagamentos por webhook.
  publicUrl: (e.PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  permitirCadastroLoja: flag(e.PERMITIR_CADASTRO_LOJA, true),
  limiteAuth: Number(e.RATE_LIMIT_AUTH) || 20, // tentativas de login/cadastro por IP a cada 15 min
  reservaHoras: Number.isFinite(Number(e.RESERVA_HORAS)) && Number(e.RESERVA_HORAS) >= 1 ? Math.min(720, Number(e.RESERVA_HORAS)) : 72,
  smtp: {
    host: e.SMTP_HOST || '', port: Number(e.SMTP_PORT) || 587,
    secure: flag(e.SMTP_SECURE, false), user: e.SMTP_USER || '', password: e.SMTP_PASSWORD || '',
    from: e.MAIL_FROM || '',
  },
};

env.urlBase = () => origemPublica(env.publicUrl || (isProd ? '' : `http://localhost:${env.port}`), isProd);

// Em produção o servidor se recusa a ligar com configuração insegura.
env.validarProducao = () => {
  if (!isProd) return;
  const problemas = [];
  if (segredoInseguro(env.jwtSecret)) {
    problemas.push('JWT_SECRET precisa ser um texto ALEATÓRIO com 32+ caracteres (não use o de exemplo). Gere um com: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"');
  }
  if (!env.db.password) problemas.push('DB_PASSWORD está vazio. Use uma senha para o banco em produção.');
  if (!env.privacidade.controlador || !require('../utils').emailValido(env.privacidade.email)) {
    problemas.push('Preencha PRIVACIDADE_CONTROLADOR e PRIVACIDADE_EMAIL com a identificação pública e o canal de atendimento aos titulares.');
  }
  try { env.urlBase(); } catch (e) { problemas.push(e.message); }
  if (!env.smtp.host || !env.smtp.from) problemas.push('Configure SMTP_HOST e MAIL_FROM para os links de segurança por e-mail.');
  if (env.smtp.user && !env.smtp.password) problemas.push('SMTP_PASSWORD está vazio. Configure a senha de app do serviço de e-mail.');
  if (problemas.length) {
    console.error('\n❌ Configuração insegura para produção:\n  - ' + problemas.join('\n  - ') + '\n');
    process.exit(1);
  }
};

module.exports = env;
