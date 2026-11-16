const express=require('express'),bcrypt=require('bcryptjs'),pool=require('../db');
const {lerToken}=require('../middlewares/auth');
const {validar,registrar}=require('../plataforma-admin');
const {httpError,asyncHandler,texto,validarSenha,emailValido}=require('../utils');
const {apagarImagem}=require('../middlewares/upload');
const router=express.Router();
router.use(asyncHandler(async(req,res,next)=>{res.set('Cache-Control','no-store');const t=lerToken(req);if(!t)throw httpError(401,'Entre na administração da plataforma.');req.admin=await validar(t);next();}));
async function tx(fn){const c=await pool.getConnection();try{await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback();if(e.code==='ER_DUP_ENTRY')throw httpError(409,'Este e-mail já está em uso.');throw e;}finally{c.release();}}
function idLoja(req){const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)throw httpError(400,'Loja inválida.');return id;}
async function loja(c,id,travar=false){const [[s]]=await c.query('SELECT id,nome,slug,lojista_id,ativa FROM lojas WHERE id=?'+(travar?' FOR UPDATE':''),[id]);if(!s)throw httpError(404,'Loja não encontrada.');return s;}
router.get('/sessao',(req,res)=>res.json({administrador:{id:req.admin.id,nome:req.admin.nome,email:req.admin.email}}));
router.get('/resumo',asyncHandler(async(req,res)=>{
  const [[s]]=await pool.query('SELECT COUNT(*) total,COALESCE(SUM(s.ativa=1 AND l.ativo=1),0) ativas,COALESCE(SUM(s.ativa=0 OR l.ativo=0),0) suspensas FROM lojas s JOIN lojistas l ON l.id=s.lojista_id');
  const [[l]]=await pool.query('SELECT COUNT(*) total FROM lojistas');const [[p]]=await pool.query('SELECT COUNT(*) total FROM produtos');
  const [[o]]=await pool.query("SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN status IN ('pago','enviado','entregue') AND COALESCE(mp_status,'') NOT IN ('refunded','charged_back') AND alerta_pagamento IS NULL THEN total ELSE 0 END),0) vendas FROM pedidos");
  res.json({lojas:s.total,ativas:Number(s.ativas),suspensas:Number(s.suspensas),lojistas:l.total,produtos:p.total,pedidos:o.total,vendas:o.vendas});
}));
router.get('/lojas',asyncHandler(async(req,res)=>{
  const q=texto(req.query.q,100),where=['1=1'],args=[];
  if(q){where.push('(s.nome LIKE ? OR s.slug LIKE ? OR l.nome LIKE ? OR l.email LIKE ?)');args.push(...Array(4).fill('%'+q+'%'));}
  if(req.query.status==='ativas')where.push('s.ativa=1 AND l.ativo=1');
  if(req.query.status==='suspensas')where.push('(s.ativa=0 OR l.ativo=0)');
  const filtro=where.join(' AND ');const [[n]]=await pool.query(`SELECT COUNT(*) total FROM lojas s JOIN lojistas l ON l.id=s.lojista_id WHERE ${filtro}`,args);
  const paginas=Math.max(1,Math.ceil(n.total/20)),pagina=Math.min(paginas,Math.max(1,Number.parseInt(req.query.pagina,10)||1));
  const [lojas]=await pool.query(`SELECT s.id,s.nome,s.slug,s.ativa,s.motivo_suspensao,s.logo_url,s.cidade,s.criado_em,l.nome lojista_nome,l.email lojista_email,l.email_confirmado,l.ativo lojista_ativo,
    (SELECT COUNT(*) FROM produtos p WHERE p.loja_id=s.id) produtos,(SELECT COUNT(*) FROM pedidos pe WHERE pe.loja_id=s.id) pedidos
    FROM lojas s JOIN lojistas l ON l.id=s.lojista_id WHERE ${filtro} ORDER BY s.id DESC LIMIT 20 OFFSET ?`,[...args,(pagina-1)*20]);res.json({lojas,total:n.total,pagina,paginas});
}));
router.get('/lojas/:id',asyncHandler(async(req,res)=>{
  const [[s]]=await pool.query(`SELECT s.id,s.nome,s.slug,s.descricao,s.cidade,s.whatsapp,s.ativa,s.motivo_suspensao,s.criado_em,l.id lojista_id,l.nome lojista_nome,l.email lojista_email,l.email_confirmado,l.ativo lojista_ativo,
    (SELECT COUNT(*) FROM lojas outras WHERE outras.lojista_id=l.id) lojas_do_lojista,
    (s.mp_access_token IS NOT NULL AND s.mp_access_token<>'') pagamento_online FROM lojas s JOIN lojistas l ON l.id=s.lojista_id WHERE s.id=?`,[idLoja(req)]);
  if(!s)throw httpError(404,'Loja não encontrada.');res.json(s);
}));
router.patch('/lojas/:id',asyncHandler(async(req,res)=>{
  const id=idLoja(req),b=req.body,nome=texto(b.nome,120),cidade=texto(b.cidade,80);
  if(nome.length<2||!cidade)throw httpError(400,'Preencha o nome da loja e a cidade.');
  await tx(async c=>{await loja(c,id,true);await c.query('UPDATE lojas SET nome=?,descricao=?,cidade=?,whatsapp=? WHERE id=?',[nome,texto(b.descricao,255),cidade,texto(b.whatsapp,30),id]);await registrar(c,req.admin.id,id,'Alterou cadastro da loja');});res.json({ok:true});
}));
router.patch('/lojas/:id/status',asyncHandler(async(req,res)=>{
  const id=idLoja(req),ativa=req.body.ativa,motivo=texto(req.body.motivo,255);
  if(typeof ativa!=='boolean'||(!ativa&&motivo.length<5))throw httpError(400,'Para suspender, informe um motivo com pelo menos 5 caracteres.');
  await tx(async c=>{await loja(c,id,true);await c.query('UPDATE lojas SET ativa=?,motivo_suspensao=? WHERE id=?',[ativa?1:0,ativa?null:motivo,id]);await registrar(c,req.admin.id,id,ativa?'Reativou loja':'Suspendeu loja',ativa?null:motivo);});res.json({ok:true});
}));
router.post('/lojas/:id/gerenciar',asyncHandler(async(req,res)=>{
  const id=idLoja(req),s=await loja(pool,id);const [[dono]]=await pool.query('SELECT nome,email FROM lojistas WHERE id=?',[s.lojista_id]);
  await registrar(pool,req.admin.id,id,'Abriu gestão da loja');res.json({loja:{id:s.id,nome:s.nome,slug:s.slug},lojista:dono});
}));
router.post('/lojas/:id/encerrar-acessos',asyncHandler(async(req,res)=>{
  const id=idLoja(req);await tx(async c=>{const s=await loja(c,id,true);await c.query('UPDATE lojistas SET versao_sessao=versao_sessao+1 WHERE id=?',[s.lojista_id]);await registrar(c,req.admin.id,id,'Encerrou sessões do lojista');});res.json({ok:true});
}));
router.get('/auditoria',asyncHandler(async(req,res)=>{
  const [rows]=await pool.query('SELECT a.id,a.acao,a.detalhes,a.criado_em,a.loja_id,COALESCE(s.nome,a.loja_referencia) loja_nome,u.email administrador FROM auditoria_plataforma a LEFT JOIN lojas s ON s.id=a.loja_id LEFT JOIN administradores_plataforma u ON u.id=a.administrador_id ORDER BY a.id DESC LIMIT 100');res.json(rows);
}));
async function titular(c,id){const s=await loja(c,id,true);const [[u]]=await c.query('SELECT * FROM lojistas WHERE id=? FOR UPDATE',[s.lojista_id]);if(!u)throw httpError(404,'Lojista não encontrado.');return{s,u};}
async function limparSolicitacoes(c,id){await c.query("DELETE FROM codigos_conta WHERE tipo='lojista' AND usuario_id=?",[id]);await c.query("DELETE FROM tokens_conta WHERE tipo='lojista' AND usuario_id=?",[id]);}
router.patch('/lojas/:id/lojista',asyncHandler(async(req,res)=>{
  const id=idLoja(req),nome=texto(req.body.nome,120),email=texto(req.body.email,160).toLowerCase();
  if(nome.length<2||!emailValido(email)||String(req.body.email||'').trim().length>160||typeof req.body.emailConfirmado!=='boolean')throw httpError(400,'Confira nome, e-mail e a confirmação do cadastro.');
  await tx(async c=>{
    const {u}=await titular(c,id);
    const [[admin]]=await c.query('SELECT id FROM administradores_plataforma WHERE email=?',[email]);
    const [[duplicado]]=await c.query('SELECT id FROM lojistas WHERE email=? AND id<>?',[email,u.id]);
    if((admin&&email!==u.email.toLowerCase())||duplicado)throw httpError(409,'Este e-mail já está em uso ou reservado para a administração.');
    const revogar=email!==u.email.toLowerCase()||Number(req.body.emailConfirmado)!==u.email_confirmado;
    await c.query('UPDATE lojistas SET nome=?,email=?,email_confirmado=?,versao_sessao=versao_sessao+? WHERE id=?',[nome,email,req.body.emailConfirmado?1:0,revogar?1:0,u.id]);
    if(revogar)await limparSolicitacoes(c,u.id);
    await registrar(c,req.admin.id,id,'Alterou dados do lojista',`Lojista #${u.id}; e-mail: ${u.email} → ${email}; confirmado: ${req.body.emailConfirmado?'sim':'não'}`);
  });res.json({ok:true});
}));
router.post('/lojas/:id/lojista/senha',require('../middlewares/limites').auth,asyncHandler(async(req,res)=>{
  const id=idLoja(req),nova=validarSenha(req.body.novaSenha);if(nova!==req.body.confirmarSenha)throw httpError(400,'As senhas não coincidem.');
  const hash=await bcrypt.hash(nova,12);
  await tx(async c=>{const {u}=await titular(c,id);await c.query('UPDATE lojistas SET senha_hash=?,versao_sessao=versao_sessao+1 WHERE id=?',[hash,u.id]);await limparSolicitacoes(c,u.id);await registrar(c,req.admin.id,id,'Redefiniu senha do lojista',`Lojista #${u.id}; sessões e códigos anteriores invalidados.`);});res.json({ok:true});
}));
router.patch('/lojas/:id/lojista/status',asyncHandler(async(req,res)=>{
  const id=idLoja(req),ativo=req.body.ativo,motivo=texto(req.body.motivo,255);
  if(typeof ativo!=='boolean'||(!ativo&&motivo.length<5))throw httpError(400,'Informe o motivo da desativação (mínimo de 5 caracteres).');
  await tx(async c=>{const {u}=await titular(c,id);await c.query('UPDATE lojistas SET ativo=?,versao_sessao=versao_sessao+1 WHERE id=?',[ativo?1:0,u.id]);await limparSolicitacoes(c,u.id);await registrar(c,req.admin.id,id,ativo?'Reativou conta do lojista':'Desativou conta do lojista',`Lojista #${u.id}. ${motivo}`);});res.json({ok:true});
}));
router.delete('/lojas/:id',require('../middlewares/limites').auth,asyncHandler(async(req,res)=>{
  const id=idLoja(req),excluirLojista=req.body.excluirLojista;
  if(typeof excluirLojista!=='boolean')throw httpError(400,'Escolha se deseja excluir apenas a loja ou também o lojista.');
  const fotos=await tx(async c=>{
    const [[a]]=await c.query('SELECT senha_hash,versao_sessao,ativo FROM administradores_plataforma WHERE id=? FOR UPDATE',[req.admin.id]);
    if(!a.ativo||a.versao_sessao!==req.admin.versao_sessao)throw httpError(401,'Entre novamente.');
    if(!(await bcrypt.compare(String(req.body.senhaAdmin||''),a.senha_hash)))throw httpError(403,'A senha administrativa está incorreta.');
    const {s,u}=await titular(c,id);
    if(!excluirLojista){const [demais]=await c.query('SELECT id FROM lojas WHERE lojista_id=? ORDER BY id FOR UPDATE',[u.id]);if(demais.length<2)throw httpError(409,'Esta é a última loja do titular. Escolha excluir também o lojista ou desative a conta para preservar os dados.');}
    const esperado=excluirLojista?'EXCLUIR LOJISTA '+u.email:'EXCLUIR '+s.slug;
    if(req.body.confirmacao!==esperado)throw httpError(400,'Digite a confirmação exatamente como aparece na tela.');
    const [alvos]=excluirLojista?await c.query('SELECT id,nome,slug,logo_url,favicon_url FROM lojas WHERE lojista_id=? ORDER BY id FOR UPDATE',[u.id]):await c.query('SELECT id,nome,slug,logo_url,favicon_url FROM lojas WHERE id=? FOR UPDATE',[id]);
    const ids=alvos.map(x=>x.id);
    const [pendentes]=await c.query("SELECT id FROM pedidos WHERE loja_id IN (?) AND (status IN ('novo','pago','enviado') OR (status='cancelado' AND mp_status IN ('approved','authorized','in_process','in_mediation'))) LIMIT 1 FOR UPDATE",[ids]);
    if(pendentes.length)throw httpError(409,'Há pedidos em andamento ou pagamentos para conferir. Resolva-os antes de excluir; você pode suspender a loja ou desativar a conta agora.');
    const imagens=[];
    for(const alvo of alvos){
      const [urls]=await c.query(`SELECT imagem_url url FROM produtos WHERE loja_id=? UNION SELECT i.url FROM produto_imagens i JOIN produtos p ON p.id=i.produto_id WHERE p.loja_id=? UNION SELECT imagem_url url FROM categorias WHERE loja_id=? UNION SELECT imagem_url url FROM banners WHERE loja_id=?`,[alvo.id,alvo.id,alvo.id,alvo.id]);
      for(const url of [alvo.logo_url,alvo.favicon_url,...urls.map(x=>x.url)])if(url)imagens.push({url,id:alvo.id});
      await c.query('UPDATE auditoria_plataforma SET loja_referencia=? WHERE loja_id=? AND loja_referencia IS NULL',[(alvo.nome+' /'+alvo.slug).slice(0,255),alvo.id]);
      await registrar(c,req.admin.id,alvo.id,excluirLojista?'Excluiu loja e titular':'Excluiu loja',`Loja #${alvo.id} /${alvo.slug}; titular #${u.id} ${u.email}. Exclusão permanente solicitada no painel.`);
    }
    if(excluirLojista){await limparSolicitacoes(c,u.id);await c.query('DELETE FROM lojistas WHERE id=?',[u.id]);await registrar(c,req.admin.id,null,'Excluiu conta do lojista',`Lojista #${u.id}: ${u.nome} (${u.email}); ${alvos.length} loja(s).`);}
    else await c.query('DELETE FROM lojas WHERE id=?',[id]);
    return imagens;
  });
  for(const foto of fotos)apagarImagem(foto.url,foto.id);
  res.json({ok:true});
}));
router.post('/senha',require('../middlewares/limites').auth,asyncHandler(async(req,res)=>{
  const nova=validarSenha(req.body.novaSenha);if(nova!==req.body.confirmarSenha)throw httpError(400,'As senhas não coincidem.');
  await tx(async c=>{const [[u]]=await c.query('SELECT senha_hash,versao_sessao FROM administradores_plataforma WHERE id=? FOR UPDATE',[req.admin.id]);
    if(u.versao_sessao!==req.admin.versao_sessao)throw httpError(401,'Entre novamente.');
    if(!(await bcrypt.compare(String(req.body.atual||''),u.senha_hash)))throw httpError(400,'A senha atual está incorreta.');
    await c.query('UPDATE administradores_plataforma SET senha_hash=?,versao_sessao=versao_sessao+1 WHERE id=?',[await bcrypt.hash(nova,12),req.admin.id]);await registrar(c,req.admin.id,null,'Alterou a própria senha');});res.json({ok:true,message:'Senha alterada. Entre novamente.'});
}));
module.exports=router;
