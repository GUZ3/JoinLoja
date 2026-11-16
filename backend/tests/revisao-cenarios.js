const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

module.exports = async (t, { req, pool, base, env, mp, lojistaToken, lojaId }) => {
  const produto = { nome: 'Produto da revisão', preco: 20, estoque: 10, modelos: 'Único', imagens: [] };
  const entrega = { nome: 'Cliente Teste', email: 'revisao@example.com', telefone: '47999999999', endereco: 'Rua Teste, 10', cidade: 'Joinville', estado: 'SC', cep: '89201-000' };

  await t.test('JSON ausente, listas malformadas e IDs inválidos recebem erro de validação', async () => {
    const semCorpo = await fetch(base + '/auth/login', { method: 'POST' });
    assert.equal(semCorpo.status, 400);
    for (const [rota, corpo, metodo, token] of [
      ['/auth/login', [], 'POST'],
      ['/painel/banners', { banners: [null] }, 'PUT', lojistaToken],
      ['/lojas/loja-teste/pedidos', { itens: [null], entrega, pagamento: 'pix' }, 'POST'],
      ['/painel/pedidos', { itens: [null], cliente: { nome: 'Teste' }, canal: 'whatsapp', pagamento: 'pix', entrega: { metodo: 'retirada' } }, 'POST', lojistaToken],
      ['/painel/produtos/invalido', produto, 'PUT', lojistaToken],
    ]) assert.equal((await req(rota, corpo, token, metodo)).status, 400, rota);
  });

  await t.test('valores monetários inválidos e e-mails truncados são recusados antes de gravar', async () => {
    const loja = (await req('/painel/loja', null, lojistaToken)).data;
    for (const frete_padrao of ['Infinity', 100000000, 1.001]) {
      assert.equal((await req('/painel/loja', { ...loja, frete_padrao }, lojistaToken, 'PUT')).status, 400);
    }
    for (const preco of [0.001, 1.001, 'Infinity']) {
      assert.equal((await req('/painel/produtos', { ...produto, preco }, lojistaToken)).status, 400);
    }
    // Os 160 primeiros caracteres formam um endereço válido; o restante não pode ser descartado.
    for (const sufixo of ['.outro', ' .outro']) {
      const email = 'a'.repeat(148) + '@example.com' + sufixo;
      assert.equal((await req('/lojas/loja-teste/clientes/registro', { nome: 'Teste', email, senha: 'Teste@1234' })).status, 400);
    }
  });

  await t.test('checkout recusa frete alterado e UF inexistente sem reservar estoque', async () => {
    const criado = await req('/painel/produtos', produto, lojistaToken);
    assert.equal(criado.status, 201);
    const corpo = { itens: [{ produtoId: criado.data.id, modelo: 'Único', quantidade: 1, precoEsperado: 20 }], entrega, pagamento: 'pix', freteEsperado: 999 };
    assert.equal((await req('/lojas/loja-teste/pedidos', corpo)).status, 409);
    assert.equal((await req('/lojas/loja-teste/pedidos', { ...corpo, entrega: { ...entrega, estado: 'ZZ' }, freteEsperado: undefined })).status, 400);
    const [[p]] = await pool.query('SELECT estoque FROM produtos WHERE id=?', [criado.data.id]);
    assert.equal(p.estoque, 10);
  });

  await t.test('respostas de conta e painel não são armazenadas em cache', async () => {
    for (const rota of ['/painel/loja', '/config']) {
      const r = await fetch(base + rota, { headers: { Authorization: 'Bearer ' + lojistaToken } });
      assert.equal(r.headers.get('cache-control'), 'no-store');
    }
  });

  await t.test('uma loja não lista, edita nem exclui o produto de outra loja', async () => {
    const criado = await req('/painel/produtos', produto, lojistaToken);
    const outro = require('../src/middlewares/auth').assinar({ tipo: 'lojista', id: 1, versao: 1 });
    const lista = await req('/painel/produtos', null, outro);
    assert.equal(lista.status, 200);
    assert.equal(lista.data.some(p => p.id === criado.data.id), false);
    assert.equal((await req('/painel/produtos/' + criado.data.id, produto, outro, 'PUT')).status, 404);
    assert.equal((await req('/painel/produtos/' + criado.data.id, null, outro, 'DELETE')).status, 404);
    const [[p]] = await pool.query('SELECT loja_id, estoque FROM produtos WHERE id=?', [criado.data.id]);
    assert.equal(p.loja_id, lojaId); assert.equal(p.estoque, 10);
  });

  await t.test('upload aceita imagem e rejeita SVG, campos extras e usuário sem login', async () => {
    const enviar = async (conteudo, nome, extra = false, autenticar = true) => {
      const form = new FormData();
      form.append('arquivo', new Blob([conteudo]), nome);
      if (extra) form.append('campo', 'invalido');
      return fetch(base + '/painel/upload', { method: 'POST', headers: autenticar ? { Authorization: 'Bearer ' + lojistaToken } : {}, body: form });
    };
    const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    assert.equal((await enviar(png, 'foto.png')).status, 201);
    assert.equal((await enviar('<svg onload="alert(1)"></svg>', 'foto.png')).status, 400);
    assert.equal((await enviar(png, 'foto.png', true)).status, 400);
    assert.equal((await enviar(png, 'foto.png', false, false)).status, 401);
  });

  await t.test('excluir produto preserva a imagem ainda usada por outro cadastro', async () => {
    const nome = crypto.randomBytes(12).toString('hex') + '.png';
    const pasta = path.join(env.uploadDir, String(lojaId));
    await fs.mkdir(pasta, { recursive: true });
    const arquivo = path.join(pasta, nome);
    await fs.writeFile(arquivo, Buffer.from('89504e470d0a1a0a00000000', 'hex'));
    const url = `/uploads/${lojaId}/${nome}`;
    const a = await req('/painel/produtos', { ...produto, imagens: [url] }, lojistaToken);
    const b = await req('/painel/produtos', { ...produto, imagens: [url] }, lojistaToken);
    assert.equal(a.status, 201); assert.equal(b.status, 201);
    assert.equal((await req('/painel/produtos/' + a.data.id, null, lojistaToken, 'DELETE')).status, 200);
    await require('../src/middlewares/upload').apagarImagem(url, lojaId);
    await fs.access(arquivo);
    assert.equal((await req('/painel/produtos/' + b.data.id, null, lojistaToken, 'DELETE')).status, 200);
    await require('../src/middlewares/upload').apagarImagem(url, lojaId);
    await assert.rejects(fs.access(arquivo), { code: 'ENOENT' });
  });

  await t.test('pagamento aprovado sem valor numérico válido não confirma o pedido', async () => {
    const criado = await req('/painel/produtos', produto, lojistaToken);
    const r = await req('/lojas/loja-teste/pedidos', { itens: [{ produtoId: criado.data.id, modelo: 'Único', quantidade: 1 }], entrega, pagamento: 'pix' });
    assert.equal(r.status, 201);
    const [[p]] = await pool.query('SELECT * FROM pedidos WHERE codigo=?', [r.data.codigo]);
    for (const transaction_amount of [undefined, 'NaN', null, -10]) {
      await assert.rejects(mp.aplicar(p, { id: '9876543', external_reference: p.codigo, currency_id: 'BRL', status: 'approved', transaction_amount }));
    }
    const [[atual]] = await pool.query('SELECT status FROM pedidos WHERE id=?', [p.id]);
    assert.equal(atual.status, 'novo');
    await req('/painel/pedidos/' + p.id + '/status', { status: 'cancelado' }, lojistaToken, 'PATCH');
  });

  await t.test('pedido pago não volta a novo nem perde a proteção contra expiração', async () => {
    const criado = await req('/painel/produtos', produto, lojistaToken);
    const r = await req('/lojas/loja-teste/pedidos', { itens: [{ produtoId: criado.data.id, modelo: 'Único', quantidade: 1 }], entrega, pagamento: 'pix' });
    const [[p]] = await pool.query('SELECT * FROM pedidos WHERE codigo=?', [r.data.codigo]);
    const rota = '/painel/pedidos/' + p.id + '/status';
    assert.equal((await req(rota, { status: 'pago' }, lojistaToken, 'PATCH')).status, 200);
    assert.equal((await req(rota, { status: 'novo' }, lojistaToken, 'PATCH')).status, 400);
    await pool.query('UPDATE pedidos SET expira_em=DATE_SUB(NOW(),INTERVAL 1 HOUR) WHERE id=?', [p.id]);
    await require('../src/reservas').expirarPedido(p.id);
    const [[atual]] = await pool.query('SELECT status FROM pedidos WHERE id=?', [p.id]);
    assert.equal(atual.status, 'pago');
    await req(rota, { status: 'cancelado' }, lojistaToken, 'PATCH');
  });

  await t.test('cadastros concorrentes liberam conexões antes de enviar os códigos', { timeout: 15000 }, async () => {
    const respostas = await Promise.all(Array.from({ length: 12 }, (_, i) => fetch(base + '/auth/registro', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ nomeLoja: 'Concorrencia Revisao ' + i, email: `concorrencia-${i}@example.com`, senha: 'Teste@1234' }),
    })));
    for (const r of respostas) {
      assert.equal(r.status, 201);
      assert.equal((await r.json()).modoEnvio, 'smtp');
    }
  });
};
