/* ==========================================================================
   LAYOUT — topbar, navbar (dropdowns corrigidos p/ clique + mobile),
   menu lateral mobile, carrinho lateral e rodapé. Renderizado uma única
   vez pelo main.js; o router só troca o conteúdo de #app.
   ========================================================================== */
(function(global){
  const {formatPrice} = Store.utils;
  
  // ---------------- TOPBAR ----------------
  function renderTopbar(){
    const session = Store.state.getSession();
    const store = Store.data.getStore();
    const escuro = document.body.classList.contains('dark');
    return `
    <header class="topbar">
      <button class="hamburger" aria-label="Abrir menu" onclick="Store.layout.openDrawer()"><i class="fa-solid fa-bars"></i></button>
      <div class="topbar-logo" role="link" tabindex="0" onclick="Store.router.navigate('home')" onkeydown="if(event.key==='Enter')Store.router.navigate('home')">
        ${store.logo_url
          ? `<img src="${Store.utils.escapeHtml(store.logo_url)}" alt="${Store.utils.escapeHtml(store.nome)}" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'"><span class="topbar-logo-fallback" style="display:none;">${Store.utils.escapeHtml(store.nome)}</span>`
          : `<span class="topbar-logo-fallback">${Store.utils.escapeHtml(store.nome)}</span>`}
      </div>
      <div class="topbar-search">
        <i class="fa-solid fa-search"></i>
        <input type="search" id="global-search" placeholder="Buscar produtos, categorias..." aria-label="Buscar produtos" onkeydown="if(event.key==='Enter')Store.layout.doSearch(this.value)">
      </div>
      <div class="topbar-actions">
        <button class="jl-theme-button" type="button" data-jl-tema aria-label="${escuro ? 'Ativar tema claro' : 'Ativar tema escuro'}" aria-pressed="${escuro}"><i class="fa-solid ${escuro ? 'fa-sun' : 'fa-moon'}" aria-hidden="true"></i></button>
        <button class="topbar-btn" aria-label="Favoritos" onclick="Store.router.navigate('favoritos')">
          <i class="fa-regular fa-heart"></i><span>Favoritos</span>
        </button>
        <button class="topbar-btn" aria-label="Carrinho" onclick="Store.actions.openCart()">
          <i class="fa-solid fa-cart-shopping"></i><span>Carrinho</span>
          <span class="cart-badge" id="cart-badge">0</span>
        </button>
        <button class="topbar-btn" aria-label="${session ? 'Minha conta' : 'Entrar na conta'}" onclick="${session ? "Store.router.navigate('conta')" : 'Store.router.goLogin()'}">
          <i class="fa-solid fa-user-circle" style="font-size:20px;"></i>
          <span class="${session?'user-greeting':''}">${session ? Store.utils.escapeHtml(session.nome) : 'Entrar'}</span>
        </button>
      </div>
    </header>`;
  }

  // ---------------- NAVBAR ----------------
  // Clicar no NOME da categoria abre a página dela (com os produtos). A setinha ao lado abre o menu
  // das subcategorias; no computador ele também abre ao passar o mouse.
  // (Antes o menu abria escondido atrás da barra, que cortava tudo o que passava da altura dela.)
  function renderNavbar(){
    const esc = Store.utils.escapeHtml;
    const cats = Store.data.getCategories();
    const {path} = Store.utils.parseHash(location.hash);
    const atual = path[0]==='categoria' ? (path[1] || '*') : '';
    const items = cats.map(cat => {
      const temSubs = cat.subcategories.length > 0;
      return `
      <div class="nav-item ${temSubs?'nav-dropdown':''} ${atual===cat.slug?'current':''}" data-cat="${esc(cat.slug)}">
        <a class="nav-link" href="#/categoria/${esc(cat.slug)}">${esc(cat.name)}</a>
        ${temSubs ? `<button type="button" class="nav-caret" aria-label="Subcategorias de ${esc(cat.name)}" aria-expanded="false" onclick="Store.layout.toggleDropdown(event,${Store.utils.jsArg(cat.slug)})"><i class="fa-solid fa-chevron-down"></i></button>
        <div class="nav-dropdown-menu" id="dd-${esc(cat.slug)}">
          <a class="dd-all" href="#/categoria/${esc(cat.slug)}">Ver tudo em ${esc(cat.name)}</a>
          ${cat.subcategories.map(sc=>`<a href="#/categoria/${esc(cat.slug)}?sub=${esc(sc.slug)}">${esc(sc.name)}</a>`).join('')}
        </div>` : ''}
      </div>`;
    }).join('');
    return `<nav class="navbar" id="main-navbar" aria-label="Categorias">
      <div class="nav-item ${atual==='*'?'current':''}"><a class="nav-link" href="#/categoria"><i class="fa-solid fa-grip"></i> Todos os produtos</a></div>
      ${items}
    </nav>`;
  }

  // Destaca na barra a categoria que está aberta (chamado a cada troca de página)
  function syncNav(){
    const {path} = Store.utils.parseHash(location.hash);
    const atual = path[0]==='categoria' ? (path[1] || '*') : '';
    Store.utils.qsa('#main-navbar .nav-item').forEach(el=>{
      const slug = el.dataset.cat || '*';
      el.classList.toggle('current', slug===atual);
    });
  }

  function closeMenus(){
    Store.utils.qsa('.nav-dropdown-menu.open').forEach(m=>m.classList.remove('open'));
    Store.utils.qsa('.nav-item.open').forEach(m=>{ m.classList.remove('open'); const b=m.querySelector('.nav-caret'); if(b) b.setAttribute('aria-expanded','false'); });
  }

  function toggleDropdown(evt, slug){
    evt.stopPropagation();
    evt.preventDefault();
    const menu = document.getElementById('dd-'+slug);
    if(!menu) return;
    const wasOpen = menu.classList.contains('open');
    closeMenus();
    if(!wasOpen){
      const item = menu.closest('.nav-item');
      menu.classList.add('open');
      item.classList.add('open');
      item.querySelector('.nav-caret').setAttribute('aria-expanded','true');
      // perto da borda direita da tela: abre o menu para a esquerda
      menu.classList.toggle('to-left', item.getBoundingClientRect().left + 220 > window.innerWidth);
    }
  }
  document.addEventListener('click', (e)=>{ if(!e.target.closest('.nav-dropdown-menu')) closeMenus(); });
  document.addEventListener('keydown', (e)=>{ if(e.key==='Escape'){ closeMenus(); closeDrawer(); } });

  // ---------------- MOBILE DRAWER ----------------
  function renderMobileDrawer(){
    const esc = Store.utils.escapeHtml;
    const cats = Store.data.getCategories();
    return `
    <div class="mobile-drawer-overlay" id="drawer-overlay" onclick="Store.layout.closeDrawer()"></div>
    <div class="mobile-drawer" id="mobile-drawer" aria-label="Menu">
      <div class="mobile-drawer-head"><strong>Categorias</strong><button onclick="Store.layout.closeDrawer()" aria-label="Fechar menu"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="mobile-search">
        <i class="fa-solid fa-search"></i>
        <input type="search" placeholder="Buscar produtos..." onkeydown="if(event.key==='Enter'){Store.layout.closeDrawer();Store.layout.doSearch(this.value);}">
      </div>
      <a class="mobile-all" href="#/categoria" onclick="Store.layout.closeDrawer()"><i class="fa-solid fa-grip"></i> Todos os produtos</a>
      ${cats.map(cat=> cat.subcategories.length ? `
        <details class="mobile-cat">
          <summary>${esc(cat.name)} <i class="fa-solid fa-chevron-down" style="font-size:11px;"></i></summary>
          <a href="#/categoria/${esc(cat.slug)}" onclick="Store.layout.closeDrawer()">Ver tudo em ${esc(cat.name)}</a>
          ${cat.subcategories.map(sc=>`<a href="#/categoria/${esc(cat.slug)}?sub=${esc(sc.slug)}" onclick="Store.layout.closeDrawer()">${esc(sc.name)}</a>`).join('')}
        </details>` : `<a class="mobile-all" href="#/categoria/${esc(cat.slug)}" onclick="Store.layout.closeDrawer()">${esc(cat.name)}</a>`).join('')}
      <div class="mobile-drawer-foot">
        <a href="#/sobre" onclick="Store.layout.closeDrawer()">Sobre nós</a>
        <a href="#/politicas" onclick="Store.layout.closeDrawer()">Entrega e trocas</a>
      </div>
    </div>`;
  }
  function openDrawer(){ document.getElementById('mobile-drawer').classList.add('open'); document.getElementById('drawer-overlay').classList.add('open'); document.body.style.overflow='hidden'; }
  function closeDrawer(){
    const d = document.getElementById('mobile-drawer');
    if(!d) return;
    d.classList.remove('open'); document.getElementById('drawer-overlay').classList.remove('open'); document.body.style.overflow='';
  }

  // ---------------- FOOTER ----------------
  // Links da coluna "Minha conta" — mudam conforme o cliente está logado ou não
  function footerConta(){
    if(Store.state.isLoggedIn()){
      return `<a href="#/conta">Meus pedidos</a><a href="#/favoritos">Meus favoritos</a><a href="#/carrinho">Meu carrinho</a><a onclick="Store.actions.doLogout()">Sair</a>`;
    }
    return `<a onclick="Store.router.goLogin()">Entrar</a><a href="#/registro">Criar conta</a><a href="#/carrinho">Meu carrinho</a>`;
  }

  function renderFooter(){
    const store = Store.data.getStore();
    const esc = Store.utils.escapeHtml;
    const zap = store.whatsapp ? 'https://wa.me/55' + store.whatsapp.replace(/\D/g,'') : null;
    return `
    <footer class="footer">
      <div class="footer-grid">
        <div>
          <div class="footer-title">${esc(store.nome)}</div>
          <p class="footer-text">${esc(store.descricao || 'Bem-vindo à nossa loja!')}</p>
          <p class="footer-text"><i class="fa-solid fa-location-dot"></i> ${esc(store.cidade)}</p>
          ${zap ? `<a class="footer-btn" style="display:inline-block;" href="${zap}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Falar no WhatsApp</a>` : ''}
        </div>
        <div>
          <div class="footer-title">Loja</div>
          <div class="footer-links">
            <a href="#/sobre">Sobre nós</a>
            <a href="#/politicas">Entrega e trocas</a>
            <a href="privacidade.html?loja=${encodeURIComponent(store.slug)}">Privacidade e direitos</a>
            <a href="#/categoria">Todos os produtos</a>
          </div>
        </div>
        <div>
          <div class="footer-title">Minha conta</div>
          <div class="footer-links" id="footer-conta">${footerConta()}</div>
        </div>
        <div>
          <div class="footer-title">Formas de pagamento</div>
          <div class="payment-icons">
            <span class="pay-icon">PIX</span><span class="pay-icon">CARTÃO</span><span class="pay-icon">BOLETO</span>
          </div>
          <p class="footer-text" style="margin-top:12px;">${store.pagamento_online ? 'Pagamentos online processados pelo Mercado Pago.' : 'O pagamento é combinado com a loja após o pedido.'}</p>
        </div>
      </div>
      <div class="footer-bottom">© ${new Date().getFullYear()} ${esc(store.nome)} · <span class="footer-jl">Loja criada com <a href="index.html"><b>Join</b>Loja</a> · Feito em Joinville</span></div>
    </footer>`;
  }

  // ---------------- CART SIDEBAR ----------------
  function renderCartSidebar(){
    return `
    <div class="cart-overlay" id="cart-overlay" onclick="Store.actions.closeCart()"></div>
    <div class="cart-sidebar" id="cart-sidebar">
      <div class="cart-head">
        <h3>Carrinho <span style="font-size:12px;color:var(--text-muted);" id="cart-count">0 itens</span></h3>
        <button onclick="Store.actions.closeCart()"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="cart-body" id="cart-body"></div>
      <div class="cart-foot">
        <div class="cart-total"><span>Subtotal</span><span id="cart-total">${formatPrice(0)}</span></div>
        <div class="cart-foot-actions">
          <button class="btn btn-outline btn-block" onclick="Store.actions.closeCart();Store.router.navigate('carrinho')">Ver carrinho</button>
          <button class="btn btn-dark btn-block" id="cart-checkout-btn" onclick="Store.actions.closeCart();Store.router.navigate('checkout')">Finalizar compra</button>
        </div>
      </div>
    </div>`;
  }

  function renderCartBody(){
    const items = Store.state.getCartItems();
    const body = document.getElementById('cart-body');
    if(!body) return;
    if(!items.length){
      body.innerHTML = Store.components.emptyState('fa-cart-shopping','Seu carrinho está vazio','Adicione produtos para vê-los aqui.');
      return;
    }
    body.innerHTML = items.map(item => `
      <div class="cart-item">
        <div class="cart-item-img" style="background:${Store.components.categoryColor(item.product.category)}">${Store.components.productVisual(item.product)}</div>
        <div class="cart-item-info">
          <div class="cart-item-name">${Store.utils.escapeHtml(item.product.name)}</div>
          <div class="cart-item-variant">${Store.utils.escapeHtml(item.variant)}</div>
          <div class="cart-item-price">${formatPrice(item.product.price*item.qty)}</div>
          ${item.product.unavailable||item.qty>item.product.stock?'<p role="alert">Confira a opção e o estoque no carrinho.</p>':''}
          <div class="cart-item-controls">
            <div class="qty-stepper">
              <button class="cart-qty-btn" onclick="Store.state.updateCartQty(${item.productId},${Store.utils.jsArg(item.variant)},-1)">−</button>
              <span class="cart-qty">${item.qty}</span>
              <button class="cart-qty-btn" onclick="Store.state.updateCartQty(${item.productId},${Store.utils.jsArg(item.variant)},1)">+</button>
            </div>
            <button class="cart-remove" onclick="Store.state.removeFromCart(${item.productId},${Store.utils.jsArg(item.variant)})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
      </div>`).join('');
  }

  function updateCartChrome(){
    const links = document.getElementById('footer-conta');
    if(links) links.innerHTML = footerConta();
    const count = Store.state.getCartCount();
    const badge = document.getElementById('cart-badge');
    if(badge){ badge.textContent = count; badge.classList.toggle('hidden', count===0); }
    const cartCountLabel = document.getElementById('cart-count');
    if(cartCountLabel) cartCountLabel.textContent = `${count} ite${count===1?'m':'ns'}`;
    const total = document.getElementById('cart-total');
    if(total) total.textContent = formatPrice(Store.state.getCartSubtotal());
    renderCartBody();
  }

  function doSearch(term){
    term = (term||'').trim();
    if(!term) return;
    Store.router.navigate('categoria', null, {q: term});
  }

  global.Store = global.Store || {};
  global.Store.layout = {
    renderTopbar, renderNavbar, renderMobileDrawer, renderFooter, renderCartSidebar,
    toggleDropdown, closeMenus, syncNav, openDrawer, closeDrawer, updateCartChrome, doSearch,
  };

})(window);
