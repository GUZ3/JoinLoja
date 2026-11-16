/* ==========================================================================
   ACTIONS — pontes entre os elementos (onclick=...) e o estado/UI.
   ========================================================================== */
(function(global){

  function showToast(msg, type='success'){
    const t = document.getElementById('toast');
    if(!t) return;
    t.innerHTML = `<i class="fa-solid ${type==='error'?'fa-circle-exclamation':'fa-circle-check'}"></i><span>${Store.utils.escapeHtml(msg)}</span>`;
    t.className = 'toast show' + (type==='error' ? ' toast-error' : '');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(()=> t.classList.remove('show'), 2800);
  }

  function openCart(){
    document.getElementById('cart-overlay').classList.add('open');
    document.getElementById('cart-sidebar').classList.add('open');
    document.body.style.overflow='hidden';
  }
  function closeCart(){
    document.getElementById('cart-overlay').classList.remove('open');
    document.getElementById('cart-sidebar').classList.remove('open');
    document.body.style.overflow='';
  }

  function quickAdd(productId){
    const product = Store.data.getProductById(productId);
    if(!product || product.stock===0) return;
    if (product.models.length > 1) { Store.router.navigate('produto', product.id); return; }
    if(!Store.state.addToCart(product.id, product.models[0], 1)) return showToast(`Só temos ${product.stock} unidade(s) de ${product.name}.`, 'error');
    showToast(`${product.name} adicionado ao carrinho!`);
    openCart();
  }

  function toggleWishlist(productId){
    const active = Store.state.toggleWishlist(productId);
    showToast(active ? 'Adicionado aos favoritos' : 'Removido dos favoritos');
  }

  function copyText(texto, msg){
    if(navigator.clipboard) navigator.clipboard.writeText(texto).then(()=>showToast(msg || 'Copiado!'));
    else showToast(texto);
  }

  function copyProductLink(){
    const url = location.href;
    if(navigator.clipboard){
      navigator.clipboard.writeText(url).then(()=>showToast('Link copiado!'));
    } else {
      showToast('Link: ' + url);
    }
  }

  // Desabilita o botão enquanto o servidor responde (evita clique duplo).
  // Se o formulário tem uma caixa de erro (#auth-erro), o erro aparece nela; senão, num aviso.
  async function withButton(form, fn){
    const btn = form.querySelector('button[type="submit"]');
    const label = btn ? btn.textContent : '';
    const caixa = form.querySelector('.jl-auth-erro');
    if(caixa){ caixa.classList.remove('show'); }
    if(btn){ btn.disabled = true; btn.textContent = 'Aguarde...'; }
    try{ await fn(); }
    catch(err){ mostrarErro(form, err.message); }
    finally{ if(btn && btn.isConnected){ btn.disabled = false; btn.textContent = label; } }
  }

  function mostrarErro(form, msg){
    const caixa = form.querySelector('.jl-auth-erro');
    if(caixa){ caixa.textContent = msg; caixa.classList.add('show'); }
    else showToast(msg, 'error');
  }

  // pega o valor de um campo do formulário pelo atributo name=""
  const campo = (form, nome) => form.elements.namedItem(nome).value;

  // checagem antes de ir ao servidor (as mesmas regras são conferidas lá)
  function conferir(form, regras){
    for(const [ok, msg] of regras){ if(!ok){ mostrarErro(form, msg); return false; } }
    return true;
  }
  const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

  function doLogin(event){
    event.preventDefault();
    const form = event.target;
    const email = campo(form,'email').trim();
    if(!conferir(form, [[emailOk(email), 'Informe um e-mail válido.'], [campo(form,'password'), 'Informe sua senha.']])) return;
    withButton(form, async ()=>{
      const r = await Store.api.post('/clientes/login', {email, senha: campo(form,'password')});
      Store.state.setSession(r.cliente, r.token);
      showToast(`Bem-vindo(a), ${r.cliente.nome.split(' ')[0]}!`);
      Store.router.afterLogin();
    });
  }

  function doRegister(event){
    event.preventDefault();
    const form = event.target;
    const nome = campo(form,'name').trim(), email = campo(form,'email').trim(), senha = campo(form,'password');
    if(!conferir(form, [
      [nome.length >= 2, 'Informe seu nome.'],
      [emailOk(email), 'Informe um e-mail válido.'],
      [JL.senha.valida(senha), JL.senha.erro(senha)],
      [senha === campo(form,'password2'), 'As senhas não coincidem.'],
    ])) return;
    withButton(form, async ()=>{
      const r = await Store.api.post('/clientes/registro', {nome, email, senha});
      if (r.requerConfirmacao) {
        JL.conta.abrirCodigo(email,'confirmar',r.message);
        return;
      }
      Store.state.setSession(r.cliente, r.token);
      showToast('Conta criada com sucesso!');
      Store.router.afterLogin();
    });
  }

  function doLogout(){
    Store.state.logout();
    showToast('Você saiu da sua conta.');
    Store.router.navigate('home');
  }

  global.Store = global.Store || {};
  global.Store.actions = {
    showToast, openCart, closeCart, quickAdd, toggleWishlist,
    copyProductLink, copyText, doLogin, doRegister, doLogout, withButton,
  };
})(window);
