const fs = require('node:fs');
const path = require('node:path');
const pool = require('./db');
const env = require('./config/env');
const { asyncHandler, emailValido } = require('./utils');

const modelo = fs.readFileSync(path.join(__dirname, 'privacidade.html'), 'utf8');
const escapar = valor => String(valor).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

module.exports = asyncHandler(async (req, res) => {
  const { controlador, encarregado, email } = env.privacidade;
  const slug = req.query.loja;
  let loja;
  if (typeof slug === 'string' && /^[a-z0-9-]{1,80}$/.test(slug)) {
    [[loja]] = await pool.execute(
      'SELECT s.nome, s.whatsapp FROM lojas s JOIN lojistas l ON l.id=s.lojista_id WHERE s.slug=? AND s.ativa=1 AND l.ativo=1',
      [slug]
    );
  }
  const telefone = String(loja?.whatsapp || '').replace(/\D/g, '');
  const campos = {
    controlador: escapar(controlador || 'JoinLoja'),
    canal: emailValido(email)
      ? `Escreva para <a href="mailto:${escapar(encodeURIComponent(email).replace('%40', '@'))}">${escapar(email)}</a>.`
      : 'O canal de privacidade ainda não foi configurado neste ambiente.',
    encarregado: encarregado ? `<p>Encarregado pelo tratamento de dados pessoais: ${escapar(encarregado)}. Use o canal de privacidade acima para falar com ele.</p>` : '',
    loja: loja ? `<p>Para tratar de uma compra na <strong>${escapar(loja.nome)}</strong>, ${telefone ? `<a href="https://wa.me/55${telefone}" rel="noreferrer">fale com a loja pelo WhatsApp</a> ou ` : ''}informe o nome da loja ao canal de privacidade da plataforma.</p>` : '',
    voltar: loja ? `<a href="loja.html?loja=${encodeURIComponent(slug)}">Voltar à loja</a>` : '<a href="index.html">Voltar à JoinLoja</a>',
  };
  res.set('Cache-Control', 'no-store').type('html').send(modelo.replace(/{{(\w+)}}/g, (_, chave) => campos[chave]));
});
