const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { dataVenda, gerarCodigoPedido, inserirPedido, validarSenha } = require('../src/utils');
const { origemPublica } = require('../src/config/url');
const { validarOpcoes, modelosDoProduto } = require('../src/variacoes');
const { validarVariantes } = require('../src/variantes');

test('chaves locais sobrevivem ao reinício e são diferentes entre instalações', (t) => {
  const segredoLocal = require('../src/config/segredo-local');
  const criarPasta = () => fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'joinloja-chave-'));
  const pastas = [criarPasta(), criarPasta()];
  t.after(() => pastas.forEach(pasta => fs.rmSync(pasta, { recursive: true, force: true })));
  const chave = segredoLocal(pastas[0]);
  assert.match(chave, /^[a-f0-9]{96}$/);
  assert.equal(segredoLocal(pastas[0]), chave);
  assert.notEqual(segredoLocal(pastas[1]), chave);
});

test('tokens de pagamento antigos continuam legíveis após a troca da chave local', (t) => {
  const env = require('../src/config/env');
  const { cifrar, decifrar } = require('../src/crypto');
  const original = { jwtSecret: env.jwtSecret, mpChaveLegada: env.mpChaveLegada };
  const mpOriginal = process.env.MP_CRYPTO_KEY;
  t.after(() => {
    Object.assign(env, original);
    if (mpOriginal === undefined) delete process.env.MP_CRYPTO_KEY;
    else process.env.MP_CRYPTO_KEY = mpOriginal;
  });
  delete process.env.MP_CRYPTO_KEY;
  env.jwtSecret = 'chave-legada-de-teste';
  env.mpChaveLegada = null;
  const antigo = cifrar('conta-antiga');
  env.mpChaveLegada = env.jwtSecret;
  env.jwtSecret = require('node:crypto').randomBytes(48).toString('hex');
  assert.equal(decifrar(antigo), 'conta-antiga');
  const novo = cifrar('conta-nova');
  assert.equal(decifrar(novo), 'conta-nova');
  env.mpChaveLegada = null;
  assert.equal(decifrar(novo), 'conta-nova');
  assert.throws(() => decifrar(antigo));
});

test('e-mails de conta aceitam endereço individual e recusam listas ou nomes de exibição', async () => {
  const { emailValido } = require('../src/utils');
  assert.ok(emailValido('maria+loja@example.com.br'));
  for (const para of ['Maria <maria@example.com>', 'financeiro,maria@example.com', 'grupo:maria@example.com;', 'ana@example.com\r\nBcc: b@example.com']) {
    assert.equal(emailValido(para), false);
    await assert.rejects(require('../src/email').enviar({ para }), { code: 'EMAIL_ADDRESS' });
  }
});

test('validação exige cada combinação uma vez, preço monetário e estoque não negativo', () => {
  const p={modelos:'Azul,Branco'};
  const lista=[{modelo:'Azul',preco:50,estoque:1,sku:'A'},{modelo:'Branco',preco:70,estoque:0,sku:'B'}];
  assert.equal(validarVariantes(lista,p,[]).length,2);
  for(const mudanca of [{preco:Infinity},{preco:1.001},{estoque:-1},{estoque:1.5},{preco_antigo:40},{sku:'B'},{modelo:'Verde'},{imagem_url:'https://exemplo.com/imagem.png'},{ativo:'sim'}]) assert.throws(()=>validarVariantes([{...lista[0],...mudanca},lista[1]],p,[]));
  assert.throws(()=>validarVariantes([lista[0]],p,[]));
  assert.throws(()=>validarVariantes([lista[0],lista[0]],p,[]));
});

test('editor gera combinações sem multiplicar o estoque e limita listas excessivas antes de expandir', () => {
  const fonte=fs.readFileSync(path.join(__dirname,'../../frontend/assets/admin/admin.js'),'utf8');
  let grupos=[{nome:'Tamanho',valores:['P','M']},{nome:'Cor',valores:['Azul','Branco']}];
  const box={hidden:false,innerHTML:''},campos={preco:{value:50},preco_antigo:{value:''},estoque:{value:10}},f={elements:{namedItem:n=>campos[n]}};
  const c={esc:s=>String(s),galeria:[],lerCaracteristicas:()=>grupos,statusAuto(){},document:{querySelectorAll:()=>[],querySelector:()=>({value:'Único'}),getElementById:id=>id==='variantes-produto'?box:id==='usar-variantes'?{checked:true}:f}};
  vm.createContext(c);vm.runInContext(fonte.slice(fonte.indexOf('  let gruposProduto = [];'),fonte.indexOf('  const resumoOpcoes =')),c);
  assert.equal(c.modelosFormulario().length,4);c.desenharVariantes();
  assert.equal((box.innerHTML.match(/data-variante-campo="estoque" type="number"[^>]*value="0"/g)||[]).length,4);
  grupos=Array.from({length:3},(_,i)=>({nome:'Grupo '+i,valores:Array.from({length:20},(_,j)=>String(j))}));
  assert.equal(c.modelosFormulario().length,0);
});

test('tamanho e cor formam combinações completas e as opções antigas continuam válidas', () => {
  const opcoes = validarOpcoes([{nome:'Tamanho',valores:['P','M']},{nome:'Cor',valores:['Preto','Branco']}]);
  assert.deepEqual(modelosDoProduto({opcoes_json:JSON.stringify(opcoes)}), ['Tamanho: P | Cor: Preto','Tamanho: P | Cor: Branco','Tamanho: M | Cor: Preto','Tamanho: M | Cor: Branco']);
  assert.deepEqual(modelosDoProduto({modelos:'Preto,transparente'}), ['Preto','transparente']);
  assert.throws(() => validarOpcoes([{nome:'Cor',valores:['Preto','preto']}]));
  assert.throws(() => validarOpcoes([{nome:'Cor',valores:['Preto']},{nome:'cor',valores:['Branco']}]));
  assert.throws(() => validarOpcoes([{nome:'Cor',valores:['Preto | Branco']}]));
  assert.throws(() => validarOpcoes([{nome:'Cor',valores:[]}]));
  assert.throws(() => validarOpcoes([{nome:'A',valores:Array.from({length:12},(_,i)=>String(i))},{nome:'B',valores:Array.from({length:12},(_,i)=>String(i))}]));
});

test('fotos das opções aceitam apenas valores cadastrados e arquivos de upload', () => {
  const foto='/uploads/1/'+'a'.repeat(24)+'.png';
  const grupo={nome:'Cor',valores:['Azul'],imagens:{Azul:foto}};
  assert.deepEqual(validarOpcoes([grupo]),[grupo]);
  for(const imagens of [{Verde:foto},{Azul:'https://exemplo.com/foto.png'},{Azul:'/uploads/1/../../.env'},[]]) {
    assert.throws(()=>validarOpcoes([{...grupo,imagens}]));
  }
});

test('editor mantém associações ao reordenar a galeria e limpa a foto removida', () => {
  const fonte=fs.readFileSync(path.join(__dirname,'../../frontend/assets/admin/admin.js'),'utf8');
  const box={innerHTML:''},nome={value:'Cor'},valores={value:'Azul, Branco'};
  let seletores=[];
  const linha={querySelector:s=>s==='[data-opcao-valores]'?valores:s==='[data-opcao-nome]'?nome:box,querySelectorAll:()=>seletores};
  const contexto={galeria:['/azul.png','/branco.png'],esc:s=>s,document:{querySelectorAll:()=>[linha]}};
  vm.createContext(contexto);
  vm.runInContext(fonte.slice(fonte.indexOf('let gruposProduto = [];'),fonte.indexOf('  function atualizarResumoOpcoes()'))+`;gruposProduto=[{nome:'Cor',valores:['Azul','Branco'],imagens:{Azul:'/azul.png',Branco:'/branco.png'}}];`,contexto);
  contexto.atualizarFotosCaracteristicas();
  assert.match(box.innerHTML,/value="\/azul.png" selected/);
  seletores=[{dataset:{valor:'Azul'},value:'/azul.png'},{dataset:{valor:'Branco'},value:'/branco.png'}];
  contexto.galeria.reverse();contexto.atualizarFotosCaracteristicas();
  assert.match(box.innerHTML,/value="\/azul.png" selected>Foto 2/);
  assert.equal(contexto.lerCaracteristicas()[0].imagens.Azul,'/azul.png');
  contexto.galeria=['/branco.png'];contexto.atualizarFotosCaracteristicas();
  assert.doesNotMatch(box.innerHTML,/azul.png/);
  assert.equal(contexto.lerCaracteristicas()[0].imagens.Azul,undefined);
  seletores[1].value='';contexto.atualizarFotosCaracteristicas();
  assert.equal(contexto.lerCaracteristicas()[0].imagens,undefined);
});

test('cliente seleciona tamanho e cor independentemente e envia a combinação correta ao carrinho', () => {
  const produtos = [{id:1,name:'Camiseta',models:['Tamanho: P | Cor: Preto','Tamanho: P | Cor: Branco','Tamanho: M | Cor: Preto','Tamanho: M | Cor: Branco'],optionGroups:[{nome:'Tamanho',valores:['P','M']},{nome:'Cor',valores:['Preto','Branco']}],stock:10,price:50,images:[],category:'',description:''},
    {id:2,name:'Filtro',models:['Preto','transparente'],stock:5,price:60,images:[],category:'',description:''}];
  const elementos = new Map(); let adicionado;
  const contexto = { console, Intl, URLSearchParams, document:{getElementById(id){if(!elementos.has(id))elementos.set(id,{textContent:'',classList:{toggle(){}},style:{}});return elementos.get(id)},querySelectorAll:()=>[],querySelector:()=>null}, Store:{data:{getProductById:id=>produtos.find(p=>p.id===Number(id)),getCategoryBySlug:()=>null,getStore:()=>({cidade:'Joinville',frete_gratis_acima:99}),getRelated:()=>[]},components:{breadcrumb:()=>'',productGrid:()=>'',categoryColor:()=> '#fff',productVisual:()=>''},state:{isWishlisted:()=>false,addToCart:(...args)=>{adicionado=args;return true;}},router:{register:(_,p)=>{contexto.pagina=p}},actions:{showToast(){},openCart(){}}} };
  contexto.window=contexto;vm.createContext(contexto);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/loja/js/utils.js'),'utf8'),contexto);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/loja/js/pages/produto.js'),'utf8'),contexto);
  const html=contexto.pagina.render({id:'1'});assert.match(html, /Tamanho:/);assert.match(html, /Cor:/);assert.match(html, /aria-pressed/);
  contexto.Store.pages_.produto.selectOption(0,1);contexto.Store.pages_.produto.selectOption(1,1);contexto.Store.pages_.produto.addToCart();
  assert.deepEqual(adicionado,[1,'Tamanho: M | Cor: Branco',1]);
  contexto.pagina.render({id:'2'});contexto.Store.pages_.produto.selectVariant(1);contexto.Store.pages_.produto.addToCart();
  assert.deepEqual(adicionado,[2,'transparente',1]);
});

test('selecionar cor troca a foto e selecionar tamanho mantém a foto da cor', () => {
  const produto={id:9,name:'Camiseta',models:['Tamanho: P | Cor: Azul','Tamanho: P | Cor: Branco','Tamanho: M | Cor: Azul','Tamanho: M | Cor: Branco'],optionGroups:[{nome:'Tamanho',valores:['P','M']},{nome:'Cor',valores:['Azul','Branco'],imagens:{Azul:'/azul.png',Branco:'/branco.png'}}],stock:10,price:50,images:['/branco.png','/azul.png'],category:'',description:''};
  const elementos=new Map();
  const contexto={console,Intl,URLSearchParams,document:{getElementById(id){if(!elementos.has(id))elementos.set(id,{textContent:'',classList:{toggle(){}},style:{}});return elementos.get(id)},querySelectorAll:()=>[],querySelector:()=>null},Store:{data:{getProductById:()=>produto,getCategoryBySlug:()=>null,getStore:()=>({cidade:'Joinville'}),getRelated:()=>[]},components:{breadcrumb:()=>'',productGrid:()=>'',categoryColor:()=> '#fff',productVisual:()=>''},state:{isWishlisted:()=>false},router:{register:(_,p)=>{contexto.pagina=p}}}};
  contexto.window=contexto;vm.createContext(contexto);
  for(const arquivo of ['utils.js','pages/produto.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/loja/js',arquivo),'utf8'),contexto);
  assert.match(contexto.pagina.render({id:'9'}),/src="\/azul.png"/);
  const pagina=contexto.Store.pages_.produto;
  pagina.selectOption(1,1);assert.equal(elementos.get('main-img-foto').src,'/branco.png');
  pagina.selectOption(0,1);assert.equal(elementos.get('main-img-foto').src,'/branco.png');
  pagina.selectOption(1,0);assert.equal(elementos.get('main-img-foto').src,'/azul.png');
});

test('carrinho mantém combinações separadas, respeita o estoque total e envia as duas ao checkout', async () => {
  const memoria = () => { const dados=new Map();return {getItem:k=>dados.get(k)||null,setItem:(k,v)=>dados.set(k,v)}; };
  let enviado;
  const produto={id:1,name:'Camiseta',stock:2,price:50};
  const contexto={crypto:require('node:crypto').webcrypto,localStorage:memoria(),sessionStorage:memoria(),URLSearchParams,location:{search:'?loja=teste'},Store:{data:{getProductById:()=>produto,getStore:()=>({frete_gratis_acima:99,frete_padrao:10})},actions:{showToast(){}},api:{post:async(caminho,body)=>{enviado=body;return {codigo:'JL-TESTE',total:100}}}}};
  contexto.window=contexto;vm.createContext(contexto);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/loja/js/state.js'),'utf8'),contexto);
  const state=contexto.Store.state;state.init('teste');
  assert.equal(state.addToCart(1,'Tamanho: P | Cor: Preto',1),true);
  assert.equal(state.addToCart(1,'Tamanho: M | Cor: Branco',1),true);
  assert.equal(state.getCartItems().length,2);assert.equal(state.getCartSubtotal(),100);
  assert.equal(state.addToCart(1,'Tamanho: P | Cor: Preto',1),false);
  await state.placeOrder({email:'teste@example.com'},'pix');
  assert.equal(enviado.itens[0].modelo,'Tamanho: P | Cor: Preto');assert.equal(enviado.itens[1].modelo,'Tamanho: M | Cor: Branco');
});

test('carrinho usa preço e foto da variação, separa estoque e exige revisão se preço mudar', async () => {
  const memoria=()=>{const m=new Map();return{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)}};
  const produto={id:1,name:'Camiseta',models:['Azul','Branco','Oculto'],hasVariants:true,stock:3,price:50,images:['/azul.png','/branco.png'],image:'/azul.png',variants:[{model:'Azul',price:50,stock:1,image:'/azul.png'},{model:'Branco',price:70,stock:2,image:'/branco.png'}]};
  let enviado=0;
  const c={crypto:require('node:crypto').webcrypto,Intl,URLSearchParams,localStorage:memoria(),sessionStorage:memoria(),location:{search:'?loja=teste'},Store:{data:{getProductById:()=>produto,getStore:()=>({frete_gratis_acima:100,frete_padrao:10})},actions:{showToast(){}},api:{post:async()=>{enviado++;return{codigo:'JL-TESTE'}}}}};
  c.window=c;vm.createContext(c);
  for(const arq of ['utils.js','state.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/loja/js',arq),'utf8'),c);
  const s=c.Store.state;s.init('teste');
  assert.equal(s.addToCart(1,'Oculto'),false);assert.equal(s.addToCart(1,'Azul',-1),false);
  assert.equal(s.addToCart(1,'Azul',1),true);assert.equal(s.addToCart(1,'Branco',2),true);
  assert.equal(s.addToCart(1,'Azul',1),false);assert.equal(s.getCartSubtotal(),190);
  assert.equal(s.getCartItems()[1].product.image,'/branco.png');assert.equal(s.getCartItems()[1].product.price,70);
  c.Store.data.load=async()=>{produto.variants[1].price=75};
  await assert.rejects(s.placeOrder({},'pix'),/preço mudou/);assert.equal(enviado,0);assert.equal(s.getCartSubtotal(),200);
  await s.placeOrder({},'pix');assert.equal(enviado,1);
  s.addToCart(1,'Branco',1);produto.variants=[];
  assert.equal(s.cartIssues().length,1);await assert.rejects(s.placeOrder({},'pix'));assert.equal(enviado,1);
});

test('página recalcula preço, desconto, foto e estoque sem prometer parcelas não configuradas', () => {
  const produto={id:8,name:'Camiseta',models:['Cor: Azul','Cor: Branco','Cor: Verde'],optionGroups:[{nome:'Cor',valores:['Azul','Branco','Verde']}],hasVariants:true,stock:3,price:50,images:['/azul.png','/branco.png'],variants:[{model:'Cor: Azul',price:50,stock:1,image:'/azul.png',sku:'AZUL'},{model:'Cor: Branco',price:70,old:100,stock:2,image:'/branco.png',sku:'BRANCO'},{model:'Cor: Verde',price:80,stock:0}],category:'',description:''};
  const els=new Map();const c={console,Intl,URLSearchParams,document:{getElementById(id){if(!els.has(id))els.set(id,{textContent:'',classList:{toggle(){}},style:{}});return els.get(id)},querySelectorAll:()=>[],querySelector:()=>null},Store:{data:{getProductById:()=>produto,getCategoryBySlug:()=>null,getStore:()=>({cidade:'Joinville'}),getRelated:()=>[]},components:{breadcrumb:()=>'',productGrid:()=>'',categoryColor:()=> '#fff',productVisual:()=>''},state:{isWishlisted:()=>false},router:{register:(_,p)=>{c.pagina=p}}}};
  c.window=c;vm.createContext(c);for(const arq of ['utils.js','pages/produto.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/loja/js',arq),'utf8'),c);
  c.pagina.render({id:'8'});const p=c.Store.pages_.produto;p.selectOption(0,1);
  assert.match(els.get('detail-price').textContent,/70,00/);assert.match(els.get('detail-old').textContent,/100,00/);assert.equal(els.get('detail-off').textContent,'30% OFF');assert.match(els.get('detail-installment').textContent,/Consulte/);assert.equal(els.get('detail-sku').textContent,'Código: BRANCO');assert.equal(els.get('main-img-foto').src,'/branco.png');
  p.changeQty(4);assert.equal(els.get('qty-val').textContent,2);
  p.selectOption(0,2);assert.equal(els.get('detail-buy').disabled,true);assert.equal(els.get('detail-old').hidden,true);assert.equal(els.get('detail-stock').textContent,'Fora de estoque');assert.equal(els.get('qty-val').textContent,1);
});

test('pedido manual sugere o preço da opção sem impedir um preço negociado', () => {
  const fonte=fs.readFileSync(path.join(__dirname,'../../frontend/assets/admin/admin.js'),'utf8');
  const c={itensPedido:[{produtoId:1,modelo:'Azul',preco:50,quantidade:1}],produtoPorId:()=>({preco:50,variantes:[{modelo:'Branco',preco:70}]}),desenharItens(){},atualizarTotais(){},brl:n=>n,document:{getElementById:()=>null}};
  vm.createContext(c);vm.runInContext(fonte.slice(fonte.indexOf('  function itemCampo('),fonte.indexOf('  function atualizarTotais()')),c);
  c.itemCampo(0,'modelo','Branco');assert.equal(c.itensPedido[0].preco,70);
  c.itemCampo(0,'preco',65);assert.equal(c.itensPedido[0].preco,65);
});

test('links funcionam em localhost e no domínio HTTPS, sem aceitar origens inseguras', () => {
  assert.equal(origemPublica('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(origemPublica('http://127.0.0.1:4000'), 'http://127.0.0.1:4000');
  assert.equal(origemPublica('https://lojas.exemplo.com.br/', true), 'https://lojas.exemplo.com.br');
  for (const valor of ['https://localhost', 'https://127.0.0.1', 'https://[::1]', 'http://lojas.exemplo.com.br']) assert.throws(() => origemPublica(valor, true));
  for (const valor of ['', 'javascript:alert(1)', 'https://usuario:senha@exemplo.com', 'https://exemplo.com/admin', 'https://exemplo.com?x=1', 'https://exemplo.com#conta']) assert.throws(() => origemPublica(valor));
});

test('login administrativo encaminha à plataforma sem substituir a sessão de um lojista',async()=>{
  const fonte=fs.readFileSync(path.join(__dirname,'../../frontend/assets/admin/admin.js'),'utf8');
  const memoria=new Map(),botao={textContent:'Entrar',disabled:false};
  const c={location:{href:'admin.html'},sessionStorage:{setItem:(k,v)=>memoria.set(k,v)},localStorage:{setItem(){throw Error('Não pode substituir a sessão do lojista.')}},erroAuth(){},fetch:async()=>({ok:true,json:async()=>({tipo:'supremo',token:'administrador-teste'})})};
  vm.createContext(c);vm.runInContext(fonte.slice(fonte.indexOf('  async function enviarAuth('),fonte.indexOf('  const emailOk =')),c);
  await c.enviarAuth({querySelector:()=>botao},'login',{email:'admin@example.com',senha:'Senha@123'});
  assert.equal(c.location.href,'supremo.html');assert.equal(memoria.get('jl_supremo_token'),'administrador-teste');
});

test('detalhes administrativos oferecem acesso e exclusão com confirmação sem preencher senhas',()=>{
  const fonte=fs.readFileSync(path.join(__dirname,'../../frontend/assets/supremo/supremo.js'),'utf8');
  const c={esc:v=>String(v??'').replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[x]))};
  vm.createContext(c);vm.runInContext(fonte.slice(fonte.indexOf('  function controlesLojista('),fonte.indexOf('  async function editar(')),c);
  const s={lojista_nome:'Titular <script>',lojista_email:'titular@example.com',email_confirmado:1,lojista_ativo:1,lojas_do_lojista:1,slug:'loja-teste'};
  const html=c.controlesLojista(s);
  for(const id of ['sup-lojista','sup-lojista-senha','sup-lojista-status','sup-excluir'])assert.ok(html.includes(`id="${id}"`));
  assert.match(html,/EXCLUIR LOJISTA titular@example.com/);assert.match(html,/value="loja" disabled/);assert.match(html,/value="lojista" selected/);
  assert.doesNotMatch(html,/<script>/);assert.doesNotMatch(html,/type="password"[^>]*value=/);
  assert.match(c.controlesLojista({...s,lojas_do_lojista:2}),/EXCLUIR loja-teste/);
});

test('gestão envia a loja selecionada com a sessão administrativa separada',()=>{
  const fonte=fs.readFileSync(path.join(__dirname,'../../frontend/assets/admin/admin.js'),'utf8');
  const c={URLSearchParams,location:{search:'?gestao=12'},sessionStorage:{getItem:()=> 'token-administrativo'},localStorage:{getItem:()=> 'token-lojista'}};
  vm.createContext(c);vm.runInContext(fonte.slice(fonte.indexOf('  const gestao='),fonte.indexOf('  const view ='))+';globalThis.headers=cabecalhos();',c);
  assert.equal(c.headers.Authorization,'Bearer token-administrativo');assert.equal(c.headers['X-JoinLoja-Loja'],'12');
});

test('painel da plataforma renderiza dados reais com textos de lojas escapados',async()=>{
  const caixas=new Map();const listeners={};
  const el=id=>{if(!caixas.has(id))caixas.set(id,{innerHTML:'',textContent:'',hidden:true});return caixas.get(id);};
  const c={console,URLSearchParams,sessionStorage:{getItem:()=> 'token-administrativo',removeItem(){}},document:{getElementById:el,addEventListener:(tipo,fn)=>listeners[tipo]=fn,querySelector:()=>({}),querySelectorAll:()=>[]},fetch:async url=>({ok:true,status:200,json:async()=>url.endsWith('/sessao')?{administrador:{nome:'Administrador',email:'admin@example.com'}}:url.endsWith('/resumo')?{lojas:1,ativas:1,suspensas:0,lojistas:1,produtos:3,pedidos:2,vendas:150}:{total:1,pagina:1,paginas:1,lojas:[{id:4,nome:'<img src=x onerror=alert(1)>',slug:'loja-teste',cidade:'Joinville',lojista_nome:'Nome <script>',lojista_email:'lojista@example.com',produtos:3,pedidos:2,ativa:1,email_confirmado:1}]}}),setTimeout,clearTimeout};
  vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../../frontend/assets/supremo/supremo.js'),'utf8'),c);
  await new Promise(setImmediate);
  const html=el('sup-conteudo').innerHTML;assert.match(html,/admin.html\?gestao=4/);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src=x/);assert.match(html,/150,00/);assert.ok(listeners.submit);
});

test('o backend carrega o mesmo .env quando iniciado na raiz ou na pasta backend', () => {
  const { spawnSync } = require('node:child_process');
  const script = `const e=require(${JSON.stringify(path.join(__dirname, '../src/config/env'))});console.log(JSON.stringify({port:e.port,host:e.smtp.host,configurado:Boolean(e.smtp.password),url:e.publicUrl}));`;
  const a = spawnSync(process.execPath, ['-e', script], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  const b = spawnSync(process.execPath, ['-e', script], { cwd: path.join(__dirname, '../..'), encoding: 'utf8' });
  assert.equal(a.status, 0); assert.equal(b.status, 0); assert.equal(a.stdout, b.stdout);
});

test('data de hoje de manhã é aceita no fuso de Joinville; futuro e datas inexistentes são recusados', () => {
  const manha = new Date('2026-11-05T08:00:00-03:00');
  assert.equal(dataVenda('2026-11-05', manha), '2026-11-05 12:00:00');
  assert.throws(() => dataVenda('2026-11-06', manha));
  assert.throws(() => dataVenda('2026-02-30', manha));
  assert.equal(dataVenda('2026-11-04', new Date('2026-11-05T01:00:00Z')), '2026-11-04 12:00:00');
});
test('códigos maiores cabem na coluna e colisão é repetida', async () => {
  assert.match(gerarCodigoPedido(), /^JL-[0-9A-F]{16}$/);
  let n = 0; const valores = [1, 'JL-ANTIGO'];
  await inserirPedido({ query: async () => { if (++n === 1) throw Object.assign(new Error(), { code: 'ER_DUP_ENTRY' }); return [{ insertId: 1 }]; } }, 'SQL', valores, 1);
  assert.equal(n, 2); assert.match(valores[1], /^JL-[0-9A-F]{16}$/);
  await assert.rejects(inserirPedido({ query: async () => { throw Object.assign(new Error(), { code: 'ER_BAD_FIELD_ERROR' }); } }, 'SQL', valores, 1), { code: 'ER_BAD_FIELD_ERROR' });
});
test('senhas com Unicode respeitam o limite em bytes do bcrypt', () => {
  assert.equal(validarSenha('Teste@123'), 'Teste@123');
  assert.throws(() => validarSenha('A1!' + 'é'.repeat(36)), /72 bytes/);
});
test('todos os scripts e scripts embutidos em HTML têm sintaxe válida', () => {
  function conferir(dir) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) conferir(p);
      else if (p.endsWith('.js')) new vm.Script(fs.readFileSync(p, 'utf8'), { filename: p });
      else if (p.endsWith('.html')) {
        for (const m of fs.readFileSync(p, 'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) if (m[1].trim()) new vm.Script(m[1], { filename: p });
      }
    }
  }
  conferir(path.join(__dirname, '../src'));
  conferir(path.join(__dirname, '../../frontend'));
});
test('paginação inválida ou fora dos limites continua mostrando produtos', () => {
  const contexto = { window: {}, Store: { utils: { escapeHtml: s => s }, components: { productGrid: items => 'ITENS:' + items.length, breadcrumb: () => '', pagination: p => 'PAGINA:' + p }, data: {
    getCategoryBySlug: () => null, getCategories: () => [], queryProducts: () => Array.from({ length: 9 }, (_, id) => ({ id })),
  }, router: { register: (_, page) => { contexto.pagina = page; } } }, URLSearchParams };
  contexto.window.Store = contexto.Store;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../frontend/assets/loja/js/pages/categoria.js'), 'utf8'), contexto);
  assert.match(contexto.pagina.render({}, { page: 'abc' }), /ITENS:8/);
  assert.match(contexto.pagina.render({}, { page: '999' }), /ITENS:1/);
});
