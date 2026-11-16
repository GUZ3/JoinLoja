const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs');
const path=require('path');
const vm=require('vm');

function ambiente(painel=true,hash='') {
  const memoria=new Map(),pedidos=[];
  const c={URLSearchParams,TypeError,location:{pathname:painel?'/admin.html':'/loja.html',search:painel?'':'?loja=loja-teste',hash},sessionStorage:{getItem:k=>memoria.get(k)||null,setItem:(k,v)=>memoria.set(k,v),removeItem:k=>memoria.delete(k)},document:{querySelectorAll:()=>[],createElement:()=>({setAttribute(){},textContent:''})},JL:{auth:{tela:d=>d},senha:{campo:d=>`<input name="${d.name}" autocomplete="${d.autocomplete}">`}},Admin:{abaAuth(){c.tela=c.JL.conta.telaLink()}},Store:{data:{getStore:()=>({slug:'loja-teste'})},router:{render(){c.tela=c.JL.conta.telaLink()}}},fetch:async(url,opcoes)=>{
    if(url==='/api/config')return{ok:true,json:async()=>({modoEmail:'smtp'})};
    pedidos.push({url,body:JSON.parse(opcoes.body)});return{ok:!c.falhar,json:async()=>c.falhar?{error:'Código inválido.'}:{message:'Solicitação concluída.'}};
  }};
  c.history={replaceState:(_a,_b,url)=>{c.location.hash=url.includes('#')?'#'+url.split('#')[1]:''}};
  vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/comum/conta.js'),'utf8'),c);
  return{c,memoria,pedidos};
}
function form(campos={}) {
  const erro={classList:{remove(){},add(){erro.mostrou=true}},textContent:''};
  const aviso={textContent:''};
  const f={elements:{},querySelector:s=>s==='.jl-auth-erro'?erro:aviso,querySelectorAll:()=>[],reportValidity:()=>true,replaceWith(){f.concluido=true}};
  for(const [nome,value]of Object.entries(campos))f.elements[nome]={value,reportValidity:()=>true};
  f.closest=()=>f;
  return{f,erro};
}
const evento=f=>({preventDefault(){},target:f});

test('tela de confirmação recebe o e-mail e pede código, sem salvar o código no navegador',async()=>{
  const {c,memoria,pedidos}=ambiente();
  c.JL.conta.abrirCodigo('pessoa@example.com','confirmar');
  assert.match(c.tela.corpo,/name="codigo"/);assert.match(c.tela.corpo,/autocomplete="one-time-code"/);assert.doesNotMatch(c.tela.corpo,/name="senha"/);
  const {f}=form({email:'pessoa@example.com',codigo:'00000007',acao:'confirmar'});
  await c.JL.conta.concluir(evento(f));
  assert.equal(pedidos[0].url,'/api/auth/confirmar-email');assert.deepEqual(pedidos[0].body,{email:'pessoa@example.com',codigo:'00000007'});
  assert.equal(c.tela.titulo,'E-mail confirmado com sucesso');assert.doesNotMatch(c.tela.corpo,/<form|name="codigo"/);assert.equal(memoria.size,0);assert.doesNotMatch(c.location.hash,/00000007/);
});

test('reenvio de recuperação não exige código nem senha e mostra os campos para nova senha',async()=>{
  const {c,pedidos,memoria}=ambiente();
  const {f}=form({email:'pessoa@example.com',acao:'recuperar',codigo:'',senha:'',senha2:''});
  f.reportValidity=()=>{throw Error('Reenvio não deve validar a senha ou o código.');};
  await c.JL.conta.solicitar(evento(f));
  assert.equal(pedidos[0].url,'/api/auth/esqueci-senha');assert.deepEqual(pedidos[0].body,{email:'pessoa@example.com'});
  assert.match(c.tela.corpo,/name="senha"/);assert.match(c.tela.corpo,/name="senha2"/);
  assert.deepEqual(JSON.parse([...memoria.values()][0]),{email:'pessoa@example.com',acao:'recuperar'});
});

test('recuperação do cliente envia e-mail, código e senhas para a loja correta',async()=>{
  const {c,pedidos}=ambiente(false);c.JL.conta.abrirCodigo('cliente@example.com','recuperar');
  const {f}=form({email:'cliente@example.com',acao:'recuperar',codigo:'12345678',senha:'Outra@1234',senha2:'Outra@1234'});
  await c.JL.conta.concluir(evento(f));
  assert.equal(pedidos[0].url,'/api/lojas/loja-teste/clientes/redefinir-senha');
  assert.deepEqual(pedidos[0].body,{email:'cliente@example.com',codigo:'12345678',novaSenha:'Outra@1234',confirmarSenha:'Outra@1234'});
  assert.equal(c.tela.titulo,'Senha alterada com sucesso');assert.match(c.tela.corpo,/loja.html\?loja=loja-teste#\/login/);
});

test('código incorreto mantém o formulário e mostra o erro para permitir corrigir',async()=>{
  const {c}=ambiente();c.JL.conta.abrirCodigo('pessoa@example.com','confirmar');c.falhar=true;
  const {f,erro}=form({email:'pessoa@example.com',acao:'confirmar',codigo:'12345678'});
  await c.JL.conta.concluir(evento(f));assert.equal(f.concluido,undefined);assert.equal(erro.mostrou,true);assert.equal(erro.textContent,'Código inválido.');
});

test('link antigo malformado permite usar um código novo sem reenviar o token inválido',async()=>{
  const {c,pedidos}=ambiente(true,'#/validar-conta?acao=confirmar&token=ruim');
  assert.equal(c.location.hash,'#/validar-conta');c.JL.conta.telaLink();
  const {f}=form({email:'pessoa@example.com',acao:'confirmar',codigo:'12345678'});
  await c.JL.conta.concluir(evento(f));assert.equal(pedidos[0].body.token,undefined);assert.equal(pedidos[0].body.codigo,'12345678');
});

test('ao concluir, remove título e instruções do código e permite iniciar outra solicitação',async()=>{
  for(const painel of [true,false]){
    for(const acao of ['confirmar','recuperar']){
      const {c}=ambiente(painel);
      c.JL.conta.abrirCodigo('pessoa@example.com',acao,'Se existir uma conta, você receberá um código. Confira também o spam.');
      assert.match(c.tela.corpo,/Se existir/);
      const {f}=form({email:'pessoa@example.com',acao,codigo:'12345678',senha:'Outra@1234',senha2:'Outra@1234'});
      await c.JL.conta.concluir(evento(f));
      assert.doesNotMatch(JSON.stringify(c.tela),/Se existir|Digite o código|10 minutos|Reenviar|name="senha"|<form/);
      assert.match(c.tela.corpo,/Entrar na minha conta/);
      c.JL.conta.abrirCodigo('pessoa@example.com','confirmar');
      assert.match(c.tela.corpo,/name="codigo"/);assert.equal(c.tela.titulo,'Confirmar e-mail com código');
    }
  }
});
