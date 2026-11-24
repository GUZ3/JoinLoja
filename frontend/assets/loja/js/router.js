/* ==========================================================================
   ROUTER — hash router simples, sem dependências.
   Cada rota é registrada em Store.pages['nome'] = { render(params,query), after(params,query), guard(params,query) }.
   As URLs são reais (#/produto/3), então dá pra copiar, compartilhar e usar
   o botão voltar/avançar do navegador.

   GUARDAS: alguém pode digitar qualquer coisa na barra de endereço. Antes de desenhar
   a página, o "guard" da rota confere se faz sentido estar ali; se não, a pessoa vai
   para uma tela parecida (ex.: "Minha conta" sem login → tela de login, e depois volta).
   Rota que não existe → volta para a tela em que a pessoa estava.
   ========================================================================== */
(function(global){

  const routes = {}; // nome -> {render, after, guard}
  let ultimaBoa = '#/home'; // última tela desenhada com sucesso

  function register(name, page){ routes[name] = page; }

  function navigate(name, param, query){
    location.hash = Store.utils.buildHash(name, param!=null ? [param] : [], query || {});
  }

  // Só aceitamos "voltar para" telas internas da própria vitrine (#/rota/param?x=y) — nunca outro site.
  const HASH_SEGURO = /^#\/[a-z-]+(\/[A-Za-z0-9_-]+)?(\?[A-Za-z0-9_=&%.+-]*)?$/;
  const ehLogin = (h) => /^#\/(login|registro|recuperar-senha|confirmar-cadastro|validar-conta)\b/.test(h);

  function guardarVolta(hash){
    try{ if(HASH_SEGURO.test(hash) && !ehLogin(hash)) sessionStorage.setItem('jl:return', hash); }catch(e){ /* sem sessionStorage */ }
  }

  // Login "com volta": guarda a página em que o cliente estava e, depois de entrar, devolve ele para lá.
  function goLogin(){
    guardarVolta(location.hash);
    navigate('login');
  }
  function afterLogin(){
    let destino = '#/home';
    try{
      const salvo = sessionStorage.getItem('jl:return');
      sessionStorage.removeItem('jl:return');
      if(salvo && HASH_SEGURO.test(salvo) && !ehLogin(salvo)) destino = salvo;
    }catch(e){ /* usa a home */ }
    location.hash = destino;
  }

  // Exigido pelas rotas que precisam de login: manda para o login e lembra para onde voltar
  function exigirLogin(){
    if(Store.state.isLoggedIn()) return null;
    guardarVolta(location.hash);
    return {to:'#/login', msg:'Entre na sua conta para continuar.'};
  }

  const TITULOS = {carrinho:'Carrinho', checkout:'Finalizar compra', login:'Entrar', registro:'Criar conta', 'recuperar-senha':'Recuperar senha', conta:'Minha conta',
    'confirmar-cadastro':'Confirmar cadastro', 'validar-conta':'Segurança da conta',
    favoritos:'Favoritos', sobre:'Sobre nós', politicas:'Entrega e trocas', 'pedido-confirmado':'Pedido confirmado'};

  // Título da aba do navegador: "Página · Nome da loja"
  function atualizarTitulo(name, param, query){
    const loja = Store.data.getStore();
    if(!loja) return;
    let pagina = TITULOS[name] || '';
    if(name === 'produto'){ const p = Store.data.getProductById(param); pagina = p ? p.name : ''; }
    if(name === 'categoria'){
      const c = param ? Store.data.getCategoryBySlug(param) : null;
      pagina = query.q ? `Busca: ${query.q}` : (c ? c.name : 'Produtos');
    }
    document.title = pagina ? `${pagina} · ${loja.nome}` : loja.nome;
  }

  function currentRouteName(){
    const {path} = Store.utils.parseHash(location.hash);
    return path[0] || 'home';
  }

  // Troca o endereço SEM criar item novo no histórico (o "voltar" não cai de novo na tela barrada)
  function redirecionar(hash, msg){
    history.replaceState(null, '', hash);
    if(msg) Store.actions.showToast(msg, 'error');
  }

  // Descobre qual página desenhar, aplicando as guardas (no máximo 3 desvios, para nunca entrar em loop)
  function resolver(){
    for(let tentativa = 0; tentativa < 3; tentativa++){
      const {path, query} = Store.utils.parseHash(location.hash);
      const name = path[0] || 'home';
      const param = path[1];
      const page = routes[name];
      if(!page || path.length > 2){
        const volta = ultimaBoa !== location.hash ? ultimaBoa : '#/home';
        redirecionar(volta, 'Página não encontrada. Você continua onde estava.');
        continue;
      }
      const desvio = page.guard ? page.guard({id:param, slug:param}, query || {}) : null;
      if(desvio){ redirecionar(desvio.to, desvio.msg); continue; }
      return {name, param, query: query || {}, page};
    }
    return {name:'home', param:undefined, query:{}, page:routes.home};
  }

  // scroll:true -> navegação real (troca de rota, clique em link): vai para o topo.
  // scroll:false -> re-render "silencioso" disparado por mudança de estado (ex: qty
  // do carrinho), mantém a posição de leitura do usuário.
  function render(opts={scroll:true}){
    const {name, param, query, page} = resolver();
    const app = document.getElementById('app');

    document.body.dataset.route = name;
    if(Store.layout && Store.layout.closeMenus){ Store.layout.closeMenus(); Store.layout.syncNav(); }

    try{
      app.innerHTML = page.render({id:param, slug:param}, query);
      if(typeof page.after === 'function') page.after({id:param, slug:param}, query);
      ultimaBoa = location.hash || '#/home';
    }catch(err){
      console.error('Erro ao renderizar rota', name, err);
      app.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i><h3>Algo deu errado</h3><p>Tente voltar para a página inicial.</p><a class="btn btn-dark" href="#/home">Voltar à loja</a></div>`;
    }
    atualizarTitulo(name, param, query);
    if(opts.scroll) window.scrollTo(0,0);
  }

  // Trocou de página (link, voltar/avançar, endereço digitado): fecha carrinho lateral e menu do celular
  window.addEventListener('hashchange', ()=>{
    const carrinho = document.getElementById('cart-sidebar');
    if(carrinho && carrinho.classList.contains('open')) Store.actions.closeCart();
    if(Store.layout) Store.layout.closeDrawer();
    render({scroll:true});
  });

  global.Store = global.Store || {};
  global.Store.router = {register, navigate, render, currentRouteName, goLogin, afterLogin, exigirLogin};

})(window);
