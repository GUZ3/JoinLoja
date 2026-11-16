const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('./db');
const email = require('./email');
const { httpError, emailValido, validarSenha, asyncHandler } = require('./utils');

const tabela = (tipo) => tipo === 'lojista' ? 'lojistas' : 'clientes';
const digest = (token) => crypto.createHash('sha256').update(token).digest('hex');
const codigos = require('./codigos-conta');
const mensagem = 'Se existir uma conta com esse e-mail, você receberá um código de 8 números. Confira também o spam e aguarde um minuto antes de pedir outro. Use o e-mail do seu cadastro na JoinLoja.';

function respostaCadastro(rotulo, modo) {
  const orientacao = modo === 'local'
    ? 'Em desenvolvimento sem serviço de e-mail, o código de confirmação aparece no terminal. Nenhum e-mail foi enviado.'
    : modo === 'smtp'
      ? 'Digite o código de 8 números recebido por e-mail antes de entrar. Ele vale por 10 minutos. Confira também a pasta de spam.'
      : 'Não foi possível enviar a confirmação agora. Tente Reenviar confirmação de cadastro em alguns minutos.';
  return { requerConfirmacao: true, modoEnvio: modo, message: `${rotulo} criada. ${orientacao}` };
}

async function prepararEnvio() {
  try { return await email.preparar(); }
  catch (e) {
    console.error('[email] Serviço indisponível. Código:', e.code || 'EMAIL_CONFIG');
    throw httpError(503, 'O envio de e-mails está indisponível no momento. Tente novamente em alguns minutos.');
  }
}

const enviarCodigo = (tipo,usuario,finalidade) => codigos.enviar(tipo,usuario,finalidade);

// Compatibilidade apenas com links já enviados pela versão anterior.
async function consumir(tipo, token, finalidade, senha, lojaId) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) throw httpError(400, 'Link inválido ou vencido. Solicite outro.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[t]] = await conn.query('SELECT * FROM tokens_conta WHERE token_hash = ? AND tipo = ? AND finalidade = ? AND expira_em > NOW() FOR UPDATE', [digest(token), tipo, finalidade]);
    if (!t) throw httpError(400, 'Link inválido ou vencido. Solicite outro.');
    const [[u]] = await conn.query(`SELECT * FROM ${tabela(tipo)} WHERE id = ? FOR UPDATE`, [t.usuario_id]);
    if (!u || (tipo==='lojista' && !u.ativo) || (tipo === 'cliente' && u.loja_id !== lojaId)) throw httpError(400, 'Link inválido ou vencido. Solicite outro.');
    if (finalidade === 'recuperar') {
      await conn.query(`UPDATE ${tabela(tipo)} SET senha_hash = ?, versao_sessao = versao_sessao + 1, email_confirmado = 1 WHERE id = ?`, [await bcrypt.hash(senha, 10), u.id]);
      // Recuperar a senha prova a posse do e-mail e invalida todos os links antigos da conta.
      await conn.query('DELETE FROM tokens_conta WHERE tipo = ? AND usuario_id = ?', [tipo, u.id]);
      await conn.query('DELETE FROM codigos_conta WHERE tipo=? AND usuario_id=?',[tipo,u.id]);
    } else {
      await conn.query(`UPDATE ${tabela(tipo)} SET email_confirmado = 1 WHERE id = ?`, [u.id]);
      await conn.query('DELETE FROM tokens_conta WHERE tipo = ? AND usuario_id = ? AND finalidade = ?', [tipo, u.id, finalidade]);
      await conn.query('DELETE FROM codigos_conta WHERE tipo=? AND usuario_id=? AND finalidade=?',[tipo,u.id,finalidade]);
    }
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

function rotasConta(router, tipo) {
  const limite = require('./middlewares/limites').auth;
  for (const [rota, finalidade] of [['esqueci-senha', 'recuperar'], ['reenviar-confirmacao', 'confirmar']]) {
    router.post('/' + rota, limite, asyncHandler(async (req, res) => {
      const endereco = String(req.body.email || '').trim().toLowerCase();
      if (!emailValido(endereco)) throw httpError(400, 'Informe um e-mail válido.');
      const modo = await prepararEnvio();
      const filtro = tipo === 'cliente' ? ' AND loja_id = ?' : '';
      const args = tipo === 'cliente' ? [endereco, req.loja.id] : [endereco];
      const [[u]] = await pool.query(`SELECT * FROM ${tabela(tipo)} WHERE email = ?${filtro}`, args);
      if (u && (tipo!=='lojista'||u.ativo) && (finalidade !== 'confirmar' || !u.email_confirmado)) {
        try { await enviarCodigo(tipo, u, finalidade); }
        catch (e) {
          console.error('[email] Falha de envio. Código:', e.code || 'EMAIL_SEND');
          throw httpError(503, 'Não foi possível enviar o código agora. Tente novamente em alguns minutos.');
        }
      }
      res.json({ ok: true, modoEnvio: modo, message: modo === 'local'
        ? 'Modo local sem serviço de e-mail: se existir uma conta com esse e-mail, o código aparece no terminal do servidor. Nenhum e-mail foi enviado. Aguarde um minuto antes de pedir outro.'
        : mensagem });
    }));
  }
  router.post('/redefinir-senha', limite, asyncHandler(async (req, res) => {
    const senha = validarSenha(req.body.novaSenha);
    if (senha !== req.body.confirmarSenha) throw httpError(400, 'As senhas não coincidem.');
    if (req.body.token && req.body.codigo===undefined) await consumir(tipo, req.body.token, 'recuperar', senha, req.loja?.id);
    else await codigos.consumir(tipo,req.body.email,req.body.codigo,'recuperar',senha,req.loja?.id);
    res.json({ ok: true, message: 'Senha alterada. Entre novamente em sua conta.' });
  }));
  router.post('/confirmar-email', limite, asyncHandler(async (req, res) => {
    if (req.body.token && req.body.codigo===undefined) await consumir(tipo, req.body.token, 'confirmar', null, req.loja?.id);
    else await codigos.consumir(tipo,req.body.email,req.body.codigo,'confirmar',null,req.loja?.id);
    res.json({ ok: true, message: 'E-mail confirmado. Você já pode entrar.' });
  }));
}

module.exports = { enviarCodigo, consumir, rotasConta, respostaCadastro };
