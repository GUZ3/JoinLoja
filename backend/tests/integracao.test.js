// Usa um banco NOVO e descartável. Nunca migra nem apaga o banco joinloja.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
require('dotenv').config({ quiet: true });
const bancoTeste = 'joinloja_test_' + crypto.randomBytes(8).toString('hex');
process.env.DB_NAME = bancoTeste;
process.env.NODE_ENV = 'test';
const fsTeste=require('fs'),pathTeste=require('path'),tempTeste=require('os').tmpdir();
const uploadsTeste=fsTeste.mkdtempSync(pathTeste.join(tempTeste,'joinloja-test-'));
process.env.UPLOAD_DIR=uploadsTeste;
process.env.LOJA_PADRAO='';
process.env.SUPREMO_EMAIL='';process.env.SUPREMO_SENHA_HASH='';
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.RATE_LIMIT_AUTH = '1000';
const env = require('../src/config/env');
const mysql = require('mysql2/promise');
const pool = require('../src/db');
const bcrypt = require('bcryptjs');
const emails = [];
require('../src/email').enviar = async m => { emails.push(m); };
// Testes não autenticam no SMTP real, mesmo quando o .env local estiver configurado.
require('../src/email').preparar = async () => 'smtp';
const mp = require('../src/mercadopago');
let servidor;
let admin;

test('API, segurança, migração, pagamentos e estoque em MySQL isolado', { timeout: 90000 }, async t => {
  try {
    admin = await mysql.createConnection({ ...env.db, database: undefined, connectTimeout: 3000 });
    await admin.query(`CREATE DATABASE \`${bancoTeste}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const legadoConn = await mysql.createConnection({ ...env.db, multipleStatements: true });
    try {
      await legadoConn.query(require('fs').readFileSync(require('path').join(__dirname, '../src/database/schema.sql'), 'utf8'));
      await legadoConn.query('INSERT INTO lojistas (nome,email,senha_hash) VALUES (?,?,?)', ['Legado', 'legado@example.com', await bcrypt.hash('Teste@1234', 10)]);
      await legadoConn.query("INSERT INTO lojas (lojista_id,nome,slug) VALUES (1,'Legado','legado')");
      await legadoConn.query('ALTER TABLE lojistas DROP COLUMN versao_sessao, DROP COLUMN email_confirmado');
      await legadoConn.query('ALTER TABLE clientes DROP COLUMN versao_sessao, DROP COLUMN email_confirmado');
      await legadoConn.query('ALTER TABLE pedidos DROP COLUMN expira_em, DROP COLUMN alerta_pagamento');
      await legadoConn.query('ALTER TABLE produtos DROP COLUMN opcoes_json, DROP COLUMN variacoes_ativas, DROP COLUMN versao');
      await legadoConn.query('ALTER TABLE pedido_itens DROP COLUMN variacao_id, DROP COLUMN sku');
      await legadoConn.query('ALTER TABLE pedido_itens MODIFY COLUMN modelo VARCHAR(80) NOT NULL');
      await legadoConn.query('DROP TABLE tokens_conta');
      await legadoConn.query('DROP TABLE codigos_conta');
    } finally { await legadoConn.end(); }
    await require('../src/database/migrate')({ silencioso: true });
    await require('../src/database/migrate')({ silencioso: true });
    const app = require('../src/app');
    servidor = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${servidor.address().port}/api`;
    async function req(rota, corpo, token, metodo) {
      const r = await fetch(base + rota, { method: metodo || (corpo ? 'POST' : 'GET'),
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
      return { status: r.status, data: await r.json() };
    }
    const senha = 'Teste@1234', nova = 'Outra@1234';
    const corpoLoja = { nomeLoja: 'Loja Teste', email: 'lojista@example.com', senha };
    let lojistaToken, clienteToken, produtoId, lojaId;
    const ultimoCodigo = () => emails.at(-1).texto.match(/\n\n(\d{8})\n\n/)[1];

    await t.test('política de scripts cobre a entrada, a administração e a vitrine', async () => {
      for (const pagina of ['/', '/plataforma.html', '/supremo.html', '/admin.html', '/loja.html']) {
        const resposta = await fetch(new URL(pagina, base));
        assert.equal(resposta.status, 200);
        const csp = resposta.headers.get('content-security-policy');
        assert.match(csp, /script-src 'self';/);
        if (['/admin.html', '/loja.html'].includes(pagina)) assert.doesNotMatch(csp, /script-src-attr 'none'/);
        else assert.match(csp, /script-src-attr 'none'/);
        assert.doesNotMatch(await resposta.text(), /<script\b(?![^>]*\bsrc=)[^>]*>/i);
      }
    });

    await t.test('cadastro exige código de confirmação sem expor o código na resposta pública', async () => {
      const r = await req('/auth/registro', corpoLoja);
      assert.equal(r.status, 201); assert.equal(r.data.requerConfirmacao, true); assert.equal(r.data.token, undefined);
      assert.equal(r.data.codigo,undefined);assert.ok(!JSON.stringify(r.data).includes(ultimoCodigo()));
      assert.equal((await req('/auth/login', { email: corpoLoja.email, senha })).status, 403);
      assert.equal((await req('/auth/confirmar-email', { email:corpoLoja.email,codigo:ultimoCodigo() })).status, 200);
      assert.equal((await req('/auth/confirmar-email', { email:corpoLoja.email,codigo:ultimoCodigo() })).status, 400);
      const login = await req('/auth/login', { email: corpoLoja.email, senha });
      lojistaToken = login.data.token; lojaId = login.data.loja.id;
      assert.equal((await req('/painel/loja', null, lojistaToken)).status, 200);
    });
    await t.test('ataque antigo não altera senha; respostas não revelam cadastro', async () => {
      const a = await req('/auth/esqueci-senha', { email: corpoLoja.email, novaSenha: nova, confirmarSenha: nova });
      const b = await req('/auth/esqueci-senha', { email: 'inexistente@example.com' });
      assert.deepEqual(a, b);
      assert.equal((await req('/auth/login', { email: corpoLoja.email, senha })).status, 200);
      assert.equal((await req('/auth/login', { email: corpoLoja.email, senha: nova })).status, 401);
      assert.equal((await req('/auth/redefinir-senha', { novaSenha: nova, confirmarSenha: nova })).status, 400);
    });
    await t.test('recuperação exige código válido, de uso único, e invalida a sessão anterior', async () => {
      const corpo = { email:corpoLoja.email,codigo:ultimoCodigo(), novaSenha: nova, confirmarSenha: nova };
      assert.equal((await req('/auth/redefinir-senha', corpo)).status, 200);
      assert.equal((await req('/auth/redefinir-senha', corpo)).status, 400);
      assert.equal((await req('/painel/loja', null, lojistaToken)).status, 401);
      lojistaToken = (await req('/auth/login', { email: corpoLoja.email, senha: nova })).data.token;
      assert.equal((await req('/painel/loja', null, lojistaToken)).status, 200);
    });
    await t.test('código vencido e código de cliente usado no painel são recusados', async () => {
      const [[dono]] = await pool.query('SELECT id FROM lojistas WHERE email = ?', [corpoLoja.email]);
      await require('../src/contas').enviarCodigo('lojista', { id: dono.id, email: corpoLoja.email }, 'recuperar');
      await pool.query('UPDATE codigos_conta SET expira_em = DATE_SUB(NOW(), INTERVAL 1 MINUTE)');
      assert.equal((await req('/auth/redefinir-senha', { email:corpoLoja.email,codigo:ultimoCodigo(), novaSenha: senha, confirmarSenha: senha })).status, 400);
      const c = await req('/lojas/loja-teste/clientes/registro', { nome: 'Cliente', email: 'cliente@example.com', senha });
      assert.equal(c.status, 201);
      const codigo = ultimoCodigo();
      assert.equal((await req('/auth/confirmar-email', { email:'cliente@example.com',codigo })).status, 400);
      assert.equal((await req('/lojas/loja-teste/clientes/confirmar-email', { email:'cliente@example.com',codigo })).status, 200);
      clienteToken = (await req('/lojas/loja-teste/clientes/login', { email: 'cliente@example.com', senha })).data.token;
    });
    await t.test('trocar a senha do cliente revoga inclusive pedidos com login opcional', async () => {
      assert.equal((await req('/lojas/loja-teste/meus-pedidos', null, clienteToken)).status, 200);
      await req('/lojas/loja-teste/clientes/esqueci-senha', { email: 'cliente@example.com' });
      assert.equal((await req('/lojas/loja-teste/clientes/redefinir-senha', { email:'cliente@example.com',codigo:ultimoCodigo(), novaSenha: nova, confirmarSenha: nova })).status, 200);
      assert.equal((await req('/lojas/loja-teste/meus-pedidos', null, clienteToken)).status, 401);
    });
    const entrega = { nome: 'Cliente', email: 'cliente@example.com', telefone: '47999999999', endereco: 'Rua Teste, 10', cidade: 'Joinville', estado: 'SC', cep: '89200-000' };
    async function criarPedido() {
      const r = await req('/lojas/loja-teste/pedidos', { itens: [{ produtoId, modelo: 'P', quantidade: 2 }, { produtoId, modelo: 'M', quantidade: 3 }], entrega, pagamento: 'pix' }, clienteToken);
      assert.equal(r.status, 201, JSON.stringify(r.data));
      const [[p]] = await pool.query('SELECT * FROM pedidos WHERE codigo = ?', [r.data.codigo]); return p;
    }
    const estoque = async () => (await pool.query('SELECT estoque FROM produtos WHERE id = ?', [produtoId]))[0][0].estoque;
    const pagamento = (p, status, extra = {}) => ({ id: '123', status, external_reference: p.codigo, currency_id: 'BRL', transaction_amount: p.total, payment_method_id: 'pix', ...extra });

    await t.test('preço é calculado no servidor e cancelamento devolve todos os modelos uma vez', async () => {
      const r = await req('/painel/produtos', { nome: 'Camiseta', preco: 10, estoque: 30, modelos: 'P,M', ativo: true }, lojistaToken);
      assert.equal(r.status, 201); produtoId = r.data.id;
      const p = await criarPedido();
      assert.match(p.codigo, /^JL-[A-F0-9]{16}$/); assert.equal(p.subtotal, 50); assert.equal(await estoque(), 25); assert.equal(p.cliente_id, null);
      assert.equal((await req(`/painel/pedidos/${p.id}/status`, { status: 'cancelado' }, lojistaToken, 'PATCH')).status, 200);
      assert.equal(await estoque(), 30);
      await req(`/painel/pedidos/${p.id}/status`, { status: 'cancelado' }, lojistaToken, 'PATCH');
      assert.equal(await estoque(), 30);
      const status = await req(`/lojas/loja-teste/pedidos/${p.codigo}/status`, {email:'cliente@example.com'}); assert.equal(status.status, 200);
    });
    await t.test('aviso público identifica a loja e mostra o canal de privacidade configurado', async () => {
      const anterior = env.privacidade;
      env.privacidade = {controlador:'Operador & Cia', email:'direitos@example.com', encarregado:'Atendimento de teste'};
      try {
        const pagina = await fetch(new URL('/privacidade.html?loja=loja-teste', base));
        assert.equal(pagina.status, 200);
        const html = await pagina.text();
        for (const trecho of ['Operador &amp; Cia', 'mailto:direitos@example.com', 'Atendimento de teste', 'Loja Teste', 'como visitante']) assert.ok(html.includes(trecho), trecho);
        assert.doesNotMatch(html, /{{\w+}}/);
      } finally { env.privacidade = anterior; }
    });
    await t.test('chave Pix manual só acompanha a compra correspondente, inclusive na retomada', async () => {
      const chave = 'pix-loja@example.com';
      const [loja] = await pool.execute("INSERT INTO lojas (lojista_id, nome, slug, chave_pix) SELECT lojista_id, 'Teste Pix', 'teste-pix', ? FROM lojas WHERE id=?", [chave, lojaId]);
      try {
        const rota = '/lojas/teste-pix';
        assert.ok(!JSON.stringify((await req(rota+'/catalogo')).data).includes(chave));
        const [produto] = await pool.execute("INSERT INTO produtos (loja_id, nome, preco, estoque) VALUES (?, 'Teste de privacidade', 10, 2)", [loja.insertId]);
        const corpo = {itens:[{produtoId:produto.insertId, modelo:'Único', quantidade:1}], entrega:{...entrega, telefone:''}, pagamento:'pix', chaveCheckout:crypto.randomBytes(16).toString('hex')};
        const pix = await req(rota+'/pedidos', corpo);
        assert.equal(pix.status, 201, JSON.stringify(pix.data));
        assert.equal(pix.data.chave_pix, chave);
        const repetido = await req(rota+'/pedidos', corpo);
        assert.equal(repetido.status, 200);
        assert.deepEqual(repetido.data, pix.data);
        const status = rota+'/pedidos/'+pix.data.codigo+'/status';
        assert.equal((await req(status, {email:'outro@example.com'})).status, 404);
        assert.equal((await req(status, {email:entrega.email})).status, 200);
        const cartao = await req(rota+'/pedidos', {...corpo, pagamento:'cartao', chaveCheckout:crypto.randomBytes(16).toString('hex')});
        assert.equal(cartao.status, 201);
        assert.ok(!JSON.stringify(cartao.data).includes(chave));
      } finally { await pool.execute('DELETE FROM lojas WHERE id=?', [loja.insertId]); }
    });
    await t.test('estoque insuficiente não cria pedido e não deixa estoque negativo', async () => {
      const r = await req('/lojas/loja-teste/pedidos', { itens: [{ produtoId, modelo: 'P', quantidade: 31 }], entrega, pagamento: 'pix' });
      assert.equal(r.status, 409); assert.equal(await estoque(), 30);
    });
    await t.test('expiração de reserva devolve estoque sem duplicar e funciona sem visitante na tela', async () => {
      const p = await criarPedido();
      await pool.query('UPDATE pedidos SET expira_em = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [p.id]);
      await require('../src/reservas').verificar(); await require('../src/reservas').verificar();
      assert.equal(await estoque(), 30);
      assert.equal((await pool.query('SELECT status FROM pedidos WHERE id = ?', [p.id]))[0][0].status, 'cancelado');
    });
    await t.test('aprovação, estorno, notificações repetidas e aprovação antiga após estorno', async () => {
      const p = await criarPedido();
      assert.equal(await mp.aplicar(p, pagamento(p, 'approved')), 'pago');
      assert.equal(await mp.aplicar(p, pagamento(p, 'refunded')), 'cancelado');
      await mp.aplicar(p, pagamento(p, 'refunded')); await mp.aplicar(p, pagamento(p, 'approved'));
      assert.equal(await estoque(), 30);
      const [[atual]] = await pool.query('SELECT * FROM pedidos WHERE id = ?', [p.id]);
      assert.equal(atual.status, 'cancelado'); assert.equal(atual.mp_status, 'refunded'); assert.ok(atual.alerta_pagamento);
    });
    await t.test('pagamento de outro pedido/moeda é recusado; contestação e pagamento tardio são sinalizados', async () => {
      const p = await criarPedido();
      await assert.rejects(mp.aplicar(p, pagamento(p, 'approved', { currency_id: 'USD' })));
      await assert.rejects(mp.aplicar(p, pagamento(p, 'approved', { external_reference: 'outro' })));
      await mp.aplicar(p, pagamento(p, 'approved')); await mp.aplicar(p, pagamento(p, 'charged_back'));
      assert.equal((await req(`/painel/pedidos/${p.id}/status`, { status: 'enviado' }, lojistaToken, 'PATCH')).status, 400);
      await req(`/painel/pedidos/${p.id}/status`, { status: 'cancelado' }, lojistaToken, 'PATCH');
      await mp.aplicar(p, pagamento(p, 'approved'));
      const [[atual]] = await pool.query('SELECT * FROM pedidos WHERE id = ?', [p.id]); assert.ok(atual.alerta_pagamento);
      assert.equal(await estoque(), 30);
    });
    await t.test('indicadores excluem pendentes, cancelados, estornados e contestados', async () => {
      const p = await criarPedido();
      assert.equal((await req('/painel/resumo', null, lojistaToken)).data.faturamento, 0);
      await mp.aplicar(p, pagamento(p, 'approved', { id: '999' }));
      const resumo = (await req('/painel/resumo', null, lojistaToken)).data;
      assert.equal(resumo.faturamento, p.total); assert.equal(resumo.maisVendidos[0].vendidos, 5);
      const catalogo = (await req('/lojas/loja-teste/catalogo')).data; assert.equal(catalogo.produtos[0].sold, 5);
      await req(`/painel/pedidos/${p.id}/status`, { status: 'cancelado' }, lojistaToken, 'PATCH');
    });
    await t.test('webhook reconhece os códigos novos e os antigos sem cobrança real', async () => {
      const p = await criarPedido();
      const original = mp.buscarPagamento;
      try {
        await pool.query('UPDATE lojas SET mp_access_token = ? WHERE id = ?', [require('../src/crypto').cifrar('token-ficticio'), lojaId]);
        mp.buscarPagamento = async () => pagamento(p, 'approved');
        let r = await fetch(base + '/lojas/loja-teste/mp/webhook?type=payment&data.id=123', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        assert.equal(r.status, 200);
        assert.equal((await pool.query('SELECT status FROM pedidos WHERE id = ?', [p.id]))[0][0].status, 'pago');
        await pool.query("UPDATE pedidos SET codigo = 'JL-ABCDEF' WHERE id = ?", [p.id]);
        p.codigo = 'JL-ABCDEF'; mp.buscarPagamento = async () => pagamento(p, 'refunded');
        r = await fetch(base + '/lojas/loja-teste/mp/webhook?type=payment&data.id=123', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        assert.equal(r.status, 200); assert.equal(await estoque(), 30);
      } finally {
        mp.buscarPagamento = original;
        await pool.query('UPDATE lojas SET mp_access_token = NULL WHERE id = ?', [lojaId]);
      }
    });
    await t.test('gateway indisponível preserva a reserva; cancelamento concorrente devolve uma vez', async () => {
      const p = await criarPedido(); const original = mp.consultar;
      try {
        await pool.query('UPDATE lojas SET mp_access_token = ? WHERE id = ?', [require('../src/crypto').cifrar('token-ficticio'), lojaId]);
        await pool.query('UPDATE pedidos SET expira_em = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [p.id]);
        mp.consultar = async () => { throw new Error('Gateway indisponível no teste'); };
        await require('../src/reservas').verificar();
        assert.equal(await estoque(), 25);
      } finally {
        mp.consultar = original;
        await pool.query('UPDATE lojas SET mp_access_token = NULL WHERE id = ?', [lojaId]);
      }
      await Promise.all([req(`/painel/pedidos/${p.id}/status`, { status: 'cancelado' }, lojistaToken, 'PATCH'), require('../src/reservas').expirarPedido(p.id)]);
      assert.equal(await estoque(), 30);
      await mp.aplicar(p, pagamento(p, 'approved'));
      const [[tardio]] = await pool.query('SELECT * FROM pedidos WHERE id = ?', [p.id]);
      assert.equal(tardio.status, 'cancelado'); assert.match(tardio.alerta_pagamento, /após o cancelamento/);
    });
    await t.test('características são salvas e validadas no catálogo, checkout e pedido manual', async () => {
      const opcoes=[{nome:'Tamanho',valores:['P','M']},{nome:'Cor',valores:['Preto','Branco']}];
      const corpo={nome:'Camiseta com características',preco:45,estoque:10,modelos:'Único',opcoes};
      const criado=await req('/painel/produtos',corpo,lojistaToken);assert.equal(criado.status,201,JSON.stringify(criado.data));
      const id=criado.data.id;
      const catalogo=(await req('/lojas/loja-teste/catalogo')).data.produtos.find(p=>p.id===id);
      assert.deepEqual(catalogo.optionGroups,opcoes);assert.equal(catalogo.models.length,4);
      const modelo='Tamanho: M | Cor: Branco';
      for(const invalido of ['Tamanho: M','Tamanho: M | Cor: Azul']){
        const r=await req('/lojas/loja-teste/pedidos',{itens:[{produtoId:id,modelo:invalido,quantidade:1}],entrega,pagamento:'pix'});
        assert.equal(r.status,400);
      }
      const pedido=await req('/lojas/loja-teste/pedidos',{itens:[{produtoId:id,modelo,quantidade:2}],entrega,pagamento:'pix'});
      assert.equal(pedido.status,201,JSON.stringify(pedido.data));
      const [[gravado]]=await pool.query('SELECT p.id,i.modelo FROM pedidos p JOIN pedido_itens i ON i.pedido_id=p.id WHERE p.codigo=?',[pedido.data.codigo]);
      assert.equal(gravado.modelo,modelo);
      await req(`/painel/pedidos/${gravado.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');
      // Uma atualização feita por cliente antigo não apaga as características existentes.
      const antigo={...corpo};delete antigo.opcoes;
      assert.equal((await req('/painel/produtos/'+id,antigo,lojistaToken,'PUT')).status,200);
      const editado=(await req('/painel/produtos',null,lojistaToken)).data.find(p=>p.id===id);
      assert.deepEqual(editado.opcoes,opcoes);assert.ok(editado.modelos_lista.includes(modelo));
      const manual=await req('/painel/pedidos',{cliente:{nome:'Cliente das variações'},canal:'loja_fisica',pagamento:'dinheiro',status:'novo',entrega:{metodo:'retirada'},itens:[{produtoId:id,modelo,quantidade:1,preco:45}]},lojistaToken);
      assert.equal(manual.status,201,JSON.stringify(manual.data));
      await req(`/painel/pedidos/${manual.data.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');
      assert.equal((await pool.query('SELECT estoque FROM produtos WHERE id=?',[id]))[0][0].estoque,10);
      assert.equal((await req('/painel/produtos/'+id,{...corpo,opcoes:[],modelos:'Único'},lojistaToken,'PUT')).status,200);
      assert.equal((await pool.query('SELECT modelo FROM pedido_itens WHERE pedido_id=?',[gravado.id]))[0][0].modelo,modelo);
    });
    await t.test('fotos das características persistem e ficam restritas à galeria da própria loja', async () => {
      const foto=n=>`/uploads/${n}/${require('crypto').randomBytes(12).toString('hex')}.png`;
      const azul=foto(lojaId),branco=foto(lojaId);
      const opcoes=[{nome:'Cor',valores:['Azul','Branco'],imagens:{Azul:azul,Branco:branco}}];
      const corpo={nome:'Camiseta com fotos',preco:50,estoque:4,opcoes,imagens:[azul,branco]};
      const criado=await req('/painel/produtos',corpo,lojistaToken);
      assert.equal(criado.status,201,JSON.stringify(criado.data));
      const rota='/painel/produtos/'+criado.data.id;
      assert.equal((await req(rota,{...corpo,imagens:[branco,azul]},lojistaToken,'PUT')).status,200);
      const p=(await req('/lojas/loja-teste/catalogo')).data.produtos.find(p=>p.id===criado.data.id);
      assert.deepEqual(p.optionGroups,opcoes);assert.equal(p.images[0],branco);
      for(const url of [foto(lojaId),foto(lojaId+100),'https://exemplo.com/foto.png']) {
        const r=await req(rota,{...corpo,opcoes:[{...opcoes[0],imagens:{Azul:url}}]},lojistaToken,'PUT');
        assert.equal(r.status,400,JSON.stringify(r.data));
      }
      assert.equal((await req(rota,{...corpo,imagens:[azul]},lojistaToken,'PUT')).status,400);
      const semBranco={...corpo,imagens:[azul],opcoes:[{...opcoes[0],imagens:{Azul:azul}}]};
      assert.equal((await req(rota,semBranco,lojistaToken,'PUT')).status,200);
      assert.deepEqual((await req('/painel/produtos',null,lojistaToken)).data.find(p=>p.id===criado.data.id).opcoes,semBranco.opcoes);
    });
    await t.test('preço, promoção, estoque, concorrência e devoluções respeitam cada combinação', async () => {
      require('../src/middlewares/limites').pedidos.resetKey('127.0.0.1');
      const opcoes=[{nome:'Tamanho',valores:['P','M']},{nome:'Cor',valores:['Azul','Branco']}];
      const modelos=['Tamanho: P | Cor: Azul','Tamanho: P | Cor: Branco','Tamanho: M | Cor: Azul','Tamanho: M | Cor: Branco'];
      const variantes=modelos.map((modelo,i)=>({modelo,preco:[50,70,90,100][i],preco_antigo:i===1?80:null,estoque:[1,2,0,9][i],sku:'CAM-'+i,ativo:i!==3}));
      const corpo={nome:'Camiseta por combinação',preco:50,estoque:0,opcoes,variantes};
      const criado=await req('/painel/produtos',corpo,lojistaToken);
      assert.equal(criado.status,201,JSON.stringify(criado.data));const id=criado.data.id;
      const cat=async()=>(await req('/lojas/loja-teste/catalogo')).data.produtos.find(p=>p.id===id);
      const painel=async()=>(await req('/painel/produtos',null,lojistaToken)).data.find(p=>p.id===id);
      let p=await cat();assert.equal(p.stock,3);assert.equal(p.price,50);assert.equal(p.priceVaries,true);assert.equal(p.variants.length,3);assert.equal(p.variants[1].old,80);
      const versaoInicial=(await painel()).versao;
      const comprar=(modelo,qtd=1,extra={})=>req('/lojas/loja-teste/pedidos',{itens:[{produtoId:id,modelo,quantidade:qtd,...extra}],entrega,pagamento:'pix'});
      for(const [modelo,qtd,codigo] of [[modelos[2],1,409],[modelos[3],1,400],[modelos[0],2,409]])assert.equal((await comprar(modelo,qtd)).status,codigo);
      assert.equal((await comprar(modelos[1],1,{precoEsperado:1})).status,409);
      const duplicado=await req('/lojas/loja-teste/pedidos',{itens:[{produtoId:id,modelo:modelos[0],quantidade:1},{produtoId:id,modelo:modelos[0],quantidade:1}],entrega,pagamento:'pix'});
      assert.equal(duplicado.status,409);assert.equal((await cat()).stock,3);
      const corridas=await Promise.all([comprar(modelos[0]),comprar(modelos[0])]);assert.deepEqual(corridas.map(r=>r.status).sort(),[201,409]);
      const codigo=corridas.find(r=>r.status===201).data.codigo;
      const desatualizado=await req('/painel/produtos/'+id,{...corpo,versao:versaoInicial},lojistaToken,'PUT');
      assert.equal(desatualizado.status,409);assert.equal((await cat()).stock,2);
      const [[pedido]]=await pool.query('SELECT * FROM pedidos WHERE codigo=?',[codigo]);
      const [[item]]=await pool.query('SELECT * FROM pedido_itens WHERE pedido_id=?',[pedido.id]);
      assert.equal(item.preco,50);assert.equal(item.sku,'CAM-0');assert.ok(item.variacao_id);
      assert.equal((await cat()).price,70);assert.equal((await cat()).stock,2);
      await req(`/painel/pedidos/${pedido.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');
      await req(`/painel/pedidos/${pedido.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');assert.equal((await cat()).stock,3);
      const mistura=await req('/lojas/loja-teste/pedidos',{itens:[{produtoId:id,modelo:modelos[0],quantidade:1,preco:1},{produtoId:id,modelo:modelos[1],quantidade:2,preco:1}],entrega,pagamento:'pix'});
      assert.equal(mistura.status,201);assert.equal(mistura.data.subtotal,190);assert.equal(mistura.data.frete,0);
      const [[misto]]=await pool.query('SELECT * FROM pedidos WHERE codigo=?',[mistura.data.codigo]);
      await mp.aplicar(misto,pagamento(misto,'approved'));await mp.aplicar(misto,pagamento(misto,'refunded'));await mp.aplicar(misto,pagamento(misto,'refunded'));
      assert.equal((await cat()).stock,3);
      const expira=await comprar(modelos[1]);const [[exp]]=await pool.query('SELECT * FROM pedidos WHERE codigo=?',[expira.data.codigo]);
      await pool.query('UPDATE pedidos SET expira_em=DATE_SUB(NOW(),INTERVAL 1 MINUTE) WHERE id=?',[exp.id]);
      await require('../src/reservas').expirarPedido(exp.id);await require('../src/reservas').expirarPedido(exp.id);assert.equal((await cat()).stock,3);
      const manual={cliente:{nome:'Balcão variações'},canal:'loja_fisica',pagamento:'dinheiro',status:'novo',entrega:{metodo:'retirada'},itens:[{produtoId:id,modelo:modelos[1],quantidade:1,preco:65}]};
      const m=await req('/painel/pedidos',manual,lojistaToken);assert.equal(m.status,201);assert.equal(m.data.total,65);assert.equal((await cat()).stock,2);
      await req(`/painel/pedidos/${m.data.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');assert.equal((await cat()).stock,3);
      const semBaixa=await req('/painel/pedidos',{...manual,baixarEstoque:false},lojistaToken);assert.equal(semBaixa.status,201);
      await req(`/painel/pedidos/${semBaixa.data.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');assert.equal((await cat()).stock,3);
      const semLista={...corpo};delete semLista.variantes;assert.equal((await req('/painel/produtos/'+id,semLista,lojistaToken,'PUT')).status,409);
      const antes=await painel();
      const r=await comprar(modelos[0]);const [[retorno]]=await pool.query('SELECT * FROM pedidos WHERE codigo=?',[r.data.codigo]);
      const novo={...corpo,opcoes:[{nome:'Tamanho',valores:['P','M']},{nome:'Cor',valores:['Branco']}],variantes:antes.variantes.filter(v=>v.modelo.endsWith('Branco'))};
      assert.equal((await req('/painel/produtos/'+id,novo,lojistaToken,'PUT')).status,200);
      await req(`/painel/pedidos/${retorno.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');
      const arq=(await painel()).variantes_arquivadas.find(v=>v.modelo===modelos[0]);assert.equal(arq.estoque,1);
      assert.equal((await cat()).stock,2);assert.equal((await comprar(modelos[0])).status,400);
      const [[historico]]=await pool.query('SELECT preco,modelo FROM pedido_itens WHERE pedido_id=?',[pedido.id]);assert.equal(historico.preco,50);assert.equal(historico.modelo,modelos[0]);
    });
    await t.test('produto antigo pode separar e reunir estoque com devoluções de pedidos preservadas', async () => {
      require('../src/middlewares/limites').pedidos.resetKey('127.0.0.1');
      const corpo={nome:'Legado conversível',preco:30,estoque:5,modelos:'Azul,Branco',opcoes:[]};
      const id=(await req('/painel/produtos',corpo,lojistaToken)).data.id;
      const pedido=await req('/lojas/loja-teste/pedidos',{itens:[{produtoId:id,modelo:'Azul',quantidade:1}],entrega,pagamento:'pix'});
      const [[p]]=await pool.query('SELECT * FROM pedidos WHERE codigo=?',[pedido.data.codigo]);
      const separado={...corpo,variantes:[{modelo:'Azul',preco:35,estoque:1},{modelo:'Branco',preco:40,estoque:3}]};
      assert.equal((await req('/painel/produtos/'+id,separado,lojistaToken,'PUT')).status,200);
      const [[i]]=await pool.query('SELECT * FROM pedido_itens WHERE pedido_id=?',[p.id]);assert.ok(i.variacao_id);assert.equal(i.preco,30);
      await req(`/painel/pedidos/${p.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');
      assert.equal((await pool.query('SELECT estoque FROM produto_variacoes WHERE id=?',[i.variacao_id]))[0][0].estoque,2);
      const novo=await req('/lojas/loja-teste/pedidos',{itens:[{produtoId:id,modelo:'Branco',quantidade:1}],entrega,pagamento:'pix'});
      const [[p2]]=await pool.query('SELECT * FROM pedidos WHERE codigo=?',[novo.data.codigo]);
      assert.equal((await req('/painel/produtos/'+id,{...corpo,estoque:4,variantes:[]},lojistaToken,'PUT')).status,200);
      await req(`/painel/pedidos/${p2.id}/status`,{status:'cancelado'},lojistaToken,'PATCH');assert.equal((await pool.query('SELECT estoque FROM produtos WHERE id=?',[id]))[0][0].estoque,5);
    });
    await require('./revisao-cenarios')(t, { req, pool, base, env, mp, lojistaToken, lojaId });

    await t.test('venda manual de hoje funciona e troca de senha revoga sessão do lojista', async () => {
      const data = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      const r = await req('/painel/pedidos', { cliente: { nome: 'Cliente Balcão' }, canal: 'loja_fisica', pagamento: 'dinheiro', status: 'pago', entrega: { metodo: 'retirada' }, data, itens: [{ produtoId, modelo: 'P', quantidade: 1, preco: 10 }] }, lojistaToken);
      assert.equal(r.status, 201, JSON.stringify(r.data));
      await pool.query('UPDATE codigos_conta SET criado_em=DATE_SUB(NOW(),INTERVAL 2 MINUTE) WHERE tipo=? AND usuario_id=(SELECT id FROM lojistas WHERE email=?)',['lojista',corpoLoja.email]);
      await req('/auth/esqueci-senha',{email:corpoLoja.email});const codigoAntesDaTroca=ultimoCodigo();
      assert.equal((await req('/painel/senha', { atual: nova, nova: senha }, lojistaToken, 'PUT')).status, 200);
      assert.equal((await req('/auth/redefinir-senha',{email:corpoLoja.email,codigo:codigoAntesDaTroca,novaSenha:nova,confirmarSenha:nova})).status,400);
      assert.equal((await req('/painel/loja', null, lojistaToken)).status, 401);
    });
    await t.test('contas existentes permanecem acessíveis; sessão sem versão é recusada', async () => {
      const [[legado]] = await pool.query('SELECT id FROM lojistas WHERE email = ?', ['legado@example.com']);
      assert.equal((await req('/auth/login', { email: 'legado@example.com', senha })).status, 200);
      const jwt = require('jsonwebtoken'); const antigo = jwt.sign({ tipo: 'lojista', id: legado.id }, env.jwtSecret);
      assert.equal((await req('/painel/loja', null, antigo)).status, 401);
    });
    await t.test('e-mails usam códigos sem URLs em localhost e produção, para lojista e cliente', async () => {
      const contas = require('../src/contas'); const anterior = env.publicUrl;
      const [[dono]] = await pool.query('SELECT id, email FROM lojistas WHERE email = ?', [corpoLoja.email]);
      try {
        env.publicUrl = 'http://localhost:4000';
        await pool.query('DELETE FROM codigos_conta WHERE tipo=? AND usuario_id=?',['lojista',dono.id]);
        await contas.enviarCodigo('lojista', dono, 'recuperar');
        assert.match(ultimoCodigo(),/^\d{8}$/);assert.doesNotMatch(emails.at(-1).texto,/https?:\/\/|token=/);
        env.publicUrl = 'https://lojas.exemplo.com.br';
        await contas.enviarCodigo('joinloja', { id: 1, email: 'cliente@example.com' }, 'recuperar');
        assert.match(ultimoCodigo(),/^\d{8}$/);assert.doesNotMatch(emails.at(-1).texto,/https?:\/\/|token=/);
      } finally { env.publicUrl = anterior; }
    });
    await t.test('códigos preservam zeros, limitam tentativas, têm uso único e são substituídos no reenvio', async () => {
      const endereco='codigos@example.com';
      const [u]=await pool.query('INSERT INTO lojistas (nome,email,senha_hash,email_confirmado) VALUES (?,?,?,1)',['Conta Códigos',endereco,await bcrypt.hash(senha,4)]);
      const original=crypto.randomInt;let n=7;
      crypto.randomInt=()=>n++;
      const pedir=()=>req('/auth/esqueci-senha',{email:endereco});
      const usar=codigo=>req('/auth/redefinir-senha',{email:endereco,codigo,novaSenha:nova,confirmarSenha:nova});
      const liberar=()=>pool.query('UPDATE codigos_conta SET criado_em=DATE_SUB(NOW(),INTERVAL 2 MINUTE) WHERE tipo=? AND usuario_id=?',['lojista',u.insertId]);
      try {
        const antes=emails.length;await Promise.all([pedir(),pedir()]);assert.equal(emails.length,antes+1);
        assert.equal(ultimoCodigo(),'00000007');
        const [[armazenado]]=await pool.query('SELECT * FROM codigos_conta WHERE usuario_id=? AND tipo=?',[u.insertId,'lojista']);
        assert.match(armazenado.codigo_hash,/^[a-f0-9]{64}$/);assert.notEqual(armazenado.codigo_hash,'00000007');assert.equal(armazenado.tentativas,0);
        assert.equal((await req('/auth/confirmar-email',{email:endereco,codigo:'00000007'})).status,400);
        assert.equal((await req('/auth/redefinir-senha',{email:'outra@example.com',codigo:'00000007',novaSenha:nova,confirmarSenha:nova})).status,400);
        await liberar();await pedir();assert.equal(ultimoCodigo(),'00000008');
        assert.equal((await usar('00000007')).status,400);assert.equal((await usar('00000008')).status,200);
        assert.equal((await usar('00000008')).status,400);
        await pedir();assert.equal(ultimoCodigo(),'00000009');
        for(let i=0;i<5;i++)assert.equal((await usar('99999999')).status,400);
        assert.equal((await usar('00000009')).status,400);
        assert.equal((await pool.query('SELECT tentativas FROM codigos_conta WHERE usuario_id=? AND tipo=?',[u.insertId,'lojista']))[0][0].tentativas,5);
        assert.equal((await bcrypt.compare(nova,(await pool.query('SELECT senha_hash FROM lojistas WHERE id=?',[u.insertId]))[0][0].senha_hash)),true);
        await liberar();await pedir();assert.equal(ultimoCodigo(),'00000010');
        assert.deepEqual((await Promise.all([usar('00000010'),usar('00000010')])).map(r=>r.status).sort(),[200,400]);
      } finally {crypto.randomInt=original;}
    });
    await t.test('conta global recupera cadastros antigos após comprovar o e-mail e isola pedidos por loja', async () => {
      const endereco='multiloja@example.com';
      for (const id of [lojaId,1]) await pool.query('INSERT INTO clientes (loja_id,nome,email,senha_hash,email_confirmado) VALUES (?,?,?,?,1)',[id,'Cliente',endereco,await bcrypt.hash(senha,4)]);
      await require('../src/database/migrate')({silencioso:true});
      assert.equal((await req('/clientes/login',{email:endereco,senha})).status,401);
      await req('/clientes/esqueci-senha',{email:endereco});
      assert.equal((await req('/lojas/legado/clientes/redefinir-senha',{email:endereco,codigo:ultimoCodigo(),novaSenha:nova,confirmarSenha:nova})).status,200);
      const login = await req('/lojas/loja-teste/clientes/login',{email:endereco,senha:nova});
      assert.equal(login.status,200);
      const token = login.data.token;
      const compra = await req('/lojas/loja-teste/pedidos',{itens:[{produtoId,modelo:'P',quantidade:1}],entrega,pagamento:'pix'},token);
      assert.equal(compra.status,201,JSON.stringify(compra.data));
      assert.ok((await req('/lojas/loja-teste/meus-pedidos',null,token)).data.some(p=>p.codigo===compra.data.codigo));
      assert.deepEqual((await req('/lojas/legado/meus-pedidos',null,token)).data,[]);
    });
    await t.test('migração revoga a senha copiada e preserva a recuperação já comprovada', async () => {
      const endereco='importado@example.com';
      const hash=await bcrypt.hash(senha,4);
      await pool.execute('INSERT INTO clientes (loja_id,nome,email,senha_hash,email_confirmado) VALUES (?,?,?,?,1)',[lojaId,'Importado',endereco,hash]);
      const [antiga]=await pool.execute('INSERT INTO contas_clientes (nome,email,senha_hash,email_confirmado) VALUES (?,?,?,1)',['Importado',endereco,hash]);
      const token=require('../src/middlewares/auth').assinar({tipo:'joinloja',id:antiga.insertId,versao:1});
      const migrar=require('../src/database/migrate');
      await migrar({silencioso:true});
      assert.equal((await req('/clientes/login',{email:endereco,senha})).status,401);
      assert.equal((await req('/lojas/loja-teste/meus-pedidos',null,token)).status,401);
      await req('/clientes/esqueci-senha',{email:endereco});
      assert.equal((await req('/clientes/redefinir-senha',{email:endereco,codigo:ultimoCodigo(),novaSenha:nova,confirmarSenha:nova})).status,200);
      await migrar({silencioso:true});
      assert.equal((await req('/clientes/login',{email:endereco,senha:nova})).status,200);
    });
    await t.test('reenvios concorrentes reservam uma unidade e geram uma única cobrança', async () => {
      require('../src/middlewares/limites').pedidos.resetKey('127.0.0.1');
      const rota='/lojas/loja-teste/pedidos';
      const corpo={chaveCheckout:crypto.randomBytes(16).toString('hex'),itens:[{produtoId,modelo:'P',quantidade:1}],entrega,pagamento:'pix'};
      const original=mp.cobrar;
      let liberar, chamadas=0;
      const espera=new Promise(resolve=>{liberar=resolve;});
      const inicial=await estoque();
      try {
        await pool.execute('UPDATE lojas SET mp_access_token=? WHERE id=?',['teste',lojaId]);
        mp.cobrar=async ()=>{chamadas++; await espera; return {paymentId:'12345',gateway:{tipo:'pix',qr_code:'codigo-teste'}};};
        const requisicoes=[req(rota,corpo),req(rota,corpo)];
        const pendente=await Promise.race(requisicoes);
        liberar();
        const resultados=await Promise.all(requisicoes);
        assert.equal(pendente.status,503);
        const criada=resultados.find(r=>r.status===201);
        assert.ok(criada);
        const repetida=await req(rota,corpo);
        assert.equal(repetida.status,200);
        assert.deepEqual(repetida.data,criada.data);
        assert.equal((await req(rota,{...corpo,pagamento:'boleto'})).status,409);
        assert.equal(chamadas,1);
        assert.equal(await estoque(),inicial-1);
      } finally {
        liberar(); mp.cobrar=original;
        await pool.execute('UPDATE lojas SET mp_access_token=NULL WHERE id=?',[lojaId]);
      }
    });
    await t.test('reservas em análise cedem lugar ao próximo lote de pedidos vencidos', async () => {
      const verificar=require('../src/reservas').verificar;
      const original=mp.consultar;
      const vencidos=Array.from({length:51},(_,i)=>[i<50?1:lojaId,'fila-'+i,1,1,'pix','Fila','fila@example.com','1','Rua','Joinville','SC','89200-000',new Date(Date.now()-3600000+i*1000)]);
      try {
        await pool.query('INSERT INTO pedidos (loja_id,codigo,subtotal,total,forma_pagamento,nome_cliente,email_cliente,telefone,endereco,cidade,estado,cep,expira_em) VALUES ?', [vencidos]);
        await pool.execute('UPDATE lojas SET mp_access_token=? WHERE id=1',[require('../src/crypto').cifrar('teste')]);
        mp.consultar=async (_,codigo)=>({id:codigo,status:'in_process',external_reference:codigo,currency_id:'BRL'});
        await verificar();
        const [[adiadas]]=await pool.query("SELECT COUNT(*) AS n FROM pedidos WHERE codigo LIKE 'fila-%' AND rever_reserva_em>NOW()");
        assert.equal(adiadas.n,50);
        await verificar();
        const [[ultimo]]=await pool.query("SELECT status FROM pedidos WHERE codigo='fila-50'");
        assert.equal(ultimo.status,'cancelado');
      } finally {
        mp.consultar=original;
        await pool.query("DELETE FROM pedidos WHERE codigo LIKE 'fila-%'");
        await pool.query('UPDATE lojas SET mp_access_token=NULL WHERE id=1');
      }
    });
    await t.test('SMTP indisponível gera erro claro para qualquer e-mail, sem alegar envio', async () => {
      const email = require('../src/email'); const prepararOriginal = email.preparar;
      try {
        email.preparar = async () => { throw Object.assign(new Error('Falha simulada'), { code: 'EAUTH' }); };
        const existente = await req('/auth/esqueci-senha', { email: corpoLoja.email });
        const inexistente = await req('/auth/esqueci-senha', { email: 'inexistente@example.com' });
        assert.equal(existente.status, 503); assert.deepEqual(existente, inexistente);
        assert.match(existente.data.error, /indisponível/);
      } finally { email.preparar = prepararOriginal; }
    });
    await t.test('falha de envio remove o código e permite tentar de novo', async () => {
      const email = require('../src/email'); const enviarOriginal = email.enviar;
      const [[legado]] = await pool.query('SELECT id FROM lojistas WHERE email = ?', ['legado@example.com']);
      try {
        email.enviar = async () => { throw Object.assign(new Error('Falha simulada'), { code: 'EMAIL_REJECTED' }); };
        const r = await req('/auth/esqueci-senha', { email: 'legado@example.com' });
        assert.equal(r.status, 200);
        assert.deepEqual(r, await req('/auth/esqueci-senha', {email:'inexistente@example.com'}));
        const [[tokens]] = await pool.query("SELECT COUNT(*) AS total FROM codigos_conta WHERE tipo = 'lojista' AND usuario_id = ?", [legado.id]);
        assert.equal(tokens.total, 0);
      } finally { email.enviar = enviarOriginal; }
      assert.equal((await req('/auth/esqueci-senha', { email: 'legado@example.com' })).status, 200);
    });
    await t.test('modo local sem SMTP informa que nenhum e-mail foi enviado', async () => {
      const email = require('../src/email'); const prepararOriginal = email.preparar;
      try {
        email.preparar = async () => 'local';
        const r = await req('/auth/esqueci-senha', { email: 'inexistente@example.com' });
        assert.equal(r.status, 200); assert.equal(r.data.modoEnvio, 'local'); assert.match(r.data.message, /Nenhum e-mail foi enviado/);
      } finally { email.preparar = prepararOriginal; }
    });
    await t.test('administração da plataforma exige papel próprio e gerencia lojas com histórico e sessões isoladas', async()=>{
      const endereco='plataforma@example.com',senhaAdmin='Plataforma@1234',novaAdmin='OutraAdmin@1234';
      const cfgAnterior=env.supremo;
      env.supremo={email:endereco,senhaHash:await bcrypt.hash(senhaAdmin,4)};
      try {
        await require('../src/database/migrate')({silencioso:true});await require('../src/database/migrate')({silencioso:true});
        assert.equal((await pool.query('SELECT COUNT(*) total FROM administradores_plataforma WHERE email=?',[endereco]))[0][0].total,1);
        assert.equal((await req('/supremo/resumo')).status,401);
        const normal=await req('/auth/login',{email:corpoLoja.email,senha});assert.equal(normal.status,200);
        const donoToken=normal.data.token;
        assert.equal((await req('/supremo/resumo',null,donoToken)).status,403);
        assert.equal((await req('/supremo/resumo',null,require('../src/middlewares/auth').assinar({tipo:'cliente',id:1,lojaId,versao:1}))).status,403);
        assert.equal((await req('/auth/login',{email:endereco,senha:'Errada@123'})).status,401);
        const login=await req('/auth/login',{email:endereco,senha:senhaAdmin});assert.equal(login.status,200);assert.equal(login.data.tipo,'supremo');
        assert.equal(login.data.administrador.senha_hash,undefined);let token=login.data.token;
        const claims=require('jsonwebtoken').decode(token);assert.equal(claims.exp-claims.iat,7200);
        assert.equal((await req('/auth/registro',{nomeLoja:'Indevida',email:endereco,senha})).status,409);
        assert.equal((await req('/supremo/resumo',null,token)).status,200);
        const lista=await req('/supremo/lojas?q=lojista%40example.com',null,token);assert.equal(lista.data.total,1);assert.equal(lista.data.lojas[0].id,lojaId);
        const detalhe=await req('/supremo/lojas/'+lojaId,null,token);assert.equal(detalhe.data.senha_hash,undefined);assert.equal(detalhe.data.mp_access_token,undefined);
        assert.equal((await req('/supremo/lojas/'+lojaId,{nome:'Loja Teste',cidade:'Joinville',descricao:'Gerenciada',whatsapp:'47999999999',lojista_id:1},token,'PATCH')).status,200);
        assert.equal((await pool.query('SELECT lojista_id FROM lojas WHERE id=?',[lojaId]))[0][0].lojista_id,normal.data.lojista.id);
        const gestao=async(caminho,body,t=token,id=lojaId,metodo)=>{
          const r=await fetch(base+'/painel'+caminho,{method:metodo||(body?'POST':'GET'),headers:{'Content-Type':'application/json',Authorization:'Bearer '+t,'X-JoinLoja-Loja':String(id)},body:body?JSON.stringify(body):undefined});return{status:r.status,data:await r.json()};
        };
        assert.equal((await req('/painel/loja',null,token)).status,400);
        assert.equal((await req('/supremo/lojas/'+lojaId+'/gerenciar',{},token)).status,200);
        assert.equal((await gestao('/loja')).data.slug,'loja-teste');
        assert.equal((await gestao('/loja',null,donoToken,1)).status,401);
        assert.equal((await gestao('/conta',{nome:'Indevido'},token,lojaId,'PUT')).status,403);
        for (const caminho of ['/conta/', '/CONTA', '/SENHA/']) {
          assert.equal((await gestao(caminho,{nome:'Indevido',atual:senha,nova},token,lojaId,'PUT')).status,403);
        }
        assert.equal((await gestao('/senha',{atual:senha,nova:nova},token,lojaId,'PUT')).status,403);
        assert.equal((await gestao('/categorias',{nome:'Categoria gerenciada'})).status,201);
        assert.equal((await req('/supremo/lojas/'+lojaId+'/status',{ativa:false,motivo:'Pouco'},token,'PATCH')).status,200);
        assert.equal((await req('/lojas/loja-teste/catalogo')).status,403);
        assert.equal((await req('/lojas')).data.some(s=>s.slug==='loja-teste'),false);
        assert.equal((await req('/painel/loja',null,donoToken)).status,200);
        assert.equal((await fetch(base+'/lojas/loja-teste/mp/webhook?type=payment&data.id=1',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,200);
        const [[pedido]]=await pool.query('SELECT codigo,email_cliente FROM pedidos WHERE loja_id=? LIMIT 1',[lojaId]);
        assert.equal((await req('/lojas/loja-teste/pedidos/'+pedido.codigo+'/status',{email:pedido.email_cliente})).status,200);
        assert.equal((await req('/supremo/lojas/'+lojaId+'/status',{ativa:true},token,'PATCH')).status,200);
        assert.equal((await req('/lojas/loja-teste/catalogo')).status,200);
        assert.equal((await req('/supremo/lojas/'+lojaId+'/encerrar-acessos',{},token)).status,200);
        assert.equal((await req('/painel/loja',null,donoToken)).status,401);
        assert.equal((await gestao('/loja')).status,200);
        const auditoria=(await req('/supremo/auditoria',null,token)).data;
        for(const acao of ['Entrou na administração','Suspendeu loja','Reativou loja','Encerrou sessões do lojista','POST /painel/categorias'])assert.ok(auditoria.some(a=>a.acao===acao),acao);
        assert.equal((await req('/supremo/senha',{atual:senhaAdmin,novaSenha:novaAdmin,confirmarSenha:novaAdmin},token)).status,200);
        assert.equal((await req('/supremo/sessao',null,token)).status,401);assert.equal((await gestao('/loja')).status,401);
        await require('../src/database/migrate')({silencioso:true});
        assert.equal((await req('/auth/login',{email:endereco,senha:senhaAdmin})).status,401);
        token=(await req('/auth/login',{email:endereco,senha:novaAdmin})).data.token;assert.ok(token);
        await pool.query('UPDATE administradores_plataforma SET ativo=0 WHERE email=?',[endereco]);
        assert.equal((await req('/supremo/sessao',null,token)).status,401);assert.equal((await req('/auth/login',{email:endereco,senha:novaAdmin})).status,401);
      } finally {env.supremo=cfgAnterior;}
    });
    await t.test('administrador altera acesso, desativa contas e exclui dados somente com confirmação e sem pendências',async()=>{
      const senhaAdmin='Gestor@1234',enderecoAdmin='gestor-contas@example.com';
      await pool.query('INSERT INTO administradores_plataforma (nome,email,senha_hash) VALUES (?,?,?)',['Gestor',enderecoAdmin,await bcrypt.hash(senhaAdmin,4)]);
      const token=(await req('/auth/login',{email:enderecoAdmin,senha:senhaAdmin})).data.token;
      const [titular]=await pool.query('INSERT INTO lojistas (nome,email,senha_hash,email_confirmado) VALUES (?,?,?,1)',['Titular teste','titular-acesso@example.com',await bcrypt.hash(senha,4)]);
      const [s1]=await pool.query('INSERT INTO lojas (lojista_id,nome,slug) VALUES (?,?,?)',[titular.insertId,'Loja Conta A','conta-adm-a']);
      const [s2]=await pool.query('INSERT INTO lojas (lojista_id,nome,slug,ativa) VALUES (?,?,?,0)',[titular.insertId,'Loja Conta B','conta-adm-b']);
      const rota='/supremo/lojas/'+s1.insertId;
      let dono=(await req('/auth/login',{email:'titular-acesso@example.com',senha})).data.token;
      const mudarEmail=(email,confirmado)=>req(rota+'/lojista',{nome:'Titular atualizado',email,emailConfirmado:confirmado},token,'PATCH');
      assert.equal((await req(rota+'/lojista/senha',{novaSenha:nova,confirmarSenha:nova},dono)).status,403);
      assert.equal((await mudarEmail(corpoLoja.email,true)).status,409);assert.equal((await mudarEmail(enderecoAdmin,true)).status,409);
      await require('../src/contas').enviarCodigo('lojista',{id:titular.insertId,email:'titular-acesso@example.com'},'recuperar');const codigoAntigo=ultimoCodigo();
      assert.equal((await mudarEmail('titular-novo@example.com',false)).status,200);
      assert.equal((await req('/painel/loja',null,dono)).status,401);
      assert.equal((await req('/auth/login',{email:'titular-acesso@example.com',senha})).status,401);
      assert.equal((await req('/auth/login',{email:'titular-novo@example.com',senha})).status,403);
      assert.equal((await req('/auth/redefinir-senha',{email:'titular-novo@example.com',codigo:codigoAntigo,novaSenha:nova,confirmarSenha:nova})).status,400);
      assert.equal((await mudarEmail('titular-novo@example.com',true)).status,200);
      dono=(await req('/auth/login',{email:'titular-novo@example.com',senha})).data.token;assert.ok(dono);
      assert.equal((await req(rota+'/lojista/senha',{novaSenha:'fraca',confirmarSenha:'fraca'},token)).status,400);
      assert.equal((await req(rota+'/lojista/senha',{novaSenha:nova,confirmarSenha:senha},token)).status,400);
      assert.equal((await req(rota+'/lojista/senha',{novaSenha:nova,confirmarSenha:nova},token)).status,200);
      assert.equal((await req('/painel/loja',null,dono)).status,401);
      assert.equal((await req('/auth/login',{email:'titular-novo@example.com',senha})).status,401);
      dono=(await req('/auth/login',{email:'titular-novo@example.com',senha:nova})).data.token;assert.ok(dono);
      assert.equal((await req(rota+'/lojista/status',{ativo:false,motivo:'Bloqueio de teste'},token,'PATCH')).status,200);
      assert.equal((await req('/painel/loja',null,dono)).status,401);assert.equal((await req('/auth/login',{email:'titular-novo@example.com',senha:nova})).status,401);
      assert.equal((await req('/lojas/conta-adm-a/catalogo')).status,403);
      const antes=emails.length;await req('/auth/esqueci-senha',{email:'titular-novo@example.com'});assert.equal(emails.length,antes);
      assert.equal((await req(rota+'/lojista/status',{ativo:true},token,'PATCH')).status,200);
      assert.equal((await req('/lojas/conta-adm-a/catalogo')).status,200);assert.equal((await req('/lojas/conta-adm-b/catalogo')).status,403);
      const excluir=(body,t=token)=>req(rota,body,t,'DELETE');
      assert.equal((await excluir({excluirLojista:false,confirmacao:'EXCLUIR conta-adm-a',senhaAdmin:senhaAdmin},dono)).status,403);
      assert.equal((await excluir({excluirLojista:false,confirmacao:'EXCLUIR conta-adm-a',senhaAdmin:'Errada@123'})).status,403);
      assert.equal((await excluir({excluirLojista:false,confirmacao:'errada',senhaAdmin})).status,400);
      const [pe]=await pool.query("INSERT INTO pedidos (loja_id,codigo,subtotal,frete,total,forma_pagamento,nome_cliente,email_cliente,telefone,endereco,cidade,estado,cep) VALUES (?,?,10,0,10,'pix','Teste','cliente@example.com','47','Rua','Joinville','SC','89200-000')",[s1.insertId,'JL-'+crypto.randomBytes(8).toString('hex').toUpperCase()]);
      assert.equal((await excluir({excluirLojista:true,confirmacao:'EXCLUIR LOJISTA titular-novo@example.com',senhaAdmin})).status,409);
      await pool.query("UPDATE pedidos SET status='cancelado',baixou_estoque=0 WHERE id=?",[pe.insertId]);
      const [cat]=await pool.query("INSERT INTO categorias (loja_id,nome,slug) VALUES (?,'Pai','pai')",[s1.insertId]);
      await pool.query("INSERT INTO categorias (loja_id,parent_id,nome,slug) VALUES (?,?,'Filha','filha')",[s1.insertId,cat.insertId]);
      const [produto]=await pool.query("INSERT INTO produtos (loja_id,categoria_id,nome,preco,estoque) VALUES (?,?,'Produto a excluir',10,1)",[s1.insertId,cat.insertId]);
      await pool.query("INSERT INTO pedido_itens (pedido_id,produto_id,nome,modelo,preco,quantidade) VALUES (?,?,'Produto a excluir','Único',10,1)",[pe.insertId,produto.insertId]);
      assert.equal((await excluir({excluirLojista:false,confirmacao:'EXCLUIR conta-adm-a',senhaAdmin})).status,200);
      assert.equal((await pool.query('SELECT id FROM lojistas WHERE id=?',[titular.insertId]))[0].length,1);
      assert.equal((await pool.query('SELECT id FROM produtos WHERE id=?',[produto.insertId]))[0].length,0);
      assert.equal((await pool.query('SELECT id FROM pedidos WHERE id=?',[pe.insertId]))[0].length,0);
      const restante='/supremo/lojas/'+s2.insertId;
      assert.equal((await req(restante,{excluirLojista:false,confirmacao:'EXCLUIR conta-adm-b',senhaAdmin},token,'DELETE')).status,409);
      assert.equal((await req(restante,{excluirLojista:true,confirmacao:'EXCLUIR LOJISTA titular-novo@example.com',senhaAdmin},token,'DELETE')).status,200);
      assert.equal((await pool.query('SELECT id FROM lojistas WHERE id=?',[titular.insertId]))[0].length,0);
      const auditoria=(await req('/supremo/auditoria',null,token)).data;
      assert.ok(auditoria.some(a=>a.acao==='Excluiu loja'&&a.loja_nome.includes('Loja Conta A')));
      assert.ok(auditoria.some(a=>a.acao==='Excluiu conta do lojista'));
      assert.doesNotMatch(JSON.stringify(auditoria), /titular-(acesso|novo)@example\.com/);
      assert.ok(!JSON.stringify(auditoria).includes(senhaAdmin));assert.ok(!JSON.stringify(auditoria).includes(nova));
    });
  } finally {
    if (servidor) { servidor.closeAllConnections?.(); await new Promise(resolve => servidor.close(resolve)); }
    await pool.end();
    if (admin) {
      if (!/^joinloja_test_[a-f0-9]{16}$/.test(bancoTeste)) throw new Error('Nome de banco de teste inesperado.');
      await admin.query(`DROP DATABASE IF EXISTS \`${bancoTeste}\``);
      await admin.end();
    }
    if(pathTeste.dirname(pathTeste.resolve(uploadsTeste))!==pathTeste.resolve(tempTeste)||!pathTeste.basename(uploadsTeste).startsWith('joinloja-test-'))throw Error('Pasta de teste inesperada.');
    fsTeste.rmSync(uploadsTeste,{recursive:true,force:true});
  }
});
