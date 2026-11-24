const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('./db');
const email = require('./email');
const env = require('./config/env');
const { httpError, emailValido } = require('./utils');

const tabela = tipo => tipo === 'lojista' ? 'lojistas' : tipo === 'joinloja' ? 'contas_clientes' : 'clientes';
const resumo = (tipo,id,finalidade,codigo) => crypto.createHmac('sha256',env.jwtSecret).update(JSON.stringify([tipo,id,finalidade,codigo])).digest('hex');
const erroCodigo = () => httpError(400,'Código inválido, vencido ou com tentativas esgotadas. Confira o e-mail e solicite outro código.');

function mensagemCodigo(finalidade, codigo) {
  const recuperar = finalidade === 'recuperar';
  const assunto = recuperar ? 'JoinLoja — código para recuperar senha' : 'JoinLoja — código para confirmar e-mail';
  const abertura = `Seu código para ${recuperar ? 'recuperar a senha' : 'confirmar seu e-mail'} é:`;
  const instrucao = 'Digite os 8 números na tela da JoinLoja em que você fez a solicitação.';
  const validade = 'Válido por 10 minutos, uma única vez. Um novo envio substitui o código anterior.';
  const aviso = 'Não compartilhe este código com ninguém. Se não foi você, ignore esta mensagem.';
  const texto = `${abertura}\n\n${codigo}\n\n${instrucao}\n${validade}\n${aviso}`;
  const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;padding:16px;background:#f6f8fa">
  <div style="max-width:460px;margin:12px auto;padding:24px;background:#ffffff;border:1px solid #dde3e8;border-radius:8px;font:16px/1.5 Arial,sans-serif;color:#202630">
    <p style="margin:0 0 20px;font-size:18px;font-weight:bold;color:#00578a">JoinLoja</p>
    <p style="margin:0 0 12px">${abertura}</p>
    <p style="margin:0 0 16px;padding:12px;background:#edf4f8;border-radius:4px;text-align:center;color:#163e58;font:bold 28px/1.3 monospace;letter-spacing:3px">${codigo}</p>
    <p style="margin:0 0 8px">${instrucao}</p>
    <p style="margin:0">${validade}</p>
    <p style="margin:20px 0 0;padding-top:12px;border-top:1px solid #dde3e8;font-size:14px;color:#495763">${aviso}</p>
  </div>
</body></html>`;
  return { assunto, texto, html };
}

async function enviar(tipo, usuario, finalidade, { aguardarEntrega = true } = {}) {
  const modo = await email.preparar();
  const conn = await pool.getConnection();
  let codigo, hash;
  try {
    await conn.beginTransaction();
    const [[conta]]=await conn.query(`SELECT * FROM ${tabela(tipo)} WHERE id=? FOR UPDATE`,[usuario.id]);
    if (!conta || conta.email.toLowerCase()!==usuario.email.toLowerCase()) throw httpError(400,'Conta inválida.');
    if(tipo==='lojista'&&!conta.ativo)throw httpError(400,'Conta indisponível.');
    const [[recente]]=await conn.query('SELECT 1 FROM codigos_conta WHERE tipo=? AND usuario_id=? AND finalidade=? AND criado_em>DATE_SUB(NOW(),INTERVAL 1 MINUTE)',[tipo,usuario.id,finalidade]);
    if (!recente) {
      codigo=crypto.randomInt(0,100000000).toString().padStart(8,'0');
      hash=resumo(tipo,usuario.id,finalidade,codigo);
      await conn.query(`INSERT INTO codigos_conta (tipo,usuario_id,finalidade,codigo_hash,expira_em,tentativas,criado_em)
        VALUES (?,?,?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE),0,NOW())
        ON DUPLICATE KEY UPDATE codigo_hash=VALUES(codigo_hash),expira_em=VALUES(expira_em),tentativas=0,criado_em=NOW()`,[tipo,usuario.id,finalidade,hash]);
    }
    await conn.commit();
  } catch(err) {await conn.rollback();throw err;}
  finally {conn.release();}
  if (!codigo) return modo;
  const entrega = email.enviar({ para: usuario.email, ...mensagemCodigo(finalidade, codigo) });
  const resultado = entrega.catch(async err => {
    await pool.query('DELETE FROM codigos_conta WHERE tipo=? AND usuario_id=? AND finalidade=? AND codigo_hash=?',[tipo,usuario.id,finalidade,hash]);
    throw err;
  });
  if (aguardarEntrega) await resultado;
  else resultado.catch(err => console.error('[email] Falha de entrega:', err.code || 'EMAIL_SEND'));
  return modo;
}

async function consumir(tipo, endereco, codigo, finalidade, senha, lojaId) {
  const emailConta=String(endereco||'').trim().toLowerCase();
  if (!emailValido(emailConta) || typeof codigo!=='string' || !/^\d{8}$/.test(codigo)) throw erroCodigo();
  const conn=await pool.getConnection();
  let invalido=false;
  try {
    await conn.beginTransaction();
    const filtro=tipo==='cliente'?' AND loja_id=?':'';
    const args=tipo==='cliente'?[emailConta,lojaId]:[emailConta];
    const [[u]]=await conn.query(`SELECT * FROM ${tabela(tipo)} WHERE email=?${filtro} FOR UPDATE`,args);
    if (!u || (tipo==='lojista'&&!u.ativo)) invalido=true;
    else {
      const [[c]]=await conn.query('SELECT *,expira_em>NOW() AS valido FROM codigos_conta WHERE tipo=? AND usuario_id=? AND finalidade=? FOR UPDATE',[tipo,u.id,finalidade]);
      if (!c || !c.valido || c.tentativas>=5) invalido=true;
      else if (!crypto.timingSafeEqual(Buffer.from(c.codigo_hash,'hex'),Buffer.from(resumo(tipo,u.id,finalidade,codigo),'hex'))) {
        await conn.query('UPDATE codigos_conta SET tentativas=tentativas+1 WHERE tipo=? AND usuario_id=? AND finalidade=?',[tipo,u.id,finalidade]);
        invalido=true;
      } else {
        if (finalidade==='recuperar') {
          await conn.query(`UPDATE ${tabela(tipo)} SET senha_hash=?,versao_sessao=versao_sessao+1,email_confirmado=1 WHERE id=?`,[await bcrypt.hash(senha,10),u.id]);
          await conn.query('DELETE FROM codigos_conta WHERE tipo=? AND usuario_id=?',[tipo,u.id]);
          await conn.query('DELETE FROM tokens_conta WHERE tipo=? AND usuario_id=?',[tipo,u.id]);
        } else {
          await conn.query(`UPDATE ${tabela(tipo)} SET email_confirmado=1 WHERE id=?`,[u.id]);
          await conn.query('DELETE FROM codigos_conta WHERE tipo=? AND usuario_id=? AND finalidade=?',[tipo,u.id,finalidade]);
          await conn.query('DELETE FROM tokens_conta WHERE tipo=? AND usuario_id=? AND finalidade=?',[tipo,u.id,finalidade]);
        }
      }
    }
    // A tentativa errada precisa ser confirmada no banco, mesmo com resposta de erro.
    await conn.commit();
  } catch(err) {await conn.rollback();throw err;}
  finally {conn.release();}
  if (invalido) throw erroCodigo();
}

module.exports={enviar,consumir};
