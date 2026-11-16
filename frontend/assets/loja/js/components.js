/* ==========================================================================
   COMPONENTS — funções de renderização reutilizadas em várias páginas
   ========================================================================== */
(function(global){
  const {formatPrice, escapeHtml} = Store.utils;

  function categoryColor(catSlug){
    const cat = Store.data.getCategoryBySlug(catSlug);
    return cat ? cat.color : 'var(--primary)';
  }

  // Foto do produto se existir, senão o ícone (usado em cards, carrinho e página do produto)
  function productVisual(p){
    if(p.image) return `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="this.outerHTML='<i class=&quot;fa-solid ${escapeHtml(p.icon)}&quot;></i>'">`;
    return `<i class="fa-solid ${escapeHtml(p.icon)}"></i>`;
  }

  function productCard(p){
    const wished = Store.state.isWishlisted(p.id);
    const cat = Store.data.getCategoryBySlug(p.category);
    return `
    <div class="product-card" onclick="Store.router.navigate('produto','${p.id}')">
      <div class="product-img" style="background:${categoryColor(p.category)}">
        ${p.off ? `<span class="badge badge-off product-badge">${p.off}% OFF</span>` : ''}
        <button class="product-wish ${wished?'active':''}" title="Favoritar" onclick="event.stopPropagation();Store.actions.toggleWishlist(${p.id})"><i class="fa-${wished?'solid':'regular'} fa-heart"></i></button>
        ${productVisual(p)}
      </div>
      <div class="product-info">
        <div class="product-cat">${escapeHtml(cat ? cat.name : '')}</div>
        <div class="product-name">${escapeHtml(p.name)}</div>
        <div class="product-models">${p.models.length>1 ? `Disponível em ${p.models.length} opções` : escapeHtml(p.models[0] || '')}</div>
        <div class="product-price-group">
          ${p.old ? `<span class="product-price-old">${formatPrice(p.old)}</span>` : ''}
          <span class="product-price">${p.priceVaries?'A partir de ':''}${formatPrice(p.price)}</span>
        </div>
        <button class="btn-buy" ${p.stock===0?'disabled':''} onclick="event.stopPropagation();Store.actions.quickAdd(${p.id})">
          <i class="fa-solid fa-cart-plus"></i> ${p.stock===0?'Esgotado':p.models.length>1?'Escolher opções':'Comprar'}
        </button>
      </div>
    </div>`;
  }

  function productGrid(products, opts={}){
    if(!products.length) return emptyState(opts.emptyIcon||'fa-box-open', opts.emptyTitle||'Nenhum produto encontrado', opts.emptyText||'Tente ajustar os filtros ou volte para a página inicial.', opts.emptyCta||`<a class="btn btn-dark" href="#/home">Voltar à loja</a>`);
    return `<div class="${opts.big?'products-grid-big':'products-grid'}">${products.map(productCard).join('')}</div>`;
  }

  function breadcrumb(items){
    const parts = items.map((it,i)=>{
      const isLast = i===items.length-1;
      if(isLast) return `<span class="current">${escapeHtml(it.label)}</span>`;
      return `<a href="${it.href}">${escapeHtml(it.label)}</a><i class="fa-solid fa-chevron-right" style="font-size:9px;"></i>`;
    });
    return `<div class="breadcrumb-nav">${parts.join('')}</div>`;
  }

  function emptyState(icon, title, text, ctaHtml=''){
    return `<div class="empty-state">
      <i class="fa-solid ${icon}"></i>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(text)}</p>
      ${ctaHtml}
    </div>`;
  }

  function pagination(current, totalPages, hrefFor){
    if(totalPages<=1) return '';
    let html = `<div class="pagination">`;
    html += `<button class="page-btn" ${current===1?'disabled':''} onclick="location.hash='${hrefFor(current-1)}'"><i class="fa-solid fa-chevron-left"></i></button>`;
    for(let i=1;i<=totalPages;i++){
      html += `<button class="page-btn ${i===current?'active':''}" onclick="location.hash='${hrefFor(i)}'">${i}</button>`;
    }
    html += `<button class="page-btn" ${current===totalPages?'disabled':''} onclick="location.hash='${hrefFor(current+1)}'"><i class="fa-solid fa-chevron-right"></i></button>`;
    html += `</div>`;
    return html;
  }

  global.Store = global.Store || {};
  global.Store.components = {productCard, productGrid, productVisual, breadcrumb, emptyState, pagination, categoryColor};
})(window);
