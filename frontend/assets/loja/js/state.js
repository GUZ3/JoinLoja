/* ==========================================================================
   STATE — carrinho, favoritos e sessão do cliente.
   Fica guardado no navegador (localStorage), separado por loja: o carrinho
   da loja A não aparece na loja B. O pedido em si é enviado ao servidor.
   ========================================================================== */
(function(global){

  let prefix = 'jl:';
  let cart = [];       // {productId, variant, qty}
  let wishlist = [];   // [productId]
  let session = null;  // {nome, email, token}
  let lastOrder = null;
  let slugLoja = '';
  let enviandoPedido = false;
  // O último pedido fica na sessão do navegador: quem volta da página do Mercado Pago reencontra a confirmação
  const chaveUltimo = () => 'jl_pedido_' + slugLoja;
  const lerUltimo = () => { try { return JSON.parse(sessionStorage.getItem(chaveUltimo()) || 'null'); } catch(e) { return null; } };

  const listeners = new Set();
  function notify(){ listeners.forEach(fn=>fn()); }

  function save(){
    try{
      localStorage.setItem(prefix+'cart', JSON.stringify(cart));
      localStorage.setItem(prefix+'wishlist', JSON.stringify(wishlist));
      localStorage.setItem(prefix+'session', JSON.stringify(session));
    }catch(e){ /* navegador sem localStorage: segue só em memória */ }
  }
  function read(key, fallback){
    try{ const v = JSON.parse(localStorage.getItem(prefix+key)); return v ?? fallback; }
    catch(e){ return fallback; }
  }

  const findLine = (productId, variant) => cart.find(l=>l.productId===productId && l.variant===variant);
  const changed = () => { save(); notify(); };
  const selecionado=(p,v)=>Store.utils?.variantProduct ? Store.utils.variantProduct(p,v) : p;

  const state = {
    init(slug){
      prefix = `jl:${slug}:`;
      slugLoja = slug;
      lastOrder = null;
      const salvo=read('cart', []);
      cart = Array.isArray(salvo)?salvo.filter(l=>l && Number.isInteger(l.productId) && typeof l.variant==='string' && Number.isInteger(l.qty) && l.qty>0 && l.qty<=99):[];
      const favoritos = read('wishlist', []);
      wishlist = Array.isArray(favoritos) ? [...new Set(favoritos.filter(id => Number.isSafeInteger(id) && id > 0))] : [];
      const conta = read('session', null);
      session = conta && typeof conta.nome === 'string' && typeof conta.email === 'string' && typeof conta.token === 'string' && conta.token ? conta : null;
    },
    onChange(fn){ listeners.add(fn); return ()=>listeners.delete(fn); },

    // ---------------- CARRINHO ----------------
    // Não deixa pôr no carrinho mais do que tem no estoque (somando todas as opções do produto).
    // Devolve false quando não coube. O servidor confere de novo ao fechar o pedido.
    addToCart(productId, variant, qty=1){
      const product = Store.data.getProductById(productId);
      if (!product || !Number.isInteger(qty) || qty<1) return false;
      const opcao=selecionado(product,variant);
      const noCarrinho = cart.filter(l=>l.productId===productId && (!product.hasVariants || l.variant===variant)).reduce((s,l)=>s+l.qty, 0);
      if(opcao.unavailable || noCarrinho + qty > Math.min(99,opcao.stock)) return false;
      const line = findLine(productId, variant);
      if(line) line.qty += qty; else cart.push({productId, variant, qty});
      changed();
      return true;
    },
    updateCartQty(productId, variant, delta){
      const line = findLine(productId, variant);
      if(!line) return;
      const product = Store.data.getProductById(productId);
      const opcao=product?selecionado(product,variant):null;
      const outras = cart.filter(l=>l.productId===productId && l!==line && (!product?.hasVariants || l.variant===variant)).reduce((s,l)=>s+l.qty, 0);
      const max = opcao ? Math.max(1, Math.min(99,opcao.stock - outras)) : line.qty;
      const nova = Math.min(max, Math.max(1, line.qty + delta));
      if(delta > 0 && nova === line.qty) Store.actions.showToast(`Só temos ${product ? product.stock : line.qty} unidade(s) desse produto.`, 'error');
      line.qty = nova;
      changed();
    },
    removeFromCart(productId, variant){
      cart = cart.filter(l=>!(l.productId===productId && l.variant===variant));
      changed();
    },
    clearCart(){ cart = []; changed(); },
    getCartLines(){ return cart; },
    getCartItems(){
      return cart.map(line=>{
        const product = Store.data.getProductById(line.productId);
        return {...line, product:product?selecionado(product,line.variant):{id:line.productId,name:'Produto removido',models:[],price:0,stock:0,icon:'fa-box',unavailable:true}};
      }).filter(Boolean);
    },
    getCartCount(){ return state.getCartItems().reduce((s,l)=>s+l.qty, 0); },
    getCartSubtotal(){
      return state.getCartItems().reduce((s,i)=>s + Math.round(i.product.price*100)*i.qty, 0)/100;
    },
    cartIssues(){
      const problemas=[];
      for (const line of cart) {
        const p=Store.data.getProductById(line.productId);
        if (!p) {problemas.push('Um produto foi removido. Retire-o do carrinho.');continue;}
        const v=selecionado(p,line.variant);
        const total=cart.filter(l=>l.productId===p.id && (!p.hasVariants || l.variant===line.variant)).reduce((n,l)=>n+l.qty,0);
        if (v.unavailable || total>v.stock) problemas.push(`${p.name} (${line.variant}): opção indisponível ou quantidade acima do estoque. Ajuste o carrinho.`);
      }
      return [...new Set(problemas)];
    },
    // mesma regra do servidor: frete grátis acima de um valor definido pela loja
    getShipping(subtotal = state.getCartSubtotal()){
      const loja = Store.data.getStore();
      if(subtotal <= 0) return 0;
      return subtotal >= loja.frete_gratis_acima ? 0 : loja.frete_padrao;
    },

    // ---------------- FAVORITOS ----------------
    toggleWishlist(productId){
      productId = Number(productId);
      if(wishlist.includes(productId)) wishlist = wishlist.filter(id=>id!==productId);
      else wishlist.push(productId);
      changed();
      return wishlist.includes(productId);
    },
    isWishlisted(productId){ return wishlist.includes(Number(productId)); },
    getWishlistItems(){ return wishlist.map(id=>Store.data.getProductById(id)).filter(Boolean); },

    // ---------------- SESSÃO ----------------
    setSession(cliente, token){ session = {nome: cliente.nome, email: cliente.email, token}; changed(); },
    logout(){ session = null; changed(); },
    getSession(){ return session; },
    getToken(){ return session ? session.token : null; },
    isLoggedIn(){ return !!session; },

    // ---------------- PEDIDO ----------------
    // O servidor calcula os valores; os valores conferidos detectam mudanças no catálogo.
    async placeOrder(entrega, pagamento){
      if (enviandoPedido) throw new Error('Seu pedido já está sendo enviado. Aguarde a confirmação.');
      enviandoPedido = true;
      try {
        const antes=JSON.stringify(state.getCartItems().map(i=>[i.productId,i.variant,i.product.price]));
        const freteAntes = state.getShipping();
        if (Store.data.load) await Store.data.load();
        const problemas=state.cartIssues();
        if (problemas.length) {notify();throw new Error(problemas[0]);}
        const depois=JSON.stringify(state.getCartItems().map(i=>[i.productId,i.variant,i.product.price]));
        if (antes!==depois) {notify();throw new Error('Um preço mudou. Confira os valores atualizados antes de finalizar novamente.');}
        if (freteAntes !== state.getShipping()) {notify();throw new Error('O frete mudou. Confira os valores atualizados antes de finalizar novamente.');}
        const itens = state.getCartItems().map(l=>({produtoId:l.productId, modelo:l.variant, quantidade:l.qty,precoEsperado:l.product.price}));
        let r;
        try {r = await Store.api.post('/pedidos', {itens, entrega, pagamento, freteEsperado: state.getShipping()});}
        catch(err) {
          if ([400,409].includes(err.status) && Store.data.load) {try {await Store.data.load();notify();}catch(e){/* mantém o erro original do pedido */}}
          throw err;
        }
        lastOrder = {...r, email: entrega.email};
        try { sessionStorage.setItem(chaveUltimo(), JSON.stringify(lastOrder)); } catch(e) { /* sem sessionStorage: segue sem */ }
        cart = [];
        save(); // a tela é redesenhada por quem chamou, já na página de confirmação
        return lastOrder;
      } finally { enviandoPedido = false; }
    },
    refresh(){ notify(); },
    getLastOrder(){ return lastOrder || (lastOrder = lerUltimo()); },
  };

  global.Store = global.Store || {};
  global.Store.state = state;
})(window);
