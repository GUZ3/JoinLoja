(function(global){
  const {formatPrice, installment, escapeHtml} = Store.utils;
  const {breadcrumb, productGrid, categoryColor, productVisual} = Store.components;

  // estado local da página (zera a cada produto novo)
  let pageState = {productId:null, variantIndex:0, selectedOptions:[], qty:1, activeThumb:0, tab:'descricao'};
  const grupos = product => Array.isArray(product.optionGroups) ? product.optionGroups : [];
  const selecionado = product => Store.utils.variantProduct(product,product.models[pageState.variantIndex]);
  function fotoDaVariante(product) {
    const v=(product.variants||[]).find(v=>v.model===product.models[pageState.variantIndex]);
    const imagem=selecionado(product).image;
    const i=(product.images||[]).indexOf(imagem);
    if (!product.hasVariants && !grupos(product).some(g=>g.imagens) && !v?.image) return;
    if (i>=0) pageState.activeThumb=i;
  }
  function fotoDaOpcao(product, grupo, indice) {
    const valor = grupo.valores[indice];
    const url = grupo.imagens && Object.hasOwn(grupo.imagens, valor) ? grupo.imagens[valor] : null;
    const foto = (product.images || []).indexOf(url);
    if (foto >= 0) pageState.activeThumb = foto;
  }
  const CORES = {preto:'#222222',branco:'#ffffff',azul:'#2575bd',vermelho:'#cf4141',verde:'#27825a',amarelo:'#edc344',rosa:'#dc89ac',cinza:'#8b9296',marrom:'#845d43',bege:'#d5c3a5',laranja:'#dc8436'};
  function opcaoDisponivel(product,g,i) {
    if (!product.hasVariants) return true;
    const modelo=grupos(product).map((grupo,k)=>`${grupo.nome}: ${grupo.valores[k===g?i:pageState.selectedOptions[k]]}`).join(' | ');
    return (product.variants||[]).some(v=>v.model===modelo && v.stock>0);
  }
  function opcoesHTML(product) {
    if (grupos(product).length) return `<div class="detail-models detail-options">${grupos(product).map((grupo, g) => `<fieldset class="detail-option-group"><legend>${escapeHtml(grupo.nome)}: <strong id="opcao-selecionada-${g}">${escapeHtml(grupo.valores[pageState.selectedOptions[g]])}</strong></legend><div class="model-swatches">${grupo.valores.map((v, i) => {
      const chaveCor = v.toLocaleLowerCase('pt-BR');
      const cor = grupo.nome.toLocaleLowerCase('pt-BR') === 'cor' && Object.hasOwn(CORES, chaveCor) ? CORES[chaveCor] : null;
      return `<button type="button" class="swatch ${i === pageState.selectedOptions[g] ? 'active' : ''} ${opcaoDisponivel(product,g,i)?'':'opcao-sem-estoque'}" title="${opcaoDisponivel(product,g,i)?'Selecionar opção':'Indisponível com as outras opções selecionadas'}" data-group="${g}" data-option="${i}" aria-pressed="${i === pageState.selectedOptions[g]}" onclick="Store.pages_.produto.selectOption(${g},${i})">${cor ? `<span class="option-color" style="background:${cor}" aria-hidden="true"></span>` : ''}${escapeHtml(v)}</button>`;
    }).join('')}</div></fieldset>`).join('')}<p class="selected-combination" id="combinacao-selecionada">Selecionado: ${escapeHtml(product.models[pageState.variantIndex])}</p></div>`;
    if (product.models.length <= 1) return '';
    return `<fieldset class="detail-models detail-option-group"><legend>Opção</legend><div class="model-swatches">${product.models.map((m, i) => `<button type="button" class="swatch ${i === pageState.variantIndex ? 'active' : ''}" data-modelo-index="${i}" aria-pressed="${i === pageState.variantIndex}" onclick="Store.pages_.produto.selectVariant(${i})">${escapeHtml(m)}</button>`).join('')}</div></fieldset>`;
  }

  // Link com produto que não existe (ou id inventado na barra de endereço) → lista de produtos
  function guard(params){
    if(!/^\d{1,10}$/.test(params.id || '') || !Store.data.getProductById(params.id)){
      return {to:'#/categoria', msg:'Produto não encontrado. Veja os produtos disponíveis.'};
    }
    return null;
  }

  // Galeria: fotos do produto (várias), ou o ícone quando não há foto
  function galeria(product, color){
    const fotos = product.images || [];
    if(!fotos.length){
      return `<div class="detail-gallery single"><div class="main-img" id="main-img" style="background:${color}">${productVisual(product)}</div></div>`;
    }
    const i = Math.min(pageState.activeThumb, fotos.length-1);
    const multi = fotos.length > 1;
    return `
    <div class="detail-gallery ${multi?'':'single'}">
      ${multi ? `<div class="thumb-list">
        ${fotos.map((url,k)=>`<button type="button" class="thumb ${k===i?'active':''}" aria-label="Foto ${k+1}" onclick="Store.pages_.produto.selectThumb(${k})"><img src="${escapeHtml(url)}" alt="" loading="lazy"></button>`).join('')}
      </div>` : ''}
      <div class="main-img" id="main-img" style="background:#fff">
        <img id="main-img-foto" src="${escapeHtml(fotos[i])}" alt="${escapeHtml(product.name)}">
        ${multi ? `
          <button type="button" class="gal-arrow prev" aria-label="Foto anterior" onclick="Store.pages_.produto.selectThumb(-1, true)"><i class="fa-solid fa-chevron-left"></i></button>
          <button type="button" class="gal-arrow next" aria-label="Próxima foto" onclick="Store.pages_.produto.selectThumb(1, true)"><i class="fa-solid fa-chevron-right"></i></button>
          <span class="gal-count" id="gal-count">${i+1}/${fotos.length}</span>` : ''}
      </div>
    </div>`;
  }

  function render(params){
    let product = Store.data.getProductById(params.id);
    if(pageState.productId !== product.id){
      pageState = {productId:product.id, variantIndex:0, selectedOptions:grupos(product).map(() => 0), qty:1, activeThumb:0, tab:'descricao'};
      if (product.hasVariants) {
        const primeira=(product.variants||[]).find(v=>v.stock>0)||(product.variants||[])[0];
        const indice=primeira?product.models.indexOf(primeira.model):-1;
        if (indice>=0) {
          pageState.variantIndex=indice;let n=indice;
          for (let g=grupos(product).length-1;g>=0;g--) {pageState.selectedOptions[g]=n%grupos(product)[g].valores.length;n=Math.floor(n/grupos(product)[g].valores.length);}
        }
      }
      grupos(product).forEach((grupo,g) => fotoDaOpcao(product, grupo, pageState.selectedOptions[g]));
      fotoDaVariante(product);
    }
    product=selecionado(product);
    const cat = Store.data.getCategoryBySlug(product.category);
    const sub = cat && cat.subcategories.find(s=>s.slug===product.subcategory);
    const wished = Store.state.isWishlisted(product.id);
    const color = categoryColor(product.category);
    const store = Store.data.getStore();

    const crumbs = [{label:'Início', href:'#/home'}];
    if(cat) crumbs.push({label:cat.name, href:`#/categoria/${cat.slug}`});
    if(sub) crumbs.push({label:sub.name, href:`#/categoria/${cat.slug}?sub=${sub.slug}`});
    crumbs.push({label:product.name, href:'#'});

    const stockClass = product.stock===0 ? '' : (product.stock<=5 ? 'low' : 'in');

    return `
    ${breadcrumb(crumbs)}

    <div class="product-detail">
      ${galeria(product, color)}

      <div class="detail-info">
        <div class="detail-sub">${cat ? escapeHtml(cat.name) : 'Produto'}${sub ? ' / ' + escapeHtml(sub.name) : ''}</div>
        <div class="detail-name" id="detail-name">${escapeHtml(product.name)}</div>

        <div style="display:flex;flex-direction:column;margin-top:10px;">
          <span class="detail-price-old" id="detail-old" ${product.old?'':'hidden'}>${product.old?formatPrice(product.old):''}</span>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="detail-price-new" id="detail-price" aria-live="polite">${formatPrice(product.price)}</span>
            <span class="detail-off" id="detail-off" ${product.off?'':'hidden'}>${product.off?product.off+'% OFF':''}</span>
          </div>
        </div>
        <div class="detail-installment" id="detail-installment">${installment(product.price)}</div>
        <div class="detail-sub" id="detail-sku" ${product.sku?'':'hidden'}>${product.sku?'Código: '+escapeHtml(product.sku):''}</div>

        <div class="detail-stock ${stockClass}" id="detail-stock" aria-live="polite">
          <i class="fa-solid ${product.stock===0?'fa-circle-xmark':'fa-circle-check'}"></i>
          ${product.unavailable?'Combinação indisponível':product.stock===0?'Fora de estoque':(product.stock<=5?`Últimas ${product.stock} unidades`:'Em estoque')}
        </div>

        ${opcoesHTML(product)}

        <div class="detail-actions">
          <div class="qty-stepper" style="height:48px;">
            <button class="cart-qty-btn" style="width:36px;height:46px;font-size:16px;" onclick="Store.pages_.produto.changeQty(-1)">−</button>
            <span class="cart-qty" id="qty-val" style="width:40px;font-size:14px;">${pageState.qty}</span>
            <button class="cart-qty-btn" style="width:36px;height:46px;font-size:16px;" onclick="Store.pages_.produto.changeQty(1)">+</button>
          </div>
          <button class="btn-cart" id="detail-buy" ${product.stock===0?'disabled':''} onclick="Store.pages_.produto.addToCart()"><i class="fa-solid fa-cart-shopping"></i> Adicionar ao carrinho</button>
          <button class="icon-btn ${wished?'active':''}" title="Favoritar" onclick="Store.pages_.produto.toggleWish()"><i class="fa-${wished?'solid':'regular'} fa-heart"></i></button>
        </div>

        <div class="detail-perks">
          ${store.frete_gratis_acima>0 ? `<div class="detail-perk"><i class="fa-solid fa-truck"></i> Frete grátis acima de ${formatPrice(store.frete_gratis_acima)}</div>` : ''}
          <div class="detail-perk"><i class="fa-solid fa-location-dot"></i> Loja de ${escapeHtml(store.cidade)}</div>
        </div>

        <div class="detail-share">
          Compartilhar:
          <button onclick="Store.actions.copyProductLink()" title="Copiar link"><i class="fa-solid fa-link"></i></button>
        </div>
      </div>
    </div>

    <div class="detail-description">
      <div class="tabs">
        <button class="tab-btn ${pageState.tab==='descricao'?'active':''}" data-tab="descricao" onclick="Store.pages_.produto.setTab('descricao')">Descrição</button>
        <button class="tab-btn ${pageState.tab==='specs'?'active':''}" data-tab="specs" onclick="Store.pages_.produto.setTab('specs')">Detalhes</button>
      </div>
      <div class="tab-panel ${pageState.tab==='descricao'?'active':''}" id="tab-descricao">
        <div class="detail-description-box">${escapeHtml(product.description || 'Este produto ainda não tem descrição.')}</div>
      </div>
      <div class="tab-panel ${pageState.tab==='specs'?'active':''}" id="tab-specs">
        <table class="specs-table">
          ${cat ? `<tr><td>Categoria</td><td>${escapeHtml(cat.name)}</td></tr>` : ''}
          ${sub ? `<tr><td>Subcategoria</td><td>${escapeHtml(sub.name)}</td></tr>` : ''}
          ${grupos(product).length ? grupos(product).map(g => `<tr><td>${escapeHtml(g.nome)}</td><td>${escapeHtml(g.valores.join(', '))}</td></tr>`).join('') : `<tr><td>Opções disponíveis</td><td>${escapeHtml(product.models.join(', '))}</td></tr>`}
          <tr><td>Estoque da opção selecionada</td><td id="detail-stock-spec">${product.stock} unidade${product.stock===1?'':'s'}</td></tr>
        </table>
      </div>
    </div>

    ${Store.data.getRelated(product).length ? `
    <div class="you-like">
      <h2>Você também pode gostar</h2>
      ${productGrid(Store.data.getRelated(product))}
    </div>` : ''}`;
  }

  // Atualiza só os pedaços que mudaram (sem redesenhar a página inteira)
  function refresh(){
    const product = Store.data.getProductById(pageState.productId);
    const v=selecionado(product);
    pageState.qty=Math.min(pageState.qty,Math.max(1,Math.min(99,v.stock)));
    const texto=(id,valor)=>{const el=document.getElementById(id);if(el)el.textContent=valor;};
    texto('detail-price',formatPrice(v.price));texto('detail-old',v.old?formatPrice(v.old):'');texto('detail-off',v.off?v.off+'% OFF':'');texto('detail-installment',installment(v.price));
    texto('detail-sku',v.sku?'Código: '+v.sku:'');
    for (const [id,mostrar] of [['detail-old',v.old],['detail-off',v.off],['detail-sku',v.sku]]) {const el=document.getElementById(id);if(el)el.hidden=!mostrar;}
    const estoque=document.getElementById('detail-stock');
    if (estoque) {estoque.className='detail-stock '+(v.stock>0?(v.stock<=5?'low':'in'):'');estoque.textContent=v.unavailable?'Combinação indisponível':v.stock===0?'Fora de estoque':v.stock<=5?`Últimas ${v.stock} unidades`:'Em estoque';}
    texto('detail-stock-spec',v.stock+' unidade'+(v.stock===1?'':'s'));
    const comprar=document.getElementById('detail-buy');if(comprar)comprar.disabled=v.unavailable||v.stock===0;
    document.getElementById('qty-val').textContent = pageState.qty;
    Store.utils.qsa('[data-modelo-index]').forEach(el => { const ativo = Number(el.dataset.modeloIndex) === pageState.variantIndex; el.classList.toggle('active', ativo); el.setAttribute('aria-pressed', String(ativo)); });
    Store.utils.qsa('[data-group]').forEach(el => { const ativo = pageState.selectedOptions[Number(el.dataset.group)] === Number(el.dataset.option); el.classList.toggle('active', ativo); el.setAttribute('aria-pressed', String(ativo));const disponivel=opcaoDisponivel(product,Number(el.dataset.group),Number(el.dataset.option));el.classList.toggle('opcao-sem-estoque',!disponivel);el.title=disponivel?'Selecionar opção':'Indisponível com as outras opções selecionadas'; });
    grupos(product).forEach((g, i) => { const el = document.getElementById('opcao-selecionada-' + i); if (el) el.textContent = g.valores[pageState.selectedOptions[i]]; });
    const combinacao = document.getElementById('combinacao-selecionada');
    if (combinacao) combinacao.textContent = 'Selecionado: ' + product.models[pageState.variantIndex];
    Store.utils.qsa('.detail-gallery .thumb').forEach((el,i)=>el.classList.toggle('active', i===pageState.activeThumb));
    const foto = document.getElementById('main-img-foto');
    const fotos = product.images || [];
    if(foto && fotos[pageState.activeThumb]) foto.src = fotos[pageState.activeThumb];
    const cont = document.getElementById('gal-count');
    if(cont) cont.textContent = `${pageState.activeThumb+1}/${fotos.length}`;
    Store.utils.qsa('.tab-btn').forEach(el=>el.classList.toggle('active', el.dataset.tab===pageState.tab));
    document.getElementById('tab-descricao').classList.toggle('active', pageState.tab==='descricao');
    document.getElementById('tab-specs').classList.toggle('active', pageState.tab==='specs');
    const wished = Store.state.isWishlisted(product.id);
    const wishBtn = Store.utils.qs('.detail-actions .icon-btn');
    if(wishBtn){
      wishBtn.classList.toggle('active', wished);
      wishBtn.innerHTML = `<i class="fa-${wished?'solid':'regular'} fa-heart"></i>`;
    }
  }

  function changeQty(delta){
    const product = selecionado(Store.data.getProductById(pageState.productId));
    pageState.qty = Math.min(Math.max(1, pageState.qty+delta), Math.max(1, Math.min(99,product.stock)));
    refresh();
  }
  function selectVariant(i){
    const product = Store.data.getProductById(pageState.productId);
    if (!Number.isInteger(i) || i < 0 || i >= product.models.length) return;
    pageState.variantIndex = i; fotoDaVariante(product); refresh();
  }
  function selectOption(g, i) {
    const product = Store.data.getProductById(pageState.productId);
    const grupo = grupos(product)[g];
    if (!grupo || !Number.isInteger(i) || i < 0 || i >= grupo.valores.length) return;
    pageState.selectedOptions[g] = i;
    const nome = grupos(product).map((opcao, index) => `${opcao.nome}: ${opcao.valores[pageState.selectedOptions[index]]}`).join(' | ');
    const indice = product.models.indexOf(nome);
    if (indice < 0) return;
    fotoDaOpcao(product, grupo, i);
    pageState.variantIndex = indice; fotoDaVariante(product); refresh();
  }
  // selectThumb(3) vai para a foto 3; selectThumb(1, true) anda uma foto (volta ao início no fim)
  function selectThumb(i, relativo){
    const total = (Store.data.getProductById(pageState.productId).images || []).length || 1;
    pageState.activeThumb = relativo ? (pageState.activeThumb + i + total) % total : i;
    refresh();
  }

  // arrastar a foto com o dedo no celular
  function after(){
    const box = document.getElementById('main-img');
    if(!box) return;
    let x0 = null;
    box.addEventListener('touchstart', (e)=>{ x0 = e.touches[0].clientX; }, {passive:true});
    box.addEventListener('touchend', (e)=>{
      if(x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if(Math.abs(dx) > 40 && (Store.data.getProductById(pageState.productId).images || []).length > 1) selectThumb(dx < 0 ? 1 : -1, true);
    });
  }
  function setTab(tab){ pageState.tab = tab; refresh(); }
  function toggleWish(){ Store.actions.toggleWishlist(pageState.productId); refresh(); }
  function addToCart(){
    const product = Store.data.getProductById(pageState.productId);
    if(!Store.state.addToCart(product.id, product.models[pageState.variantIndex], pageState.qty)){
      const v=selecionado(product);
      return Store.actions.showToast(v.unavailable?'Essa combinação está indisponível. Escolha outra opção.':`Só temos ${v.stock} unidade(s) dessa opção — algumas já estão no seu carrinho.`, 'error');
    }
    Store.actions.showToast('Produto adicionado ao carrinho!');
    Store.actions.openCart();
  }

  Store.router.register('produto', {render, after, guard});
  global.Store.pages_ = global.Store.pages_ || {};
  global.Store.pages_.produto = {changeQty, selectVariant, selectOption, selectThumb, setTab, toggleWish, addToCart};
})(window);
