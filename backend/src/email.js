const env = require('./config/env');
const { emailValido } = require('./utils');
let transporte;
let ultimaVerificacao = 0;
let verificando;

function modoEnvio() {
  if (!env.smtp.host) return env.isProd ? 'indisponivel' : 'local';
  if (!env.smtp.from || (env.smtp.user && !env.smtp.password)) return 'indisponivel';
  return 'smtp';
}

async function preparar() {
  const modo = modoEnvio();
  if (modo === 'indisponivel') throw Object.assign(new Error('Configure o envio de e-mails no servidor.'), { code: 'EMAIL_CONFIG' });
  if (modo === 'local') return modo;
  // Confere o serviço antes de procurar uma conta, sem revelar se o e-mail existe.
  if (Date.now() - ultimaVerificacao > 60000) {
    if (!verificando) verificando = verificar().then(() => { ultimaVerificacao = Date.now(); }).finally(() => { verificando = null; });
    await verificando;
  }
  return modo;
}

function obterTransporte() {
  if (!transporte) transporte = require('nodemailer').createTransport({
    host: env.smtp.host, port: env.smtp.port, secure: env.smtp.secure,
    requireTLS: env.isProd && !env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.password } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  return transporte;
}

async function enviar({ para, assunto, texto, html }) {
  if (!emailValido(para)) throw Object.assign(new Error('Destinatário inválido.'), { code: 'EMAIL_ADDRESS' });
  if (!env.smtp.host) {
    if (env.isProd) throw new Error('Envio de e-mail não configurado.');
    console.log(`[EMAIL LOCAL — não enviado] Para: ${para}\n${assunto}\n${texto}`);
    return;
  }
  const info = await obterTransporte().sendMail({ from: env.smtp.from, to: { address: para.trim(), name: '' }, subject: assunto, text: texto, html });
  if (!info.accepted || !info.accepted.length) throw Object.assign(new Error('O servidor SMTP não aceitou o destinatário.'), { code: 'EMAIL_REJECTED' });
  console.info('[email] Mensagem aceita pelo servidor SMTP.');
}

async function verificar() {
  if (!env.smtp.host || !env.smtp.from) throw new Error('Configure SMTP_HOST e MAIL_FROM no backend/.env.');
  if (env.smtp.user && !env.smtp.password) throw new Error('Preencha SMTP_PASSWORD no backend/.env com a senha de app. Não use sua senha normal do Gmail.');
  await obterTransporte().verify();
}

module.exports = { enviar, verificar, preparar, modoEnvio };
