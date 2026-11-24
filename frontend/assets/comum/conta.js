/* Recuperação e confirmação compartilhadas pelo painel e pela vitrine. */
(function () {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const painel = () => location.pathname.endsWith('/admin.html');
  const slug = () => new URLSearchParams(location.search).get('loja') || Store.data.getStore().slug;
  const base = () => painel() ? '/api/auth' : '/api/clientes';
  const voltar = () => painel() ? 'admin.html' : location.pathname + location.search + '#/login';
  const chaveFluxo = () => 'jl_codigo_conta:' + (painel() ? 'lojista' : 'cliente:joinloja');
  const enviando = new WeakSet();
  let fluxo = null, resultado = null, linkAtivo = null, avisoFluxo = '', modoEmail, timer;
  function restaurar() {
    try {
      const chave = chaveFluxo();
      let salvo = sessionStorage.getItem(chave);
      if (!salvo && !painel() && slug() !== 'lojista') {
        const antiga = 'jl_codigo_conta:' + slug();
        salvo = sessionStorage.getItem(antiga);
        if (salvo) { sessionStorage.setItem(chave, salvo); sessionStorage.removeItem(antiga); }
      }
      const dados = JSON.parse(salvo || 'null');
      if (dados && typeof dados.email === 'string' && ['confirmar', 'recuperar'].includes(dados.acao)) fluxo = dados;
    } catch { /* O fluxo também funciona sem armazenamento. */ }
  }

  function guardar() {
    try {
      if (fluxo) sessionStorage.setItem(chaveFluxo(), JSON.stringify(fluxo));
      else sessionStorage.removeItem(chaveFluxo());
    } catch { /* armazenamento indisponível */ }
  }
  function avisoModo() {
    if (modoEmail === 'local') return 'Neste ambiente local, consulte o código no terminal do servidor.';
    if (modoEmail === 'indisponivel') return 'O envio de e-mails está indisponível. Tente novamente mais tarde.';
    return '';
  }
  fetch('/api/config').then(r => r.ok ? r.json() : {}).then(c => {
    modoEmail = c.modoEmail;
    document.querySelectorAll('[data-aviso-email]').forEach(el => { el.textContent = avisoModo(); });
  }).catch(() => {});

  const erroHtml = '<div class="jl-auth-erro" role="alert" tabindex="-1"></div>';
  const campoAcao = acao => `<input type="hidden" name="acao" value="${acao}">`;
  const campoEmail = (valor = '') => `<div class="form-group"><label class="form-label" for="codigo-email">E-mail do cadastro</label>
    <input class="form-input" id="codigo-email" type="email" name="email" value="${esc(valor)}" maxlength="160" required autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="seu@email.com"></div>`;
  const camposSenha = () => JL.senha.campo({ name: 'senha', id: 'nova-senha', label: 'Nova senha', regras: true, autocomplete: 'new-password' })
    + JL.senha.campo({ name: 'senha2', id: 'repetir-senha', label: 'Repita a nova senha', autocomplete: 'new-password' });
  function tela(titulo, sub, corpo, rodape = `<a class="jl-auth-voltar" href="${esc(voltar())}">Voltar para entrar</a>`) {
    return JL.auth.tela({ conta: true, telaCheia: painel(), marca: painel() ? 'JOINLOJA' : Store.data.getStore().nome,
      marcaSub: painel() ? 'Painel do lojista' : 'Conta do cliente', titulo, sub, corpo, rodape });
  }
  function solicitacao(acao = 'recuperar') {
    const recuperar = acao === 'recuperar';
    return tela(recuperar ? 'Recuperar senha' : 'Confirmar cadastro',
      recuperar ? 'Informe seu e-mail para receber o código de recuperação.' : 'Receba um novo código para confirmar seu e-mail.',
      `<form onsubmit="JL.conta.solicitar(event)">
        ${erroHtml}${campoAcao(acao)}${campoEmail()}
        <p class="jl-conta-nota" data-aviso-email>${esc(avisoModo())}</p>
        <button class="jl-auth-btn" type="submit">Enviar código</button>
        <button class="jl-conta-secundario" type="button" onclick="JL.conta.jaTenho(event)">Já tenho um código</button>
      </form>`);
  }

  function mostrarErro(form, mensagem, campo) {
    const erro = form.querySelector('.jl-auth-erro');
    erro.textContent = mensagem;
    erro.classList.add('show');
    (campo || erro).focus();
  }
  async function enviar(form, rota, corpo, botao) {
    if (enviando.has(form)) return;
    enviando.add(form);
    const texto = botao.textContent;
    form.setAttribute('aria-busy', 'true');
    form.querySelector('.jl-auth-erro').classList.remove('show');
    botao.disabled = true;
    botao.textContent = rota === 'redefinir-senha' ? 'Salvando…' : 'Aguarde…';
    try {
      const res = await fetch(base() + '/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const r = await res.json();
      if (!res.ok) throw new Error(r.error || 'Não foi possível continuar.');
      if (form.isConnected) return r;
    } catch (e) {
      if (form.isConnected) mostrarErro(form, e instanceof TypeError || e instanceof SyntaxError ? 'Não foi possível falar com o servidor. Tente novamente.' : e.message);
    } finally {
      enviando.delete(form);
      form.removeAttribute('aria-busy');
      botao.disabled = false;
      botao.textContent = texto;
    }
  }

  function redesenhar() {
    if (painel()) Admin.desenharAuth();
    else Store.router.render();
    document.querySelector('.jl-conta .jl-auth-titulo')?.focus();
  }
  function abrirCodigo(email, acao = 'confirmar', mensagem = '', reenviarEm = 0) {
    fluxo = { email: email.trim(), acao: acao === 'recuperar' ? acao : 'confirmar', reenviarEm };
    guardar();
    avisoFluxo = mensagem;
    linkAtivo = resultado = null;
    history.replaceState(null, '', location.pathname + location.search + '#/validar-conta');
    redesenhar();
  }
  function sincronizarReenvio() {
    clearTimeout(timer);
    const botao = document.querySelector('[data-reenviar]');
    if (!botao || !fluxo) return;
    const mesmoEmail = botao.form.elements.email.value.trim().toLowerCase() === fluxo.email.toLowerCase();
    const segundos = mesmoEmail ? Math.max(0, Math.ceil(((fluxo.reenviarEm || 0) - Date.now()) / 1000)) : 0;
    if (!enviando.has(botao.form)) {
      botao.disabled = segundos > 0;
      botao.textContent = segundos ? `Reenviar em ${segundos} s` : 'Reenviar código';
    }
    if (segundos) timer = setTimeout(sincronizarReenvio, 1000);
  }
  async function solicitar(ev) {
    ev.preventDefault();
    const f = ev.target.closest('form');
    const { email, acao, codigo } = f.elements;
    if (!email.reportValidity()) return;
    const endereco = email.value.trim();
    const finalidade = acao.value;
    const reenvio = Boolean(codigo);
    const botao = reenvio ? f.querySelector('[data-reenviar]') : f.querySelector('[type="submit"]');
    if (botao.disabled) return;
    const r = await enviar(f, finalidade === 'confirmar' ? 'reenviar-confirmacao' : 'esqueci-senha', { email: endereco }, botao);
    if (!r) return;
    const prazo = Date.now() + 60000;
    const mensagem = r.modoEnvio === 'smtp' ? 'Se este e-mail estiver cadastrado, o código chegará à sua caixa de entrada. Confira também o spam.' : r.message;
    if (!reenvio) return abrirCodigo(endereco, finalidade, mensagem, prazo);
    fluxo = { email: endereco, acao: finalidade, reenviarEm: prazo };
    guardar();
    avisoFluxo = mensagem;
    f.querySelector('[data-resultado-email]').textContent = avisoFluxo;
    codigo.value = '';
    sincronizarReenvio();
    codigo.focus();
  }
  function jaTenho(ev) {
    const f = ev.target.closest('form');
    if (!enviando.has(f)) abrirCodigo(f.elements.email.value, f.elements.acao.value);
  }
  function telaCodigo() {
    const recuperar = fluxo?.acao === 'recuperar';
    // O roteador insere o formulário no DOM após esta função retornar.
    queueMicrotask(sincronizarReenvio);
    return tela(recuperar ? 'Defina sua nova senha' : 'Confirmar e-mail com código',
      recuperar ? 'Use o código de oito dígitos e escolha uma nova senha.' : 'Digite o código de oito dígitos para confirmar seu cadastro.',
      `<form onsubmit="JL.conta.concluir(event)">
        ${erroHtml}${campoAcao(recuperar ? 'recuperar' : 'confirmar')}
        <p class="jl-conta-nota" role="status" data-resultado-email>${esc(avisoFluxo)}</p>
        ${campoEmail(fluxo?.email)}
        <div class="jl-conta-codigo form-group"><label class="form-label" for="codigo-conta">Código de verificação</label>
          <input class="form-input" id="codigo-conta" name="codigo" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required placeholder="00000000" aria-describedby="codigo-ajuda">
          <div class="jl-conta-linha"><small id="codigo-ajuda">Válido por 10 minutos.</small><button type="button" data-reenviar onclick="JL.conta.solicitar(event)">Reenviar código</button></div>
        </div>
        ${recuperar ? camposSenha() : ''}
        <button class="jl-auth-btn" type="submit">${recuperar ? 'Salvar nova senha' : 'Confirmar meu e-mail'}</button>
      </form>`);
  }
  function capturarLink() {
    if (!location.hash.startsWith('#/validar-conta?')) return;
    resultado = null;
    const q = new URLSearchParams(location.hash.split('?')[1]);
    linkAtivo = { token: q.get('token'), acao: q.get('acao') };
    history.replaceState(null, '', location.pathname + location.search + '#/validar-conta');
  }
  function telaLink() {
    capturarLink();
    if (!fluxo && !resultado) restaurar();
    if (resultado) return tela(resultado === 'recuperar' ? 'Senha alterada com sucesso' : 'E-mail confirmado com sucesso',
      resultado === 'recuperar' ? 'Entre na sua conta com a nova senha.' : 'Seu cadastro está confirmado. Você já pode entrar.',
      `<a class="jl-auth-btn" href="${esc(voltar())}">Entrar na minha conta</a>`, '');
    if (!linkAtivo) return fluxo ? telaCodigo() : solicitacao();
    const recuperar = linkAtivo.acao === 'recuperar';
    if (!/^[a-f0-9]{64}$/.test(linkAtivo.token || '') || !['recuperar', 'confirmar'].includes(linkAtivo.acao)) {
      fluxo = { email: '', acao: recuperar ? 'recuperar' : 'confirmar' };
      avisoFluxo = 'Este link é inválido. Informe seu e-mail para solicitar um novo código.';
      guardar();
      linkAtivo = null;
      return telaCodigo();
    }
    return tela(recuperar ? 'Defina sua nova senha' : 'Confirmar e-mail', recuperar ? 'Escolha a senha que vai usar para entrar.' : 'Conclua a confirmação do seu cadastro.',
      `<form onsubmit="JL.conta.concluir(event)">${erroHtml}${recuperar ? camposSenha() : ''}
        <button class="jl-auth-btn" type="submit">${recuperar ? 'Salvar nova senha' : 'Confirmar meu e-mail'}</button>
        <a class="jl-conta-secundario" href="#/${recuperar ? 'recuperar-senha' : 'confirmar-cadastro'}">Solicitar novo código</a></form>`);
  }
  async function concluir(ev) {
    ev.preventDefault();
    const f = ev.target;
    if (!f.reportValidity() || enviando.has(f)) return;
    const recuperar = (linkAtivo?.acao || f.elements.acao.value) === 'recuperar';
    const corpo = linkAtivo ? { token: linkAtivo.token } : { email: f.elements.email.value.trim(), codigo: f.elements.codigo.value.trim() };
    if (recuperar) {
      const { senha, senha2 } = f.elements;
      const erro = JL.senha.erro(senha.value);
      if (erro) return mostrarErro(f, erro, senha);
      if (senha.value !== senha2.value) return mostrarErro(f, 'As senhas não coincidem. Repita a nova senha.', senha2);
      corpo.novaSenha = senha.value;
      corpo.confirmarSenha = senha2.value;
    }
    const r = await enviar(f, recuperar ? 'redefinir-senha' : 'confirmar-email', corpo, f.querySelector('[type="submit"]'));
    if (!r) return;
    resultado = recuperar ? 'recuperar' : 'confirmar';
    fluxo = linkAtivo = null;
    avisoFluxo = '';
    guardar();
    redesenhar();
  }
  document.addEventListener('input', ev => {
    if (ev.target.id === 'codigo-email') sincronizarReenvio();
  });
  capturarLink();
  JL.conta = { solicitacao, solicitar, telaLink, concluir, abrirCodigo, jaTenho };
})();
