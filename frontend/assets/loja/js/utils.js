/* ==========================================================================
   UTILS
   ========================================================================== */
(function(global){

  const currencyFmt = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});

  const utils = {
    variantProduct(product, model) {
      const variant=(product.variants||[]).find(v=>v.model===model);
      const invalid=(Array.isArray(product.models) && !product.models.includes(model)) || (product.hasVariants && !variant);
      let image=product.image;
      let index=(product.models||[]).indexOf(model);
      const groups=product.optionGroups||[];
      const escolhas=[];
      for (let g=groups.length-1;g>=0 && index>=0;g--) {escolhas[g]=index%groups[g].valores.length;index=Math.floor(index/groups[g].valores.length);}
      groups.forEach((g,i)=>{const valor=g.valores[escolhas[i]];if(g.imagens && Object.hasOwn(g.imagens,valor) && (product.images||[]).includes(g.imagens[valor]))image=g.imagens[valor];});
      if (variant?.image && (product.images||[]).includes(variant.image)) image=variant.image;
      const price=variant?Number(variant.price):Number(product.price);
      const old=variant?Number(variant.old)||null:product.old;
      return {...product,price,old:old>price?old:null,off:old>price?Math.round((1-price/old)*100):0,stock:invalid?0:variant?variant.stock:product.stock,image,sku:variant?.sku||'',unavailable:invalid};
    },
    formatPrice(v){ return currencyFmt.format(v); },
    installment(){
      return 'Consulte as condições de parcelamento no pagamento.';
    },
    escapeHtml(str=''){
      return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    },
    // texto seguro para ir dentro de um onclick="..." (aspas e apóstrofos não quebram o HTML nem o JS)
    jsArg(v){ return this.escapeHtml(JSON.stringify(v)); },
    slugify(str=''){
      return String(str).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
    },
    qs(sel, parent=document){ return parent.querySelector(sel); },
    qsa(sel, parent=document){ return Array.from(parent.querySelectorAll(sel)); },
    debounce(fn, delay=250){
      let t;
      return (...args)=>{ clearTimeout(t); t=setTimeout(()=>fn(...args), delay); };
    },
    // parseia "#/rota/param?a=1&b=2" -> {path:['rota','param'], query:{a:'1',b:'2'}}
    parseHash(hash){
      const clean = (hash || '').replace(/^#\/?/, '');
      const [pathPart, queryPart] = clean.split('?');
      const path = pathPart ? pathPart.split('/').filter(Boolean) : [];
      const query = {};
      if(queryPart){
        new URLSearchParams(queryPart).forEach((v,k)=>{ query[k]=v; });
      }
      return {path, query};
    },
    buildHash(route, params={}, query={}){
      let h = '#/' + [route, ...Object.values(params)].filter(Boolean).join('/');
      const qs = new URLSearchParams(query).toString();
      return qs ? `${h}?${qs}` : h;
    },
    starIcons(rating){
      const full = Math.round(rating);
      return Array.from({length:5}, (_,i)=> i<full ? '★' : '☆').join('');
    },
  };

  global.Store = global.Store || {};
  global.Store.utils = utils;

})(window);
