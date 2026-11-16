(function(global){
  const {formatPrice, escapeHtml} = Store.utils;
  const {breadcrumb, categoryColor, emptyState, productVisual} = Store.components;

  function render(){
    const items = Store.state.getCartItems();
    const subtotal = Store.state.getCartSubtotal();
    const shipping = Store.state.getShipping(subtotal);
    const store = Store.data.getStore();
    const crumbs = breadcrumb([{label:'Início',href:'#/home'},{label:'Carrinho',href:'#'}]);

    if(!items.length){
      return `${crumbs}
      <div class="cart-page">
        ${emptyState('fa-cart-shopping','Seu carrinho está vazio','Explore os produtos e encontre algo que você goste.', `<a class="btn btn-dark" href="#/categoria">Continuar comprando</a>`)}
      </div>`;
    }

    const faltaGratis = store.frete_gratis_acima > 0 && shipping > 0 ? store.frete_gratis_acima - subtotal : 0;

    return `${crumbs}
    <div class="cart-page">
      <div class="cart-page-title">Meu carrinho</div>
      <div class="cart-page-layout">
        <div>
          <div class="cart-table">
            ${items.map(item=>`
              <div class="cart-row">
                <div class="cart-row-img" style="background:${categoryColor(item.product.category)}">${productVisual(item.product)}</div>
                <div>
                  <div class="cart-row-name">${escapeHtml(item.product.name)}</div>
                  ${item.product.models.length>1 ? `<div class="cart-row-variant">${escapeHtml(item.variant)}</div>` : ''}
                  <div class="cart-row-unit">${formatPrice(item.product.price)} / un.</div>
                  ${item.product.unavailable||item.qty>item.product.stock?'<p role="alert">Opção indisponível ou estoque insuficiente. Remova ou ajuste este item.</p>':''}
                </div>
                <div class="qty-stepper">
                  <button class="cart-qty-btn" onclick="Store.state.updateCartQty(${item.productId},${Store.utils.jsArg(item.variant)},-1)">−</button>
                  <span class="cart-qty">${item.qty}</span>
                  <button class="cart-qty-btn" onclick="Store.state.updateCartQty(${item.productId},${Store.utils.jsArg(item.variant)},1)">+</button>
                </div>
                <div class="cart-row-price">${formatPrice(item.product.price*item.qty)}</div>
                <button class="cart-remove" title="Remover" onclick="Store.state.removeFromCart(${item.productId},${Store.utils.jsArg(item.variant)})"><i class="fa-solid fa-trash"></i></button>
              </div>`).join('')}
          </div>
          <a class="continue-shopping" href="#/categoria"><i class="fa-solid fa-arrow-left"></i> Continuar comprando</a>
        </div>

        <div class="summary-card">
          <h3>Resumo do pedido</h3>
          <div class="summary-row"><span>Subtotal (${Store.state.getCartCount()} itens)</span><span>${formatPrice(subtotal)}</span></div>
          <div class="summary-row"><span>Frete</span><span>${shipping===0?'Grátis':formatPrice(shipping)}</span></div>
          ${faltaGratis>0 ? `<div class="privacy-note" style="margin:4px 0;">Faltam ${formatPrice(faltaGratis)} para ganhar frete grátis!</div>` : ''}
          <div class="summary-total"><span>Total</span><span>${formatPrice(subtotal+shipping)}</span></div>
          <button class="btn btn-dark btn-block" style="margin-top:16px;" onclick="Store.router.navigate('checkout')">Ir para pagamento <i class="fa-solid fa-arrow-right"></i></button>
        </div>
      </div>
    </div>`;
  }

  Store.router.register('carrinho', {render});
})(window);
