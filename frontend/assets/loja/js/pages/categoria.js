(function(global){
  const {productGrid, breadcrumb, pagination} = Store.components;
  const PAGE_SIZE = 8;

  // Categoria que não existe no endereço → todos os produtos. Se for o endereço de uma SUBcategoria,
  // leva para a categoria certa com o filtro aplicado.
  function guard(params, query){
    if(!params.slug) return null;
    const achou = Store.data.findCategory(params.slug);
    if(!achou) return {to:'#/categoria', msg:'Categoria não encontrada. Mostrando todos os produtos.'};
    if(achou.sub) return {to:`#/categoria/${achou.cat.slug}?sub=${achou.sub.slug}`};
    if(query.sub && !achou.cat.subcategories.some(s=>s.slug===query.sub)) return {to:`#/categoria/${achou.cat.slug}`};
    return null;
  }

  function render(params, query){
    const slug = params.slug;
    const cat = slug ? Store.data.getCategoryBySlug(slug) : null;
    const paginaSolicitada = Number.parseInt(query.page || '1', 10);
    const sort = query.sort || '';
    const sub = query.sub || '';
    const q = query.q || '';

    let all = Store.data.queryProducts({category: cat ? cat.slug : null, subcategory: sub || null, q, sort});
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(totalPages, Number.isFinite(paginaSolicitada) ? Math.max(1, paginaSolicitada) : 1);
    const pageItems = all.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE);

    const crumbs = [{label:'Início', href:'#/home'}];
    if(cat) crumbs.push({label:cat.name, href:`#/categoria/${cat.slug}`});
    if(sub){
      const scObj = cat && cat.subcategories.find(s=>s.slug===sub);
      crumbs.push({label: scObj ? scObj.name : sub, href:'#'});
    }
    if(!cat && !sub) crumbs.push({label: q ? `Busca por "${q}"` : 'Todos os produtos', href:'#'});

    const title = q ? `Resultados para "${q}"` : (cat ? cat.name : 'Todos os produtos'); // escapado ao desenhar

    const hrefFor = (p) => {
      const params2 = new URLSearchParams({...(sub?{sub}:{}) , ...(sort?{sort}:{}), ...(q?{q}:{}), page:p});
      return `/categoria${cat?'/'+cat.slug:''}?${params2.toString()}`;
    };

    return `
    ${breadcrumb(crumbs)}
    <div class="listing-layout">
      <aside class="filters-card" id="filters-card">
        <h4>Categorias</h4>
        <a class="filter-link ${!cat?'active':''}" href="#/categoria">Todos os produtos</a>
        ${Store.data.getCategories().map(c=>`<a class="filter-link ${cat&&cat.slug===c.slug&&!sub?'active':''}" href="#/categoria/${c.slug}">${Store.utils.escapeHtml(c.name)}</a>`).join('')}
        ${cat ? `
          <h4>${Store.utils.escapeHtml(cat.name)}</h4>
          <a class="filter-link ${!sub?'active':''}" href="#/categoria/${cat.slug}">Todos</a>
          ${cat.subcategories.map(sc=>`<a class="filter-link ${sub===sc.slug?'active':''}" href="#/categoria/${cat.slug}?sub=${sc.slug}">${Store.utils.escapeHtml(sc.name)}</a>`).join('')}
        ` : ''}
      </aside>
      <div>
        <div class="listing-head">
          <div>
            <div class="section-title" style="margin-bottom:4px;">${Store.utils.escapeHtml(title)}</div>
            <div class="listing-count">${total} produto${total===1?'':'s'} encontrado${total===1?'':'s'}</div>
          </div>
          <div style="display:flex;gap:10px;align-items:center;">
            <button class="icon-btn" style="display:none" id="mobile-filter-toggle" aria-label="Mostrar filtros" onclick="Store.pages_.categoria.toggleFilters()"><i class="fa-solid fa-sliders"></i></button>
            <div class="listing-sort">
              <select onchange="Store.pages_.categoria.changeSort(this.value)">
                <option value="" ${!sort?'selected':''}>Relevância</option>
                <option value="price-asc" ${sort==='price-asc'?'selected':''}>Menor preço</option>
                <option value="price-desc" ${sort==='price-desc'?'selected':''}>Maior preço</option>
                <option value="off" ${sort==='off'?'selected':''}>Maior desconto</option>
              </select>
            </div>
          </div>
        </div>
        ${productGrid(pageItems, {big:true, emptyText:'Tente outra categoria, termo de busca ou remova os filtros.'})}
        ${pagination(page, totalPages, hrefFor)}
      </div>
    </div>`;
  }

  function changeSort(sort){
    const {path, query} = Store.utils.parseHash(location.hash);
    const slug = path[1];
    Store.router.navigate('categoria', slug, {...query, sort, page:1});
  }
  function toggleFilters(){
    document.getElementById('filters-card').classList.toggle('open');
  }

  Store.router.register('categoria', {render, guard});
  global.Store.pages_ = global.Store.pages_ || {};
  global.Store.pages_.categoria = {changeSort, toggleFilters};
})(window);
