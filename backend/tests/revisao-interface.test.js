const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const fonte = arquivo => fs.readFileSync(path.join(__dirname, '../../frontend/assets', arquivo), 'utf8');
const memoria = () => {
  const dados = new Map();
  return { getItem: k => dados.get(k) || null, setItem: (k, v) => dados.set(k, v),
    removeItem:k=>dados.delete(k), key:i=>Array.from(dados.keys())[i], get length(){return dados.size;} };
};

function carrinho() {
  const produto = { id: 1, name: 'Teste', models: ['Único'], stock: 10, price: 20 };
  const loja = { frete_gratis_acima: 100, frete_padrao: 10 };
  const c = { Intl, URLSearchParams, location: { search: '' }, localStorage: memoria(), sessionStorage: memoria(), Store: { data: { getProductById: () => produto, getStore: () => loja }, api: { post: async () => ({ codigo: 'JL-TESTE', total: 30 }) }, actions: { showToast() {} } } };
  c.crypto = require('node:crypto').webcrypto;
  c.window = c; vm.createContext(c);
  for (const arq of ['utils.js', 'state.js']) vm.runInContext(fonte('loja/js/' + arq), c);
  c.Store.state.init('teste');
  c.Store.state.addToCart(1, 'Único');
  return { c, s: c.Store.state, loja };
}

test('a tela de senha aplica o mesmo limite UTF-8 do bcrypt', () => {
  const c = { TextEncoder, document: { addEventListener() {} } }; c.window = c;
  vm.createContext(c); vm.runInContext(fonte('comum/comum.js'), c);
  assert.equal(c.JL.senha.valida('A1!' + '😀'.repeat(18)), false);
  assert.match(c.JL.senha.erro('A1!' + '😀'.repeat(18)), /72 bytes/);
  assert.equal(c.JL.senha.valida('A1!' + '😀'.repeat(17)), true);
});

test('digitar o CEP permite entrada manual e só o botão consulta o provedor', async () => {
  const eventos = {}, urls = [];
  class Campo {}
  const c = {HTMLInputElement:Campo, AbortController, setTimeout, clearTimeout,
    document:{addEventListener:(tipo, fn) => { eventos[tipo] = fn; }},
    fetch:async url => { urls.push(url); return {ok:true, status:200, json:async () => ({erro:true})}; }};
  c.window = c;
  vm.runInNewContext(fonte('comum/comum.js'), c);
  const status = {};
  const input = Object.assign(new Campo(), {value:'89200000', dataset:{mascara:'cep'},
    hasAttribute:nome => nome === 'data-cep', parentElement:{querySelector:() => status}});
  eventos.input({target:input});
  assert.equal(input.value, '89200-000');
  assert.deepEqual(urls, []);
  const botao = {parentElement:{querySelector:() => input}};
  eventos.click({target:{closest:() => botao}});
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(urls, ['https://viacep.com.br/ws/89200000/json/']);
  assert.match(status.textContent, /preencha o endereço à mão/);
});

test('favoritos e sessão inválidos no navegador não derrubam a vitrine', () => {
  const { c, s } = carrinho();
  c.localStorage.setItem('jl:teste:wishlist', '{}');
  c.localStorage.setItem('jl:teste:session', '"invalida"');
  s.init('teste');
  assert.equal(s.isLoggedIn(), false);
  assert.equal(s.getWishlistItems().length, 0);
  assert.equal(s.toggleWishlist(1), true);
});

test('pedidos recentes ficam separados pela loja mesmo sem slug no endereço', async () => {
  const { c, s } = carrinho();
  await s.placeOrder({ email: 'teste@example.com' }, 'pix');
  assert.ok(c.sessionStorage.getItem('jl_pedido_teste'));
  s.init('outra'); assert.equal(s.getLastOrder(), null);
  s.init('teste'); assert.equal(s.getLastOrder().codigo, 'JL-TESTE');
});

test('checkout bloqueia envio simultâneo e libera nova tentativa após falha', async () => {
  const { c, s } = carrinho();
  let chamadas = 0, rejeitar;
  let original;
  c.Store.api.post = (_, corpo) => { original = corpo; chamadas++; return new Promise((resolve, reject) => { rejeitar = reject; }); };
  const primeiro = s.placeOrder({}, 'pix');
  await assert.rejects(s.placeOrder({}, 'pix'), /já está sendo enviado/);
  assert.equal(chamadas, 1);
  rejeitar(new Error('Sem rede'));
  await assert.rejects(primeiro, /Sem rede/);
  s.init('teste');
  c.Store.data.getProductById().stock = 0;
  assert.ok(s.checkoutPendente());
  c.Store.api.post = async (_, corpo) => { assert.equal(JSON.stringify(corpo),JSON.stringify(original)); chamadas++; return { codigo: 'JL-TESTE' }; };
  await s.placeOrder({}, 'pix'); assert.equal(chamadas, 2);
  assert.equal(s.checkoutPendente(),false);
});

test('trocar de conta limpa confirmações e tentativas das lojas da aba', async () => {
  const {c,s} = carrinho();
  s.setSession({nome:'Primeira',email:'a@example.com'},'token-a');
  await s.placeOrder({email:'a@example.com'},'pix');
  s.init('outra');
  c.Store.api.post = async () => {throw Error('Sem rede');};
  await assert.rejects(s.placeOrder({email:'a@example.com'},'pix'));
  s.logout();
  s.setSession({nome:'Segunda',email:'b@example.com'},'token-b');
  assert.equal(s.checkoutPendente(),false);
  s.init('teste');
  assert.equal(s.getLastOrder(),null);
  assert.equal(c.sessionStorage.length,0);
});

test('alteração de frete exige conferir o novo total antes de enviar', async () => {
  const { c, s, loja } = carrinho();
  let enviado;
  c.Store.data.load = async () => { loja.frete_padrao = 25; };
  c.Store.api.post = async (rota, corpo) => { enviado = corpo; return { codigo: 'JL-TESTE' }; };
  await assert.rejects(s.placeOrder({}, 'pix'), /frete mudou/);
  assert.equal(enviado, undefined);
  await s.placeOrder({}, 'pix'); assert.equal(enviado.freteEsperado, 25);
});

test('formulários do painel ignoram submissões repetidas durante o envio', async () => {
  const js = fonte('admin/admin.js');
  const c = { erroToast() {} }; vm.createContext(c);
  vm.runInContext(js.slice(js.indexOf('  const formulariosEnviando'), js.indexOf('  // ============================ 2)')), c);
  const botao = { isConnected: true }, form = { querySelector: () => botao };
  let chamadas = 0, concluir;
  const primeiro = c.comBotao(form, () => { chamadas++; return new Promise(resolve => { concluir = resolve; }); });
  await c.comBotao(form, () => { chamadas++; });
  assert.equal(chamadas, 1); assert.equal(botao.disabled, true);
  concluir(); await primeiro; assert.equal(botao.disabled, false);
  await c.comBotao(form, () => { chamadas++; }); assert.equal(chamadas, 2);
});

test('salvar loja pela gestão administrativa usa o armazenamento da sessão de gestão', async () => {
  const js = fonte('admin/admin.js');
  const armazenamento = memoria();
  const c = { FormData: class { entries() { return [['nome', 'Nova loja']]; } }, comBotao: async (form, fn) => fn(), api: async () => {}, banners: [], loja: {}, LOJA: 'gestao', armazenamento, localStorage: { setItem() { throw Error('Armazenamento incorreto'); } }, desenharCabecalho() {}, showToast() {} };
  vm.createContext(c);
  vm.runInContext(js.slice(js.indexOf('  async function salvarLoja'), js.indexOf('  // ---------- Configurações (conta do lojista)')), c);
  await c.salvarLoja({ preventDefault() {}, target: {} });
  assert.equal(JSON.parse(armazenamento.getItem('gestao')).nome, 'Nova loja');
});

test('painel exibe a ocorrência de pagamento e permite cancelar sem retroceder etapas', async () => {
  const js = fonte('admin/admin.js');
  const pedido = { id: 1, codigo: 'JL-TESTE', status: 'pago', alerta_pagamento: '<Valor em conferência>', itens: [], total: 20 };
  const c = { api: async () => [pedido], registrarTabela() {}, num: String, dataBR: String, STATUS: { novo: ['Novo'], pago: ['Pago'], enviado: ['Enviado'], entregue: ['Entregue'], cancelado: ['Cancelado'] }, nome: () => '', CANAIS: {}, PAGAMENTOS: {}, ENTREGAS: {}, esc: s => String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;'), view: {}, tituloPagina: () => '', reservaHoras: 72, buscaHTML: () => '', botaoExportar: () => '', brl: String, badgeStatus: () => '', vazio: () => '' };
  vm.createContext(c);
  vm.runInContext(js.slice(js.indexOf('  async function paginaPedidos'), js.indexOf('  async function mudarStatus')), c);
  await c.paginaPedidos();
  assert.match(c.view.innerHTML, /&lt;Valor em conferência&gt;/);
  assert.match(c.view.innerHTML, /option value="cancelado"/);
  assert.doesNotMatch(c.view.innerHTML, /option value="(novo|enviado)"/);
  pedido.alerta_pagamento = null; await c.paginaPedidos();
  assert.match(c.view.innerHTML, /option value="enviado"/);
  assert.doesNotMatch(c.view.innerHTML, /option value="novo"/);
});

test('falha na resposta do gateway não orienta um segundo Pix manual', () => {
  const rotas = {};
  const c = { setTimeout() {}, Store: { utils: { formatPrice: String, escapeHtml: String }, components: { breadcrumb: () => '' }, data: { getStore: () => ({ chave_pix: 'chave-manual-nao-exibir', nome: 'Teste' }) }, state: { getLastOrder: () => ({ codigo: 'JL-TESTE', total: 20, pagamento: 'pix', gateway: { tipo: 'erro' } }) }, router: { register: (nome, pagina) => { rotas[nome] = pagina; } } } };
  c.Store.state.isLoggedIn = () => false;
  c.window = c; vm.createContext(c); vm.runInContext(fonte('loja/js/pages/static.js'), c);
  const html = rotas['pedido-confirmado'].render();
  assert.match(html, /Antes de tentar outro pagamento/);
  assert.doesNotMatch(html, /chave-manual-nao-exibir/);
});
