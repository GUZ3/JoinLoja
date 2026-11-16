/* Formulários de segurança compartilhados pelo painel e pelas vitrines. */
(function () {
  const esc = (v) => String(v || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const painel = () => location.pathname.endsWith('/admin.html');
  const base = () => painel() ? '/api/auth' : '/api/lojas/' + encodeURIComponent(new URLSearchParams(location.search).get('loja') || Store.data.getStore().slug) + '/clientes';
  const voltar = () => painel() ? 'admin.html' : location.pathname + location.search + '#/login';
  let linkAtivo = null;
  let fluxo = null, avisoFluxo = '', resultado = null;
  const chaveFluxo = () => 'jl_codigo_conta:' + (painel() ? 'lojista' : new URLSearchParams(location.search).get('loja') || 'cliente');
  try {const salvo=JSON.parse(sessionStorage.getItem(chaveFluxo())||'null');if(salvo && typeof salvo.email==='string' && ['confirmar','recuperar'].includes(salvo.acao))fluxo=salvo;}catch(e){}
  let modoEmail;
  const avisoEmail = () => modoEmail === 'local'
    ? 'Neste ambiente de desenvolvimento, os códigos aparecem no terminal. Nenhum e-mail é enviado.'
    : modoEmail === 'indisponivel'
      ? 'O envio de e-mails está indisponível. Tente novamente mais tarde.'
      : 'O código será enviado para o e-mail usado no seu cadastro. Confira também a pasta de spam.';
  fetch('/api/config').then(r => r.ok ? r.json() : {}).then(c => {
    modoEmail = c.modoEmail;
    document.querySelectorAll('[data-aviso-email]').forEach(el => { el.textContent = avisoEmail(); });
  }).catch(() => {});

  function formulario() {
    return `<form onsubmit="JL.conta.solicitar(event)">
      <div class="jl-auth-erro" role="alert"></div>
      <p>Informe o e-mail usado para criar sua conta na JoinLoja.</p>
      <p class="small-muted" data-aviso-email>${esc(avisoEmail())}</p>
      <div class="form-group"><label class="form-label">E-mail</label><input class="form-input" type="email" name="email" required maxlength="160" autocomplete="email"></div>
      <button class="jl-auth-btn" type="submit">Enviar código de recuperação</button>
      <button class="btn btn-outline btn-block" type="button" onclick="JL.conta.solicitar(event, true)">Reenviar confirmação de cadastro</button>
      <div class="jl-auth-troca"><button type="button" onclick="JL.conta.jaTenho(event,'recuperar')">Já tenho um código de recuperação</button></div>
      <div class="jl-auth-troca"><button type="button" onclick="JL.conta.jaTenho(event,'confirmar')">Já tenho um código de confirmação</button></div>
    </form>`;
  }
  async function enviar(form, rota, corpo) {
    const botoes = [...form.querySelectorAll('button')];
    const erro = form.querySelector('.jl-auth-erro');
    erro.classList.remove('show');
    botoes.forEach(b => b.disabled = true);
    try {
      const res = await fetch(base() + '/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(r.error || 'Não foi possível continuar.');
      if (rota === 'confirmar-email' || rota === 'redefinir-senha') {
        resultado = rota === 'redefinir-senha' ? 'recuperar' : 'confirmar';
        fluxo=null;linkAtivo=null;avisoFluxo='';try{sessionStorage.removeItem(chaveFluxo());}catch(e){}
        if(painel()) Admin.abaAuth('recuperar');else Store.router.render();
        return r;
      }
      let aviso = form.querySelector('[data-resultado-email]');
      if (!aviso) { aviso = document.createElement('p'); aviso.setAttribute('role', 'status'); aviso.setAttribute('data-resultado-email', ''); form.prepend(aviso); }
      aviso.textContent = r.message;
      return r;
    } catch (e) { erro.textContent = e instanceof TypeError ? 'Não foi possível falar com o servidor. Confira sua conexão e tente novamente.' : e.message; erro.classList.add('show'); }
    finally { botoes.forEach(b => b.disabled = false); }
  }
  async function solicitar(ev, confirmar) {
    ev.preventDefault();
    const f = ev.target.closest('form');
    if (!f.elements.email.reportValidity()) return;
    const acao=confirmar===undefined ? f.elements.acao?.value||'recuperar' : confirmar?'confirmar':'recuperar';
    const email=f.elements.email.value.trim();
    const r=await enviar(f, acao==='confirmar' ? 'reenviar-confirmacao' : 'esqueci-senha', { email });
    if(r) abrirCodigo(email,acao,r.message);
  }
  function abrirCodigo(email,acao='confirmar',mensagem='') {
    resultado=null;
    fluxo={email:String(email||'').trim(),acao:acao==='recuperar'?'recuperar':'confirmar'};avisoFluxo=mensagem;linkAtivo=null;
    try{sessionStorage.setItem(chaveFluxo(),JSON.stringify(fluxo));}catch(e){}
    history.replaceState(null,'',location.pathname+location.search+'#/validar-conta');
    if(painel()) Admin.abaAuth('recuperar');else Store.router.render();
  }
  function jaTenho(ev,acao) {
    ev.preventDefault();const f=ev.target.closest('form');
    if(f.elements.email.reportValidity())abrirCodigo(f.elements.email.value,acao);
  }
  function telaCodigo() {
    const recuperar=fluxo?.acao==='recuperar';
    return JL.auth.tela({marca:'JOINLOJA',marcaSub:'Segurança da conta',titulo:recuperar?'Recuperar senha com código':'Confirmar e-mail com código',
      sub:'Digite o código de 8 números recebido por e-mail. Ele vale por 10 minutos.',
      corpo:`${avisoFluxo?`<p role="status">${esc(avisoFluxo)}</p>`:''}<form onsubmit="JL.conta.concluir(event)">
        <div class="jl-auth-erro" role="alert"></div>
        <input type="hidden" name="acao" value="${recuperar?'recuperar':'confirmar'}">
        <div class="form-group"><label class="form-label" for="codigo-email">E-mail do cadastro</label><input class="form-input" id="codigo-email" type="email" name="email" value="${esc(fluxo?.email||'')}" maxlength="160" required autocomplete="email"></div>
        <div class="form-group"><label class="form-label" for="codigo-conta">Código de 8 números</label><input class="form-input" id="codigo-conta" name="codigo" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" minlength="8" required placeholder="00000000"></div>
        ${recuperar?JL.senha.campo({name:'senha',label:'Nova senha',regras:true,autocomplete:'new-password'})+JL.senha.campo({name:'senha2',label:'Confirme a senha',autocomplete:'new-password'}):''}
        <button class="jl-auth-btn" type="submit">${recuperar?'Salvar nova senha':'Confirmar meu e-mail'}</button>
        <button class="btn btn-outline btn-block" type="button" onclick="JL.conta.solicitar(event)">Reenviar código</button>
        <p class="small-muted">Aguarde um minuto para reenviar. Um novo envio substitui o código anterior. Após 5 tentativas erradas, solicite outro código. Você pode corrigir o e-mail acima antes de reenviar.</p>
      </form>`,rodape:`<a class="jl-auth-voltar" href="${esc(voltar())}">Voltar para entrar</a>`});
  }
  function capturarLink() {
    if (!location.hash.startsWith('#/validar-conta?')) return;
    resultado=null;
    const q = new URLSearchParams(location.hash.split('?')[1]);
    linkAtivo = { token: q.get('token'), acao: q.get('acao') };
    // Remove o código do endereço antes que a pessoa navegue ou compartilhe a página.
    history.replaceState(null, '', location.pathname + location.search + '#/validar-conta');
  }
  function telaLink() {
    capturarLink();
    if(resultado) return JL.auth.tela({marca:'JOINLOJA',marcaSub:'Segurança da conta',
      titulo:resultado==='recuperar'?'Senha alterada com sucesso':'E-mail confirmado com sucesso',
      sub:resultado==='recuperar'?'Use sua nova senha para entrar na sua conta.':'Seu cadastro está confirmado. Você já pode entrar.',
      corpo:`<a class="jl-auth-btn" href="${esc(voltar())}">Entrar na minha conta</a>`});
    const valido = linkAtivo && /^[a-f0-9]{64}$/.test(linkAtivo.token || '') && ['recuperar', 'confirmar'].includes(linkAtivo.acao);
    if (!valido) {linkAtivo=null;return telaCodigo();}
    const recuperar = valido && linkAtivo.acao === 'recuperar';
    return JL.auth.tela({ marca: 'JOINLOJA', marcaSub: 'Segurança da conta', titulo: recuperar ? 'Definir nova senha' : 'Confirmar e-mail',
      sub: valido ? 'Conclua a solicitação abaixo.' : 'Abra o link recebido por e-mail. Se ele venceu, solicite outro.',
      corpo: valido ? `<form onsubmit="JL.conta.concluir(event)">
        <div class="jl-auth-erro" role="alert"></div>
        ${recuperar ? JL.senha.campo({ name: 'senha', label: 'Nova senha', regras: true, autocomplete: 'new-password' }) + JL.senha.campo({ name: 'senha2', label: 'Confirme a senha', autocomplete: 'new-password' }) : ''}
        <button class="jl-auth-btn" type="submit">${recuperar ? 'Salvar nova senha' : 'Confirmar meu e-mail'}</button></form>` : formulario(),
      rodape: `<a class="jl-auth-voltar" href="${esc(voltar())}">Voltar para entrar</a>` });
  }
  async function concluir(ev) {
    ev.preventDefault();
    const f = ev.target;
    if(!f.reportValidity())return;
    const recuperar = linkAtivo ? linkAtivo.acao === 'recuperar' : f.elements.acao.value==='recuperar';
    await enviar(f, recuperar ? 'redefinir-senha' : 'confirmar-email', { ...(linkAtivo?{token:linkAtivo.token}:{email:f.elements.email.value.trim(),codigo:f.elements.codigo.value.trim()}),
      ...(recuperar ? { novaSenha: f.elements.senha.value, confirmarSenha: f.elements.senha2.value } : {}) });
  }
  capturarLink();
  JL.conta = { formulario, solicitar, telaLink, concluir, abrirCodigo, jaTenho };
})();
