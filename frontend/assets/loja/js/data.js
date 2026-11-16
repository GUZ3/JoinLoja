/* ==========================================================================
   DATA — catálogo da loja vindo da API.
   O servidor manda tudo (loja + categorias + produtos) de uma vez em
   /api/lojas/<slug>/catalogo; depois disso as buscas/filtros acontecem aqui
   no navegador, o que deixa a navegação instantânea.
   ========================================================================== */
(function(global){

  let store = null;
  let CATEGORIES = [];
  let PRODUCTS = [];
  let BANNERS = [];

  const data = {
    async load(){
      const catalogo = await Store.api.get('/catalogo');
      store = catalogo.loja;
      CATEGORIES = catalogo.categorias;
      PRODUCTS = catalogo.produtos;
      BANNERS = catalogo.banners || [];
      return store;
    },

    getStore(){ return store; },
    getBanners(){ return BANNERS; },

    // ---- categorias ----
    getCategories(){ return CATEGORIES; },
    getCategoryBySlug(slug){ return CATEGORIES.find(c=>c.slug===slug) || null; },
    // aceita também o slug de uma subcategoria: devolve {cat, sub}
    findCategory(slug){
      for(const c of CATEGORIES){
        if(c.slug===slug) return {cat:c, sub:null};
        const s = c.subcategories.find(x=>x.slug===slug);
        if(s) return {cat:c, sub:s};
      }
      return null;
    },

    // ---- produtos ----
    getProducts(){ return PRODUCTS; },
    getProductById(id){ return PRODUCTS.find(p=>p.id===Number(id)) || null; },
    getBestSellers(limit=4){ return [...PRODUCTS].sort((a,b)=>b.sold-a.sold).slice(0,limit); },
    getPromotions(limit=4){ return PRODUCTS.filter(p=>p.off>0).sort((a,b)=>b.off-a.off).slice(0,limit); },
    getRelated(product, limit=4){
      return PRODUCTS.filter(p=>p.category===product.category && p.id!==product.id).slice(0,limit);
    },
    queryProducts({category, subcategory, q, sort} = {}){
      let list = [...PRODUCTS];
      if(category) list = list.filter(p=>p.category===category);
      if(subcategory) list = list.filter(p=>p.subcategory===subcategory);
      if(q){
        const term = q.toLowerCase();
        list = list.filter(p=>p.name.toLowerCase().includes(term) || p.description.toLowerCase().includes(term));
      }
      switch(sort){
        case 'price-asc': list.sort((a,b)=>a.price-b.price); break;
        case 'price-desc': list.sort((a,b)=>b.price-a.price); break;
        case 'off': list.sort((a,b)=>b.off-a.off); break;
        default: break; // mais recentes primeiro (ordem que vem do servidor)
      }
      return list;
    },
  };

  global.Store = global.Store || {};
  global.Store.data = data;
})(window);
