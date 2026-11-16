// O pedido deve estar travado com FOR UPDATE antes de chamar esta função.
async function devolver(conn, pedido) {
  if (!pedido.baixou_estoque) return;
  const [produtos] = await conn.query('SELECT DISTINCT produto_id FROM pedido_itens WHERE pedido_id=? AND produto_id IS NOT NULL',[pedido.id]);
  const ids=produtos.map(i=>i.produto_id);
  if (ids.length) await conn.query('SELECT id FROM produtos WHERE id IN (?) ORDER BY id FOR UPDATE',[ids]);
  // Lê as referências novamente depois de travar os produtos: o lojista pode ter
  // trocado o modo de estoque enquanto o cancelamento aguardava a trava.
  const [itens] = await conn.query('SELECT produto_id,variacao_id,quantidade FROM pedido_itens WHERE pedido_id=? AND produto_id IS NOT NULL ORDER BY produto_id,variacao_id FOR UPDATE',[pedido.id]);
  for (const i of itens) {
    if (i.variacao_id) await conn.query('UPDATE produto_variacoes SET estoque=estoque+? WHERE id=? AND produto_id=?',[Number(i.quantidade),i.variacao_id,i.produto_id]);
    else await conn.query('UPDATE produtos SET estoque = estoque + ?,versao=versao+1 WHERE id = ?', [Number(i.quantidade), i.produto_id]);
  }
  for (const id of ids) await require('./variantes').resumir(conn,id);
  await conn.query('UPDATE pedidos SET baixou_estoque = 0 WHERE id = ?', [pedido.id]);
}
module.exports = { devolver };
