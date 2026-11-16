const pool=require('./db');
const {httpError}=require('./utils');

async function validar(dados) {
  if (!dados || dados.tipo!=='supremo') throw httpError(403,'Acesso exclusivo à administração da plataforma.');
  const [[u]]=await pool.query('SELECT id,nome,email,versao_sessao,ativo FROM administradores_plataforma WHERE id=?',[dados.id]);
  if (!u || !u.ativo || dados.versao!==u.versao_sessao) throw httpError(401,'Sessão administrativa inválida. Entre novamente.');
  return u;
}
async function registrar(conn,adminId,lojaId,acao,detalhes=null) {
  let referencia=null;
  if(lojaId){const [[s]]=await conn.query('SELECT nome,slug FROM lojas WHERE id=?',[lojaId]);if(s)referencia=(s.nome+' /'+s.slug).slice(0,255);}
  await conn.query('INSERT INTO auditoria_plataforma (administrador_id,loja_id,acao,detalhes,loja_referencia) VALUES (?,?,?,?,?)',[adminId,lojaId,acao,String(detalhes||'').slice(0,500)||null,referencia]);
}
module.exports={validar,registrar};
