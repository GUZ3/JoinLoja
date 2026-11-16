const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('./db');
const email = require('./email');
const env = require('./config/env');
const { httpError, emailValido } = require('./utils');

const tabela = tipo => tipo === 'lojista' ? 'lojistas' : 'clientes';
const resumo = (tipo,id,finalidade,codigo) => crypto.createHmac('sha256',env.jwtSecret).update(JSON.stringify([tipo,id,finalidade,codigo])).digest('hex');
const erroCodigo = () => httpError(400,'Código inválido, vencido ou com tentativas esgotadas. Confira o e-mail e solicite outro código.');

async function enviar(tipo, usuario, finalidade) {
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
  try {
    await email.enviar({para:usuario.email,assunto:finalidade==='recuperar'?'JoinLoja — código para recuperar senha':'JoinLoja — código para confirmar e-mail',
      texto:`Seu código para ${finalidade==='recuperar'?'recuperar a senha':'confirmar seu e-mail'} é:\n\n${codigo}\n\nDigite os 8 números na tela da JoinLoja em que você fez a solicitação.\nVálido por 10 minutos, uma única vez. Um novo envio substitui o código anterior.\nNão compartilhe este código com ninguém. Se não foi você, ignore esta mensagem.`});
  } catch(err) {
    await pool.query('DELETE FROM codigos_conta WHERE tipo=? AND usuario_id=? AND finalidade=? AND codigo_hash=?',[tipo,usuario.id,finalidade,hash]);
    throw err;
  }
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
