const { httpError } = require('./utils');
const { modelosDoProduto } = require('./variacoes');

function validarVariantes(lista, produto, imagens) {
  if (!Array.isArray(lista) || lista.length > 120) throw httpError(400, 'Lista de variações inválida (máximo 120).');
  if (!lista.length) return [];
  const modelos = modelosDoProduto(produto);
  if (lista.length !== modelos.length) throw httpError(400, 'Configure todas as combinações, inclusive as ocultas.');
  const vistos = new Set(), codigos = new Set();
  return lista.map(v => {
    if (!v || !modelos.includes(v.modelo) || vistos.has(v.modelo)) throw httpError(400, 'Variação repetida ou incompatível com as características.');
    vistos.add(v.modelo);
    const preco = Number(v.preco), estoque = Number(v.estoque);
    const antigo = v.preco_antigo === '' || v.preco_antigo == null ? null : Number(v.preco_antigo);
    if (v.preco === '' || v.preco == null || !Number.isFinite(preco) || preco <= 0 || preco > 9999999.99 || Math.abs(preco * 100 - Math.round(preco * 100)) > 0.00001) throw httpError(400, 'Preço da variação inválido. Use um valor positivo com até duas casas decimais.');
    if (v.estoque === '' || v.estoque == null || !Number.isSafeInteger(estoque) || estoque < 0 || estoque > 9999999) throw httpError(400, 'Estoque da variação inválido.');
    if (antigo !== null && (!Number.isFinite(antigo) || antigo <= preco || antigo > 9999999.99 || Math.abs(antigo * 100 - Math.round(antigo * 100)) > 0.00001)) throw httpError(400, 'O preço antigo da variação precisa ser maior que o preço atual, com até duas casas decimais.');
    const sku = typeof v.sku === 'string' ? v.sku.trim() : '';
    if (sku.length > 80 || (sku && codigos.has(sku.toLowerCase()))) throw httpError(400, 'Use códigos de até 80 caracteres, sem repetir no produto.');
    if (sku) codigos.add(sku.toLowerCase());
    const imagem = v.imagem_url || null;
    if (imagem && !imagens.includes(imagem)) throw httpError(400, 'A foto da variação precisa estar na galeria do produto.');
    if (v.ativo !== undefined && ![true,false,0,1].includes(v.ativo)) throw httpError(400, 'Visibilidade da variação inválida.');
    return {modelo:v.modelo,preco,preco_antigo:antigo,estoque,sku,imagem_url:imagem,ativo:v.ativo === false || v.ativo === 0 ? 0 : 1};
  });
}

async function carregar(conn, produtos) {
  if (!produtos.length) return;
  const [rows] = await conn.query('SELECT * FROM produto_variacoes WHERE produto_id IN (?) ORDER BY id', [produtos.map(p=>p.id)]);
  produtos.forEach(p => { p.variantes = rows.filter(v=>v.produto_id===p.id && !v.arquivada);p.variantes_arquivadas=rows.filter(v=>v.produto_id===p.id && v.arquivada && v.estoque>0); });
}

async function resumir(conn, id) {
  const [[p]] = await conn.query('SELECT variacoes_ativas FROM produtos WHERE id=?', [id]);
  if (!p || !p.variacoes_ativas) return;
  const [rows] = await conn.query('SELECT preco,preco_antigo,estoque FROM produto_variacoes WHERE produto_id=? AND arquivada=0 AND ativo=1 ORDER BY (estoque>0) DESC, preco, id', [id]);
  const primeira=rows[0];
  await conn.query('UPDATE produtos SET estoque=?,preco=COALESCE(?,preco),preco_antigo=?,versao=versao+1 WHERE id=?', [rows.reduce((n,v)=>n+v.estoque,0),primeira?.preco ?? null,primeira?.preco_antigo ?? null,id]);
}

async function gravar(conn, id, lista) {
  if (lista === undefined) return;
  const [[p]] = await conn.query('SELECT variacoes_ativas,preco FROM produtos WHERE id=? FOR UPDATE', [id]);
  await conn.query('UPDATE produto_variacoes SET arquivada=1 WHERE produto_id=?', [id]);
  for (const v of lista) {
    await conn.query(`INSERT INTO produto_variacoes (produto_id,modelo,preco,preco_antigo,estoque,sku,imagem_url,ativo,arquivada)
      VALUES (?,?,?,?,?,?,?,?,0) ON DUPLICATE KEY UPDATE preco=VALUES(preco),preco_antigo=VALUES(preco_antigo),estoque=VALUES(estoque),sku=VALUES(sku),imagem_url=VALUES(imagem_url),ativo=VALUES(ativo),arquivada=0`, [id,v.modelo,v.preco,v.preco_antigo,v.estoque,v.sku,v.imagem_url,v.ativo]);
  }
  // Liga os pedidos antigos à combinação correta sem redistribuir o estoque disponível.
  // Nomes antigos que saíram do cadastro permanecem arquivados para receber devoluções.
  if (lista.length && !p.variacoes_ativas) {
    const [antigos]=await conn.query('SELECT DISTINCT modelo COLLATE utf8mb4_bin AS modelo FROM pedido_itens WHERE produto_id=? AND variacao_id IS NULL',[id]);
    for (const antigo of antigos) {
      await conn.query('INSERT IGNORE INTO produto_variacoes (produto_id,modelo,preco,estoque,ativo,arquivada) VALUES (?,?,?,0,0,1)',[id,antigo.modelo,p.preco]);
      const [[v]]=await conn.query('SELECT id FROM produto_variacoes WHERE produto_id=? AND modelo=?',[id,antigo.modelo]);
      await conn.query('UPDATE pedido_itens SET variacao_id=? WHERE produto_id=? AND BINARY modelo=BINARY ? AND variacao_id IS NULL',[v.id,id,antigo.modelo]);
    }
  } else if (!lista.length && p.variacoes_ativas) {
    await conn.query('UPDATE pedido_itens SET variacao_id=NULL WHERE produto_id=?',[id]);
    await conn.query('UPDATE produto_variacoes SET estoque=0 WHERE produto_id=?',[id]);
  }
  await conn.query('UPDATE produtos SET variacoes_ativas=? WHERE id=?', [lista.length?1:0,id]);
  await resumir(conn,id);
}

function escolher(p, modelo) {
  if (!p.variacoes_ativas) return null;
  const v=(p.variantes||[]).find(v=>v.modelo===modelo && v.ativo && !v.arquivada);
  if (!v) throw httpError(400, `Combinação indisponível para "${p.nome}". Escolha outra opção.`);
  return v;
}

function reservar(contagem, p, v, quantidade) {
  const chave=v?'v'+v.id:'p'+p.id;
  const linha=contagem.get(chave)||{p,v,qtd:0};
  linha.qtd+=quantidade;contagem.set(chave,linha);
}
async function baixar(conn, contagem) {
  for (const {p,v,qtd} of contagem.values()) {
    const estoque=v?v.estoque:p.estoque;
    if (estoque<qtd) throw httpError(409, `Estoque insuficiente de "${p.nome}"${v?' ('+v.modelo+')':''} (restam ${estoque}).`);
  }
  for (const {p,v,qtd} of contagem.values()) {
    if (v) await conn.query('UPDATE produto_variacoes SET estoque=estoque-? WHERE id=?',[qtd,v.id]);
    else await conn.query('UPDATE produtos SET estoque=estoque-?,versao=versao+1 WHERE id=?',[qtd,p.id]);
  }
  for (const id of new Set([...contagem.values()].filter(l=>l.v).map(l=>l.p.id))) await resumir(conn,id);
}

module.exports={validarVariantes,carregar,resumir,gravar,escolher,reservar,baixar};
