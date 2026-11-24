(function(global){
  const {formatPrice, escapeHtml} = Store.utils;
  const {breadcrumb, emptyState} = Store.components;
  let selectedPayment = 'pix';
  let enviando = false;

  const ESTADOS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
  const PAGAMENTOS = [
    {id:'pix',    titulo:'PIX',               desc:'A loja orientará o pagamento e confirmará o recebimento.'},
    {id:'cartao', titulo:'Cartão de crédito', desc:'Consulte as condições com a loja.'},
    {id:'boleto', titulo:'Boleto bancário',   desc:'Consulte a disponibilidade e o vencimento com a loja.'},
  ];

  // Com Mercado Pago conectado, as descrições refletem o pagamento online de verdade
  const DESC_ONLINE = {pix:'QR Code na hora, confirmação automática.', cartao:'Pagamento seguro pelo Mercado Pago.', boleto:'Gerado pelo Mercado Pago.'};
  const opcoes = () => Store.data.getStore().pagamento_online ? PAGAMENTOS.map(p=>({...p, desc:DESC_ONLINE[p.id]})) : PAGAMENTOS;

  // Carrinho vazio (ou alguém abriu #/checkout direto pelo endereço): volta para o carrinho
  const guard = () => Store.state.checkoutPendente() ? null : !Store.state.getCartItems().length ? {to:'#/carrinho', msg:'Seu carrinho está vazio.'} : Store.state.cartIssues().length ? {to:'#/carrinho',msg:Store.state.cartIssues()[0]} : null;

  function render(){
    if (Store.state.checkoutPendente()) return `<div class="checkout-card"><h2>Confira seu pedido</h2>
      <p>A última tentativa ficou sem confirmação. Ao continuar, usaremos os mesmos itens, endereço e pagamento.</p>
      <button class="btn btn-dark" type="button" id="btn-finalizar" onclick="Store.pages_.checkout.submitFromButton()">Retomar pedido</button></div>`;
    const items = Store.state.getCartItems();
    const subtotal = Store.state.getCartSubtotal();
    const shipping = Store.state.getShipping(subtotal);
    const session = Store.state.getSession();
    const store = Store.data.getStore();

    return `
    <div class="checkout-layout">
      <div>
        <div class="checkout-title">Finalizar compra</div>
        <form id="checkout-form" onsubmit="Store.pages_.checkout.submit(event)">
          <div class="checkout-card">
            <h3><i class="fa-solid fa-address-card"></i> Dados para entrega</h3>
            <div class="form-group"><label class="form-label">Nome completo *</label><input class="form-input" name="nome" required value="${session?escapeHtml(session.nome):''}"></div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">E-mail *</label><input class="form-input" type="email" name="email" required autocomplete="email" value="${session?escapeHtml(session.email):''}"></div>
              <div class="form-group"><label class="form-label">Telefone / WhatsApp (opcional)</label><input class="form-input" type="tel" name="telefone" autocomplete="tel" inputmode="tel" data-mascara="telefone" minlength="14" placeholder="(47) 90000-0000"></div>
            </div>
          </div>
          <div class="checkout-card">
            <h3><i class="fa-solid fa-location-dot"></i> Endereço de entrega</h3>
            <div class="form-row form-row-cep">
              ${JL.cep.campo({name:'cep', label:'CEP', required:true, alvos:{rua:'rua', bairro:'bairro', cidade:'cidade', uf:'estado', foco:'numero'}})}
              <div></div>
            </div>
            <div class="form-row form-row-rua">
              <div class="form-group"><label class="form-label">Rua / Avenida *</label><input class="form-input" name="rua" required autocomplete="address-line1" maxlength="150"></div>
              <div class="form-group"><label class="form-label">Número *</label><input class="form-input" name="numero" required maxlength="10" placeholder="123 ou S/N"></div>
            </div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">Complemento</label><input class="form-input" name="complemento" maxlength="60" placeholder="Apto, bloco, referência"></div>
              <div class="form-group"><label class="form-label">Bairro *</label><input class="form-input" name="bairro" required maxlength="60"></div>
            </div>
            <div class="form-row form-row-cidade">
              <div class="form-group"><label class="form-label">Cidade *</label><input class="form-input" name="cidade" required autocomplete="address-level2" maxlength="80" value="${escapeHtml(store.cidade)}"></div>
              <div class="form-group"><label class="form-label">Estado *</label>
                <select class="form-input" name="estado" autocomplete="address-level1">${ESTADOS.map(e=>`<option ${e==='SC'?'selected':''}>${e}</option>`).join('')}</select>
              </div>
            </div>
          </div>
        </form>
        ${session ? '' : `<p class="privacy-note">Dica: <a href="#/login" onclick="event.preventDefault();Store.router.goLogin()" style="color:var(--primary);">entre na sua conta</a> para acompanhar o pedido depois.</p>`}
      </div>
      <div>
        <div class="order-card">
          <h3>Seu pedido</h3>
          ${items.map(i=>`<div class="order-row"><span>${escapeHtml(i.product.name)}${i.product.models.length>1?` (${escapeHtml(i.variant)})`:''} × ${i.qty}</span><span>${formatPrice(i.product.price*i.qty)}</span></div>`).join('')}
          <div class="order-row"><span>Frete</span><span>${shipping===0?'Grátis':formatPrice(shipping)}</span></div>
          <div class="order-total"><span>Total</span><span>${formatPrice(subtotal+shipping)}</span></div>

          <div style="margin:16px 0;">
            ${opcoes().map(p=>`
            <div class="payment-opt ${selectedPayment===p.id?'selected':''}" onclick="Store.pages_.checkout.selectPayment('${p.id}')">
              <input type="radio" name="payment" ${selectedPayment===p.id?'checked':''}>
              <div class="payment-opt-info">
                <div class="payment-opt-title">${p.titulo}</div>
                <div style="font-size:11px;color:var(--text-muted);">${p.desc}</div>
              </div>
            </div>`).join('')}
          </div>

          <div class="privacy-note">A loja usa seus dados para atender ao pedido, cobrar e entregar. <a href="privacidade.html?loja=${encodeURIComponent(store.slug)}" target="_blank" rel="noopener">Ver aviso de privacidade e direitos</a></div>
          <button class="btn btn-dark btn-block" type="button" id="btn-finalizar" onclick="Store.pages_.checkout.submitFromButton()">Finalizar pedido</button>
          <p class="privacy-note">O estoque fica reservado por até ${Number(store.reserva_horas) || 72} horas enquanto aguardamos o pagamento. Depois, o pedido pode ser cancelado.</p>
        </div>
      </div>
    </div>`;
  }

  // Troca a forma de pagamento sem redesenhar a página (senão o formulário perderia o que foi digitado)
  function selectPayment(p){
    selectedPayment = p;
    Store.utils.qsa('.payment-opt').forEach((el,i)=>{
      const ativo = PAGAMENTOS[i].id === p;
      el.classList.toggle('selected', ativo);
      el.querySelector('input').checked = ativo;
    });
  }

  async function processOrder(form){
    if (enviando) return;
    if(form && !form.checkValidity()){ form.reportValidity(); return; }
    const btn = document.getElementById('btn-finalizar');
    const d = form ? Object.fromEntries(new FormData(form).entries()) : {};
    // O servidor guarda o endereço numa linha só: "Rua X, 123 - Apto 2 - Bairro"
    const endereco = form && [`${d.rua.trim()}, ${d.numero.trim()}`, d.complemento.trim(), d.bairro.trim()].filter(Boolean).join(' - ');
    const entrega = {nome:d.nome, email:d.email, telefone:d.telefone, cep:d.cep, cidade:d.cidade, estado:d.estado, endereco};
    enviando = true;
    if(btn){ btn.disabled = true; btn.textContent = 'Enviando pedido...'; }
    try{
      const pedido = await Store.state.placeOrder(entrega, selectedPayment);
      // Cartão e boleto: o cliente paga na página do Mercado Pago e volta para a loja
      if(pedido.gateway && pedido.gateway.tipo === 'redirect' && /^https:\/\//.test(pedido.gateway.url)){
        if(btn) btn.textContent = 'Indo para o Mercado Pago...';
        location.href = pedido.gateway.url;
        return;
      }
      history.replaceState(null, '', '#/pedido-confirmado'); // "voltar" não cai num checkout vazio
      Store.state.refresh();
    }catch(err){
      Store.router.render({scroll:false});
      const atualizado=document.getElementById('checkout-form');
      if(atualizado) for(const [nome,valor] of Object.entries(d)) {const campo=atualizado.elements.namedItem(nome);if(campo)campo.value=valor;}
      Store.actions.showToast(err.message, 'error');
      const b = document.getElementById('btn-finalizar');
      if(b) b.disabled = false;
    } finally { enviando = false; }
  }

  function submit(event){ event.preventDefault(); processOrder(event.target); }
  // O botão fica fora do <form> (junto do resumo), então chamamos direto no clique.
  function submitFromButton(){
    const form = document.getElementById('checkout-form');
    if(form || Store.state.checkoutPendente()) processOrder(form);
  }

  Store.router.register('checkout', {render, guard});
  global.Store.pages_ = global.Store.pages_ || {};
  global.Store.pages_.checkout = {selectPayment, submit, submitFromButton};
})(window);
