// Valores aceitos nos pedidos. As telas mostram os nomes bonitos; o banco guarda a chave (à esquerda).
module.exports = {
  STATUS: ['novo', 'pago', 'enviado', 'entregue', 'cancelado'],
  UFS: ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'],

  // Onde a venda aconteceu (pedidos lançados à mão no painel podem vir de qualquer canal)
  CANAIS: ['loja_virtual', 'whatsapp', 'instagram', 'facebook', 'loja_fisica', 'telefone', 'marketplace', 'outro'],

  // Formas de pagamento. A vitrine oferece só as 3 primeiras; o painel aceita todas.
  PAGAMENTOS: ['pix', 'cartao', 'boleto', 'debito', 'dinheiro', 'transferencia', 'outro'],
  PAGAMENTOS_VITRINE: ['pix', 'cartao', 'boleto'],

  // Como o pedido chega ao cliente. "entrega" = frete padrão da loja (pedidos feitos na vitrine).
  ENTREGAS: ['entrega', 'retirada', 'entrega_propria', 'correios', 'transportadora'],

  // Links aceitos nos banners: só telas da própria vitrine (nada de javascript: ou sites de fora)
  LINK_INTERNO: /^#\/[a-z0-9\-/?=&]{0,200}$/,
};
