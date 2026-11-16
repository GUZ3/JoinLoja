/* ==========================================================================
   MAIN — ponto de entrada da vitrine.
   1) descobre qual loja é (loja.html?loja=<slug>)  2) carrega o catálogo na API
   3) aplica a cor da loja  4) monta o layout e liga o router
   ========================================================================== */
(function(){
  const app = document.getElementById('app');

  // "#00A8E8" -> versão mais escura, para hover (mistura com preto)
  function escurecer(hex, fator = 0.82){
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.round(v * fator).toString(16).padStart(2, '0');
    return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255);
  }
  function aplicarCor(hex){
    if(!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    const root = document.documentElement.style;
    const n = parseInt(hex.slice(1), 16);
    root.setProperty('--primary', hex);
    root.setProperty('--primary-dark', escurecer(hex));
    root.setProperty('--primary-light', `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, .12)`);
  }

  // Favicon da loja (se o lojista enviou um). Sem favicon, fica o padrão da JoinLoja.
  function aplicarFavicon(url){
    if(!url || !/^\/uploads\//.test(url)) return;
    const link = document.getElementById('favicon');
    link.href = url;
    link.removeAttribute('type');
  }

  function lojaNaoEncontrada(msg){
    document.title = 'Loja não encontrada';
    app.innerHTML = `<div class="empty-state" style="padding-top:120px;">
      <i class="fa-solid fa-store-slash"></i>
      <h3>${Store.utils.escapeHtml(msg)}</h3>
      <p>Confira o endereço ou veja as lojas disponíveis na JoinLoja.</p>
      <a class="btn btn-dark" href="/">Voltar ao início</a>
    </div>`;
  }

  function escolherLoja(lojas){
    const esc = Store.utils.escapeHtml;
    document.title = 'Escolha uma loja';
    app.innerHTML = `<div class="static-page" style="max-width:720px;">
      <h1>Escolha uma loja</h1><p class="lead">Estas são as lojas disponíveis:</p>
      <div style="display:grid;gap:12px;">${lojas.map(l=>`
        <a class="checkout-card" style="display:block;margin:0;border-left:6px solid ${esc(l.cor)};" href="loja.html?loja=${encodeURIComponent(l.slug)}">
          <strong style="font-size:16px;">${esc(l.nome)}</strong>
          <div style="font-size:13px;color:var(--text-muted);margin-top:4px;">${esc(l.descricao || l.cidade)}</div>
        </a>`).join('')}</div></div>`;
  }

  async function iniciar(){
    // loja.html?loja=cafe-da-ponte — sem o parâmetro: 1 loja abre direto; várias, o visitante escolhe
    let slug = new URLSearchParams(location.search).get('loja');
    // endereço de loja só tem letras minúsculas, números e hífen; qualquer outra coisa é ignorada
    if(slug && !/^[a-z0-9-]{1,80}$/.test(slug)) slug = null;
    if(!slug){
      let lojas = [];
      try{ lojas = await fetch('/api/lojas').then(r=>r.json()); }catch(e){ /* cai no aviso abaixo */ }
      if(lojas.length === 1) slug = lojas[0].slug;
      else if(lojas.length > 1) return escolherLoja(lojas);
      else return lojaNaoEncontrada('Nenhuma loja cadastrada ainda.');
    }

    Store.state.init(slug);
    Store.api.configure(slug, () => Store.state.getToken());

    try{
      await Store.data.load();
    }catch(err){
      return lojaNaoEncontrada(err.message);
    }

    const loja = Store.data.getStore();
    document.title = loja.nome;
    aplicarCor(loja.cor);
    aplicarFavicon(loja.favicon_url);
    const tema = document.querySelector('meta[name="theme-color"]');
    if(tema && /^#[0-9a-fA-F]{6}$/.test(loja.cor)) tema.content = loja.cor;
    if(loja.descricao){ const d = document.querySelector('meta[name="description"]'); if(d) d.content = loja.descricao; }

    document.getElementById('layout-top').innerHTML =
      Store.layout.renderTopbar() + Store.layout.renderNavbar() + Store.layout.renderMobileDrawer();
    document.getElementById('layout-bottom').innerHTML =
      Store.layout.renderFooter() + Store.layout.renderCartSidebar();

    // Mudou carrinho/favoritos/sessão? Atualiza o cabeçalho e redesenha a página atual (sem rolar pro topo).
    Store.state.onChange(() => {
      document.getElementById('layout-top').innerHTML =
        Store.layout.renderTopbar() + Store.layout.renderNavbar() + Store.layout.renderMobileDrawer();
      Store.layout.updateCartChrome();
      Store.router.render({scroll:false});
    });

    Store.layout.updateCartChrome();
    if(!location.hash || location.hash === '#' || location.hash === '#/') history.replaceState(null, '', '#/home');
    Store.router.render({scroll:true});
  }

  iniciar();
})();
