/* Telas de login e cadastro do CLIENTE. O visual vem de JL.auth (assets/comum) e é o mesmo do painel do lojista. */
(function(global){

  function rodape(){
    return `<div class="jl-auth-separador">ou</div>${JL.auth.souLojista()}`;
  }

  function login(){
    const loja = Store.data.getStore();
    return JL.auth.tela({
      marca: loja.nome, marcaSub: loja.descricao || 'Bem-vindo(a) à nossa loja',
      titulo: 'Bem-vindo de volta!', sub: 'Entre para acompanhar seus pedidos.',
      corpo: `
        <form onsubmit="Store.actions.doLogin(event)" novalidate>
          <div class="jl-auth-erro" id="auth-erro" role="alert"></div>
          <div class="form-group"><label class="form-label">E-mail</label><input class="form-input" type="email" name="email" placeholder="Insira seu e-mail" autocomplete="email" required></div>
          ${JL.senha.campo({name:'password', label:'Senha', placeholder:'Insira sua senha'})}
          <div class="jl-auth-troca" style="margin-top: -8px; margin-bottom: 16px;"><a href="#/recuperar-senha">Esqueci minha senha</a></div>
          <div class="jl-auth-troca"><a href="#/recuperar-senha">Reenviar confirmação de cadastro</a></div>
          <button class="jl-auth-btn" type="submit">Entrar</button>
        </form>
        <div class="jl-auth-troca">Ainda não tem conta? <a href="#/registro">Criar conta</a></div>`,
      rodape: rodape(),
    });
  }

  function registro(){
    const loja = Store.data.getStore();
    return JL.auth.tela({
      marca: loja.nome, marcaSub: loja.descricao || 'Bem-vindo(a) à nossa loja',
      titulo: 'Crie sua conta', sub: 'Leva menos de um minuto.',
      corpo: `
        <form onsubmit="Store.actions.doRegister(event)" novalidate>
          <div class="jl-auth-erro" id="auth-erro" role="alert"></div>
          <div class="form-group"><label class="form-label">Nome</label><input class="form-input" type="text" name="name" placeholder="Insira seu nome" autocomplete="name" maxlength="120" required></div>
          <div class="form-group"><label class="form-label">E-mail</label><input class="form-input" type="email" name="email" placeholder="Insira seu e-mail" autocomplete="email" maxlength="160" required></div>
          ${JL.senha.campo({name:'password', label:'Senha', placeholder:'Crie uma senha forte', regras:true, autocomplete:'new-password'})}
          ${JL.senha.campo({name:'password2', label:'Confirme a senha', placeholder:'Repita a senha', autocomplete:'new-password'})}
          <button class="jl-auth-btn" type="submit">Criar conta</button>
        </form>
        <div class="jl-auth-troca">Já tem uma conta? <a href="#/login">Entrar</a></div>`,
      rodape: rodape(),
    });
  }

  function recuperarSenha(){
    const loja = Store.data.getStore();
    return JL.auth.tela({
      marca: loja.nome, marcaSub: loja.descricao || 'Bem-vindo(a) à nossa loja',
      titulo: 'Recuperar senha', sub: 'Receba um código no seu e-mail.',
      corpo: `${JL.conta.formulario()}
        <div class="jl-auth-troca"><a href="#/login">Voltar para entrar</a></div>`,
      rodape: rodape(),
    });
  }

  // Quem já está logado não precisa ver login/cadastro: vai para a conta
  const soVisitante = () => Store.state.isLoggedIn() ? {to:'#/conta'} : null;

  Store.router.register('login', {render: login, guard: soVisitante});
  Store.router.register('registro', {render: registro, guard: soVisitante});
  Store.router.register('recuperar-senha', {render: recuperarSenha, guard: soVisitante});
  Store.router.register('validar-conta', {render: () => JL.conta.telaLink()});
})(window);
