(function(global){
  const {productGrid, emptyState} = Store.components;
  const {formatPrice, escapeHtml} = Store.utils;

  // ---------------- carrossel de banners (cadastrados em "Minha loja" no painel) ----------------
  const INTERVALO = 5000;
  let atual = 0, timer = null;

  function carrossel(banners){
    if(atual >= banners.length) atual = 0;
    const multi = banners.length > 1;
    return `
    <section class="hero-carousel" id="hero-carousel" aria-roledescription="carrossel" aria-label="Destaques da loja">
      <div class="hc-track" id="hc-track" style="transform:translateX(-${atual*100}%)">
        ${banners.map((b,i)=>{
          const img = `<img src="${escapeHtml(b.image)}" alt="${escapeHtml(b.title || 'Banner ' + (i+1))}" ${i?'loading="lazy"':'fetchpriority="high"'} draggable="false">
            ${b.title ? `<div class="hc-caption"><span>${escapeHtml(b.title)}</span></div>` : ''}`;
          const link = b.link && /^#\//.test(b.link) ? b.link : '';
          return `<div class="hc-slide" role="group" aria-roledescription="slide" aria-label="${i+1} de ${banners.length}" ${i===atual?'':'aria-hidden="true"'}>
            ${link ? `<a href="${escapeHtml(link)}" tabindex="${i===atual?0:-1}">${img}</a>` : img}
          </div>`;
        }).join('')}
      </div>
      ${multi ? `
      <button class="hc-arrow prev" aria-label="Banner anterior" onclick="Store.pages_.home.passo(-1)"><i class="fa-solid fa-chevron-left"></i></button>
      <button class="hc-arrow next" aria-label="Próximo banner" onclick="Store.pages_.home.passo(1)"><i class="fa-solid fa-chevron-right"></i></button>
      <div class="hc-dots">${banners.map((_,i)=>`<button class="hc-dot ${i===atual?'active':''}" aria-label="Ir para o banner ${i+1}" onclick="Store.pages_.home.ir(${i})"></button>`).join('')}</div>` : ''}
    </section>`;
  }

  function ir(i){
    const banners = Store.data.getBanners();
    const track = document.getElementById('hc-track');
    if(!track || !banners.length) return;
    atual = (i + banners.length) % banners.length;
    track.style.transform = `translateX(-${atual*100}%)`;
    Store.utils.qsa('.hc-dot').forEach((d,k)=>d.classList.toggle('active', k===atual));
    Store.utils.qsa('.hc-slide').forEach((s,k)=>{
      if(k===atual) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden','true');
      const a = s.querySelector('a'); if(a) a.tabIndex = k===atual ? 0 : -1;
    });
    reiniciar();
  }
  const passo = (d) => ir(atual + d);

  function reiniciar(){
    clearInterval(timer);
    if(Store.data.getBanners().length < 2) return;
    if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    timer = setInterval(()=>{
      if(!document.getElementById('hc-track')){ clearInterval(timer); return; } // saiu da home
      if(!document.hidden) ir(atual + 1);
    }, INTERVALO);
  }

  // Liga o arrastar com o dedo (celular) e pausa quando o mouse está em cima
  function after(){
    const box = document.getElementById('hero-carousel');
    if(!box) return;
    reiniciar();
    box.addEventListener('mouseenter', ()=>clearInterval(timer));
    box.addEventListener('mouseleave', reiniciar);
    let x0 = null;
    box.addEventListener('touchstart', (e)=>{ x0 = e.touches[0].clientX; clearInterval(timer); }, {passive:true});
    box.addEventListener('touchend', (e)=>{
      if(x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if(Math.abs(dx) > 40) passo(dx < 0 ? 1 : -1); else reiniciar();
    });
  }

  // Sem banners cadastrados: mostra o banner com o nome da loja (como antes)
  function heroPadrao(store){
    const destaque = Store.data.getProducts().find(p => p.image);
    return `
    <div class="hero-banner">
      <div class="hero-text">
        <span class="hero-kicker"><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ${escapeHtml(store.cidade || 'Nossa loja')} · UMA VITRINE PARA VOCÊ</span>
        <h1>${escapeHtml(store.nome)}</h1>
        <p>${escapeHtml(store.descricao || 'Confira nossos produtos e aproveite as ofertas!')}</p>
        ${store.frete_gratis_acima > 0 ? `<p style="font-size:13px;margin-top:6px;"><i class="fa-solid fa-truck-fast"></i> Frete grátis em compras acima de ${formatPrice(store.frete_gratis_acima)}</p>` : ''}
        <button class="hero-badge" onclick="Store.router.navigate('categoria')"><i class="fa-solid fa-bag-shopping"></i> VER PRODUTOS</button>
      </div>
      ${destaque ? `<img class="hero-product-photo" src="${escapeHtml(destaque.image)}" alt="${escapeHtml(destaque.name)}" onerror="this.style.display='none'">` : '<i class="fa-solid fa-store hero-img" aria-hidden="true"></i>'}
    </div>`;
  }

  function render(){
    const store = Store.data.getStore();
    const cats = Store.data.getCategories();
    const products = Store.data.getProducts();
    const banners = Store.data.getBanners();

    const best = Store.data.getBestSellers(4);
    const temVendas = best.length && best[0].sold > 0;
    const promos = Store.data.getPromotions(4);

    return `
    ${banners.length ? carrossel(banners) : heroPadrao(store)}
    ${banners.length && store.frete_gratis_acima > 0 ? `<div class="frete-faixa"><i class="fa-solid fa-truck-fast"></i> Frete grátis em compras acima de ${formatPrice(store.frete_gratis_acima)}</div>` : ''}

    ${!products.length ? `<div class="section">${emptyState('fa-box-open','Esta loja ainda não tem produtos','Volte em breve — novidades a caminho!')}</div>` : `

    ${cats.length ? `
    <div class="section" style="padding-bottom:8px;"><div class="section-title">Navegue por categoria</div></div>
    <div class="cat-quicklinks">
      ${cats.map(c=>`
        <a class="cat-quick" href="#/categoria/${escapeHtml(c.slug)}">
          ${c.image
            ? `<span class="cat-quick-img"><img src="${escapeHtml(c.image)}" alt="" loading="lazy"></span>`
            : `<i class="fa-solid ${escapeHtml(c.icon)}" style="color:${escapeHtml(c.color)}"></i>`}
          <span>${escapeHtml(c.name)}</span>
        </a>`).join('')}
    </div>` : ''}

    <div class="section">
      <div class="section-title">${temVendas ? 'Mais vendidos' : 'Novidades'} <a class="see-all" href="#/categoria">ver tudo <i class="fa-solid fa-arrow-right"></i></a></div>
      ${productGrid(temVendas ? best : products.slice(0,4))}
    </div>

    ${promos.length ? `
    <div class="section" style="padding-top:0;">
      <div class="section-title">Promoções <a class="see-all" href="#/categoria?sort=off">ver tudo <i class="fa-solid fa-arrow-right"></i></a></div>
      ${productGrid(promos)}
    </div>` : ''}
    `}`;
  }

  Store.router.register('home', {render, after});
  global.Store.pages_ = global.Store.pages_ || {};
  global.Store.pages_.home = {ir, passo};
})(window);
