Store.data = { getStore: () => ({nome: 'JoinLoja', descricao: 'Conta do cliente', slug: ''}) };
Store.state.init('');
Store.api.configure('', Store.state.getToken);
Store.router.afterLogin = () => location.assign('index.html#parceiros');
const contaCliente = {
  guard: () => Store.state.isLoggedIn() ? null : {to:'#/login'},
  render: () => JL.auth.tela({
    marca:'JoinLoja', telaCheia:true, titulo:'Minha conta', sub:Store.state.getSession().email,
    corpo:'<a class="jl-auth-btn" href="index.html#parceiros">Escolher uma loja</a><div class="jl-auth-troca"><button type="button" onclick="Store.actions.doLogout()">Sair da conta</button></div>'
  })
};
Store.router.register('home',contaCliente);
Store.router.register('conta',contaCliente);
Store.state.onChange(() => Store.router.render());
Store.router.render();
