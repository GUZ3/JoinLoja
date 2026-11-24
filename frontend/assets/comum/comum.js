/* ==========================================================================
   COMUM — usado pelo painel (admin.html) E pela vitrine (loja.html).
   Fica tudo em window.JL:
     JL.auth   → tela de login/cadastro padronizada (mesmo visual nas duas)
     JL.senha  → campo de senha com "olho" e regras (maiúscula, número, especial)
     JL.cep    → busca o endereço pelo CEP + link "Não sei meu CEP" (Correios)
     máscaras  → data-mascara="cep|telefone|documento" em qualquer <input>
   As regras de senha são as MESMAS do servidor (backend/src/utils.js).
   ========================================================================== */
(function (global) {
  const esc = (s = '') => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const digitos = (v) => String(v || '').replace(/\D/g, '');

  // ============================ TELA DE LOGIN ============================
  // Lado esquerdo: painel escuro com ícones flutuando. Lado direito: o formulário.
  // No celular o lado esquerdo some e fica só o formulário.
  const ICONES_VISUAL = ['fa-tag', 'fa-cart-shopping', 'fa-gift', 'fa-store', 'fa-bag-shopping', 'fa-truck-fast', 'fa-heart', 'fa-credit-card'];

  const ehJL = (m) => String(m).toUpperCase() === 'JOINLOJA';
  const palavra = () => '<span class="jl-palavra"><b>Join</b>Loja</span>';
  function telaAuth({ marca = '', marcaSub = '', titulo, sub, corpo, rodape = '', telaCheia = false, conta = false }) {
    return `
    <div class="jl-auth ${telaCheia ? 'jl-auth--cheia' : ''} ${ehJL(marca) ? 'jl-auth--jl' : ''} ${conta ? 'jl-conta' : ''}">
      <div class="jl-auth-visual" aria-hidden="true">
        <div class="jl-auth-circulos">${ICONES_VISUAL.map((i) => `<div class="jl-auth-no"><i class="fa-solid ${i}"></i></div>`).join('')}</div>
        ${marca ? `<div class="jl-auth-marca">${ehJL(marca) ? `<img class="jl-auth-logo" src="assets/marca/logo-branca.png" alt="JoinLoja">` : `<strong>${esc(marca)}</strong>`}${marcaSub ? `<span>${esc(marcaSub)}</span>` : ''}</div>` : ''}
      </div>
      <div class="jl-auth-lado">
        <div class="jl-auth-caixa">
          ${marca ? `<div class="jl-auth-marca-mobile">${ehJL(marca) ? '<img src="assets/marca/logo.png" alt="JoinLoja">' : esc(marca)}</div>` : ''}
          <h1 class="jl-auth-titulo"${conta ? ' tabindex="-1"' : ''}>${esc(titulo)}</h1>
          <p class="jl-auth-sub">${esc(sub)}</p>
          ${corpo}
          ${rodape}
          <div class="jl-auth-troca"><a href="privacidade.html" target="_blank" rel="noopener">Privacidade e direitos sobre seus dados</a></div>
        </div>
      </div>
    </div>`;
  }

  // Cartão do rodapé das telas de login
  const cartaoAuth = (href, icone, titulo, texto) => `
    <a class="jl-auth-cartao" href="${esc(href)}">
      <i class="fa-solid ${icone}"></i>
      <span><strong>${esc(titulo)}</strong><small>${esc(texto)}</small></span>
      <i class="fa-solid fa-arrow-right"></i>
    </a>`;

  // "Sou um JoinLojista" — leva para o painel (entrar ou criar a própria loja)
  const souLojista = () => cartaoAuth('admin.html', 'fa-store', 'Sou um JoinLojista', 'Quero vender ou já tenho minha loja');

  // ============================ SENHA ============================
  const REGRAS = [
    [(s) => s.length >= 8, 'Mínimo de 8 caracteres'],
    [(s) => /[A-Z]/.test(s), 'Uma letra maiúscula'],
    [(s) => /[0-9]/.test(s), 'Um número'],
    [(s) => /[^A-Za-z0-9]/.test(s), 'Um caractere especial (! @ # $ % ...)'],
  ];
  const faltando = (s) => REGRAS.filter(([ok]) => !ok(String(s || ''))).map(([, msg]) => msg.toLowerCase());
  const bytesSenha = (s) => new TextEncoder().encode(String(s || '')).length;
  const senhaValida = (s) => faltando(s).length === 0 && bytesSenha(s) <= 72;
  // Mensagem pronta para mostrar ao usuário (ou '' se a senha está boa)
  const erroSenha = (s) => (bytesSenha(s) > 72 ? 'A senha pode ter no máximo 72 bytes (acentos e emojis ocupam mais espaço).'
    : faltando(s).length ? `A senha precisa ter: ${faltando(s).join(', ')}.` : '');

  // Campo de senha com botão de mostrar/esconder. regras:true mostra a lista que vai ficando verde.
  function campoSenha({ name, label, id, placeholder = '', regras = false, autocomplete = 'current-password' }) {
    return `<div class="form-group">
      <label class="form-label"${id ? ` for="${esc(id)}"` : ''}>${esc(label)}</label>
      <div class="jl-senha">
        <input class="form-input" type="password" name="${esc(name)}"${id ? ` id="${esc(id)}"` : ''} required maxlength="72" placeholder="${esc(placeholder)}" autocomplete="${autocomplete}" ${regras ? 'data-senha-regras' : ''}>
        <button type="button" class="jl-olho" onclick="JL.senha.alternar(this)" aria-label="Mostrar senha" title="Mostrar senha"><i class="fa-regular fa-eye"></i></button>
      </div>
      ${regras ? `<ul class="jl-regras">${REGRAS.map(([, msg], i) => `<li data-regra="${i}"><i class="fa-solid fa-circle-xmark"></i> ${msg}</li>`).join('')}</ul>` : ''}
    </div>`;
  }

  function alternar(botao) {
    const input = botao.parentElement.querySelector('input');
    const mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    botao.innerHTML = `<i class="fa-regular ${mostrar ? 'fa-eye-slash' : 'fa-eye'}"></i>`;
    botao.setAttribute('aria-label', mostrar ? 'Esconder senha' : 'Mostrar senha');
  }

  function atualizarRegras(input) {
    const lista = input.closest('.form-group').querySelector('.jl-regras');
    if (!lista) return;
    REGRAS.forEach(([ok], i) => {
      const li = lista.querySelector(`[data-regra="${i}"]`);
      const passou = ok(input.value);
      li.classList.toggle('ok', passou);
      li.querySelector('i').className = `fa-solid ${passou ? 'fa-circle-check' : 'fa-circle-xmark'}`;
    });
  }

  // ============================ CEP ============================
  const CORREIOS = 'https://buscacepinter.correios.com.br/app/endereco/index.php';
  const naoSeiCep = () => `<a class="jl-nao-sei-cep" href="${CORREIOS}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-magnifying-glass-location"></i> Não sei meu CEP</a>`;

  // Procura no ViaCEP; se ele estiver fora do ar, tenta a BrasilAPI. Devolve null se o CEP não existe.
  async function buscarCep(cep) {
    const n = digitos(cep);
    if (n.length !== 8) return null;
    const pegar = async (url) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      try { const r = await fetch(url, { signal: ctrl.signal }); return r.ok || r.status === 404 ? { status: r.status, json: await r.json().catch(() => ({})) } : null; }
      finally { clearTimeout(t); }
    };
    try {
      const v = await pegar(`https://viacep.com.br/ws/${n}/json/`);
      if (v && v.status === 200) return v.json.erro ? null : { rua: v.json.logradouro, bairro: v.json.bairro, cidade: v.json.localidade, uf: v.json.uf };
    } catch (e) { /* tenta a outra */ }
    const b = await pegar(`https://brasilapi.com.br/api/cep/v1/${n}`);
    if (!b) throw new Error('fora do ar');
    return b.status === 200 ? { rua: b.json.street, bairro: b.json.neighborhood, cidade: b.json.city, uf: b.json.state } : null;
  }

  // O endereço também pode ser preenchido à mão, sem consultar serviços externos.
  // alvos = nomes dos campos do MESMO formulário que serão preenchidos: {rua, bairro, cidade, uf, foco}
  function campoCep({ name = 'cep', label = 'CEP', value = '', required = false, alvos = {} }) {
    const dados = Object.entries(alvos).map(([k, v]) => `data-cep-${k}="${esc(v)}"`).join(' ');
    return `<div class="form-group">
      <div class="jl-label-linha"><label class="form-label">${esc(label)}${required ? ' *' : ''}</label>${naoSeiCep()}</div>
      <input class="form-input" name="${esc(name)}" value="${esc(value)}" inputmode="numeric" maxlength="9" placeholder="00000-000" autocomplete="postal-code"
        data-mascara="cep" data-cep ${dados} ${required ? 'required pattern="\\d{5}-?\\d{3}" title="CEP com 8 números"' : ''}>
      <button type="button" class="jl-nao-sei-cep" data-consultar-cep>Buscar endereço pelo CEP</button>
      <small>Ao buscar, o CEP é enviado ao ViaCEP e, se necessário, à BrasilAPI. Você também pode preencher o endereço à mão.</small>
      <div class="jl-cep-status" aria-live="polite"></div>
    </div>`;
  }

  async function consultarEndereco(input) {
    const n = digitos(input.value);
    const status = input.parentElement.querySelector('.jl-cep-status');
    const msg = (t, tipo = '') => { if (status) { status.textContent = t; status.className = 'jl-cep-status ' + tipo; } };
    if (n.length !== 8) { msg('Informe os oito números do CEP.', 'erro'); input.focus(); return; }
    if (input.dataset.ultimo === n) return;
    input.dataset.ultimo = n;
    msg('Buscando endereço...');
    try {
      const end = await buscarCep(n);
      if (digitos(input.value) !== n) return; // a pessoa já mudou o CEP
      if (!end) { msg('CEP não encontrado. Confira ou preencha o endereço à mão.', 'erro'); return; }
      const form = input.form;
      const por = (chave) => input.dataset['cep' + chave[0].toUpperCase() + chave.slice(1)];
      const preencher = (chave, valor) => {
        const nome = por(chave);
        const campo = nome && form && form.elements.namedItem(nome);
        if (campo && valor) { campo.value = valor; campo.dispatchEvent(new Event('change', { bubbles: true })); }
      };
      preencher('rua', end.rua); preencher('bairro', end.bairro); preencher('cidade', end.cidade); preencher('uf', end.uf);
      msg(`${[end.rua, end.bairro].filter(Boolean).join(', ') || end.cidade} — ${end.cidade}/${end.uf}`, 'ok');
      const foco = por('foco') && form && form.elements.namedItem(por('foco'));
      if (foco) foco.focus();
    } catch (e) {
      msg('Não foi possível buscar o CEP agora. Preencha o endereço à mão.', 'erro');
      input.dataset.ultimo = '';
    }
  }

  // ============================ MÁSCARAS ============================
  const MASCARAS = {
    cep: (v) => digitos(v).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2'),
    telefone: (v) => {
      const d = digitos(v).slice(0, 11);
      if (d.length <= 2) return d.length ? `(${d}` : '';
      if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
      if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
      return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    },
    // CPF (11 números) ou CNPJ (14 números)
    documento: (v) => {
      const d = digitos(v).slice(0, 14);
      if (d.length <= 11) return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
      return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
    },
  };

  // Um único "ouvinte" para a página toda: funciona também nos formulários desenhados depois
  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (!(el instanceof HTMLInputElement)) return;
    const m = MASCARAS[el.dataset.mascara];
    if (m) {
      const novo = m(el.value);
      if (novo !== el.value) el.value = novo;
    }
    if (el.hasAttribute('data-senha-regras')) atualizarRegras(el);
    if (el.hasAttribute('data-cep')) {
      el.dataset.ultimo = '';
      el.parentElement.querySelector('.jl-cep-status').textContent = '';
    }
  });

  document.addEventListener('click', (ev) => {
    const botao = ev.target.closest('[data-consultar-cep]');
    if (botao) consultarEndereco(botao.parentElement.querySelector('[data-cep]'));
  });

  global.JL = {
    esc,
    auth: { tela: telaAuth, cartao: cartaoAuth, souLojista },
    senha: { campo: campoSenha, alternar, valida: senhaValida, erro: erroSenha },
    cep: { campo: campoCep, buscar: buscarCep, naoSei: naoSeiCep, CORREIOS },
    mascara: MASCARAS,
  };
})(window);
