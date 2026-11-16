(function(global){
  const {breadcrumb, productGrid} = Store.components;

  function render(){
    const items = Store.state.getWishlistItems();
    return `
    ${breadcrumb([{label:'Início',href:'#/home'},{label:'Favoritos',href:'#'}])}
    <div class="section">
      <div class="section-title">Meus favoritos</div>
      ${productGrid(items, {emptyIcon:'fa-heart-crack', emptyTitle:'Sua lista de favoritos está vazia', emptyText:'Toque no coração de um produto para salvá-lo aqui.', emptyCta:`<a class="btn btn-dark" href="#/categoria">Explorar produtos</a>`})}
    </div>`;
  }

  Store.router.register('favoritos', {render});
})(window);
