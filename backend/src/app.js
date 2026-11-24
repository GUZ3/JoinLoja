const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const cors = require('cors');
const env = require('./config/env');
const routes = require('./routes');
const limites = require('./middlewares/limites');
const { httpError } = require('./utils');
const { errorHandler, notFoundHandler } = require('./middlewares/errorHandler');

const app = express();
const FRONTEND = path.join(__dirname, '..', '..', 'frontend');

if (env.trustProxy) app.set('trust proxy', env.trustProxy);
app.disable('x-powered-by');

// Os scripts das páginas são arquivos locais. A vitrine e o painel do lojista usam eventos no HTML.
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'", 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      // ViaCEP / BrasilAPI: o navegador busca o endereço pelo CEP direto nesses serviços públicos
      connectSrc: ["'self'", 'https://viacep.com.br', 'https://brasilapi.com.br'],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(compression());
// Evita expor o endereço de origem, inclusive ao abrir links antigos de conta.
app.use((req, res, next) => { res.set('Referrer-Policy', 'no-referrer'); next(); });
morgan.token('caminho', (req) => req.originalUrl.split('?')[0].replace(/(\/pedidos\/)JL-[0-9a-f]+(\/status)/ig, '$1:codigo$2'));
app.use(morgan(':remote-addr :method :caminho :status :response-time ms', { skip: (req) => req.path === '/api/health' }));
if (env.corsOrigin.length) app.use(cors({ origin: env.corsOrigin }));
// Limita antes de interpretar o corpo e impede cache de dados pessoais e sessões.
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, limites.geral);
app.use(express.json({ limit: '100kb' }));

// Fotos enviadas pelos lojistas
app.use('/uploads', express.static(env.uploadDir, {
  maxAge: '30d', immutable: true, index: false, dotfiles: 'deny',
  setHeaders: (res) => res.set({
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  }),
}));

// API
app.use('/api', (req, res, next) => {
  const upload = req.is('multipart/form-data') && /^\/painel\/upload\/?$/i.test(req.path);
  const webhook = /\/mp\/webhook\/?$/i.test(req.path);
  if (!upload && !webhook && ['POST', 'PUT', 'PATCH'].includes(req.method) && req.body === undefined) {
    return next(httpError(400, 'Envie os dados em um objeto JSON.'));
  }
  if (req.body !== undefined && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) {
    return next(httpError(400, 'Envie os dados em um objeto JSON.'));
  }
  if (req.body === undefined && !upload) req.body = {};
  next();
}, routes, notFoundHandler);

app.get('/privacidade.html', require('./privacidade'));

// Domínio de uma loja só: com LOJA_PADRAO definido, o endereço principal abre a vitrine dessa loja
if (env.lojaPadrao) app.get('/', (req, res) => res.redirect(`/loja.html?loja=${encodeURIComponent(env.lojaPadrao)}`));

// Páginas: index.html, admin.html, loja.html (+ assets/). A vitrine de cada loja: loja.html?loja=<slug>
app.use(express.static(FRONTEND, {
  maxAge: env.isProd ? '1h' : 0,
  setHeaders(res, arquivo) {
    if (arquivo.endsWith('.html') && !['admin.html', 'loja.html', 'cliente.html'].includes(path.basename(arquivo))) {
      res.append('Content-Security-Policy', "script-src-attr 'none'");
    }
  },
}));

app.use(errorHandler);

module.exports = app;
