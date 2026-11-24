/* ==========================================================================
   PAINEL ADMIN — ligado à API.
   Organização deste arquivo:
     1) utilidades e acesso à API      5) páginas (uma função por tela)
     2) entrada (login / criar loja)   6) navegação (#/pagina) e guardas
     3) componentes de tabela/form
     4) exportar tabelas (CSV)
   Tela de login, regras de senha, CEP e máscaras vêm de assets/comum/comum.js (JL).
   ========================================================================== */
const Admin = (() => {
  const gestao=Number(new URLSearchParams(location.search).get('gestao'))||0;
  const armazenamento=gestao?sessionStorage:localStorage;
  const TOKEN = gestao?'jl_supremo_token':'jl_token', LOJA = gestao?'jl_gestao_loja_'+gestao:'jl_loja', USER = gestao?'jl_gestao_usuario_'+gestao:'jl_user';
  const cabecalhos=()=>({Authorization:'Bearer '+armazenamento.getItem(TOKEN),...((gestao || loja?.id)?{'X-JoinLoja-Loja':String(gestao || loja.id)}:{})});
  const view = document.getElementById('view');
  const lerJSON = (k) => { try { return JSON.parse(armazenamento.getItem(k) || 'null'); } catch { return null; } };
  let loja = lerJSON(LOJA);
  let user = lerJSON(USER);

  // ============================ 1) UTILIDADES ============================
  const esc = (s = '') => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataBR = (d) => new Date(d).toLocaleDateString('pt-BR');
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const campo = (form, nome) => form.elements.namedItem(nome);
  const valor = (form, nome) => campo(form, nome).value;

  function showToast(msg, erro = false) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.toggle('erro', !!erro);
    t.classList.add('show');
    clearTimeout(showToast.t);
    showToast.t = setTimeout(() => t.classList.remove('show'), 3000);
  }
  const erroToast = (e) => showToast(e.message === 'Failed to fetch' ? 'Sem conexão com o servidor.' : e.message, true);

  async function api(metodo, caminho, corpo) {
    let res;
    try {
      res = await fetch('/api/painel' + caminho, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', ...cabecalhos() },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch { throw new Error('Sem conexão com o servidor. O "npm run dev" está rodando?'); }
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) { sair(); throw new Error('Sessão expirada. Entre novamente.'); }
    if (!res.ok) throw new Error(json.error || 'Algo deu errado.');
    return json;
  }

  // Desabilita o botão de salvar enquanto o servidor responde (evita pedido em dobro)
  const formulariosEnviando = new WeakSet();
  async function comBotao(form, fn) {
    if (formulariosEnviando.has(form)) return;
    formulariosEnviando.add(form);
    const botao = form.querySelector('button[type="submit"]');
    if (botao) botao.disabled = true;
    try { await fn(); } catch (e) { erroToast(e); } finally { formulariosEnviando.delete(form); if (botao && botao.isConnected) botao.disabled = false; }
  }

  // ============================ 2) ENTRADA ============================
  // Mesmo visual da tela de login da vitrine (JL.auth). Um único login do lojista.
  const authScreen = document.getElementById('auth-screen');
  let modoAuth = new URLSearchParams(location.search).get('cadastro') === '1' ? 'criar' : 'entrar';
  let cadastroAberto = true;
  let reservaHoras = 72;

  function desenharAuth() {
    if (location.hash.startsWith('#/validar-conta')) { authScreen.innerHTML = JL.conta.telaLink(); return; }
    if (location.hash === '#/recuperar-senha' || location.hash === '#/confirmar-cadastro') {
      authScreen.innerHTML = JL.conta.solicitacao(location.hash === '#/recuperar-senha' ? 'recuperar' : 'confirmar');
      return;
    }
    const entrarModo = modoAuth === 'entrar';
    const titulo = entrarModo ? 'Bem-vindo de volta!' : 'Crie sua loja';
    const sub = entrarModo ? 'Entre para gerenciar sua loja.' : 'Sua loja online fica pronta na hora.';
    const corpo = entrarModo ? `
      <form id="form-entrar" onsubmit="Admin.entrar(event)" novalidate>
        <div class="jl-auth-erro" id="auth-error" role="alert"></div>
        <div class="form-group"><label class="form-label">E-mail</label><input class="form-input" type="email" name="email" required placeholder="seu@email.com" autocomplete="email"></div>
        ${JL.senha.campo({ name: 'senha', label: 'Senha', placeholder: 'Sua senha' })}
        <div class="jl-auth-troca" style="margin-top: -8px; margin-bottom: 16px;"><a href="#/recuperar-senha">Esqueci minha senha</a></div>
        <div class="jl-auth-troca"><a href="#/confirmar-cadastro">Reenviar confirmação de cadastro</a></div>
        <button class="jl-auth-btn" type="submit">Entrar</button>
      </form>
      ${cadastroAberto ? '<div class="jl-auth-troca">Ainda não tem loja? <button type="button" onclick="Admin.abaAuth(\'criar\')">Criar minha loja</button></div>' : ''}`
      : `
      <form id="form-criar" onsubmit="Admin.criarLoja(event)" novalidate>
        <div class="jl-auth-erro" id="auth-error" role="alert"></div>
        <div class="form-group"><label class="form-label">Nome da loja</label><input class="form-input" name="nomeLoja" required maxlength="120" placeholder="Ex.: Café da Ponte"></div>
        <div class="form-group"><label class="form-label">E-mail</label><input class="form-input" type="email" name="email" required maxlength="160" placeholder="seu@email.com" autocomplete="email"></div>
        ${JL.senha.campo({ name: 'senha', label: 'Senha', placeholder: 'Crie uma senha forte', regras: true, autocomplete: 'new-password' })}
        ${JL.senha.campo({ name: 'senha2', label: 'Confirme a senha', placeholder: 'Repita a senha', autocomplete: 'new-password' })}
        <button class="jl-auth-btn" type="submit">Criar minha loja</button>
      </form>
      <div class="jl-auth-troca">Já tem uma loja? <button type="button" onclick="Admin.abaAuth('entrar')">Entrar</button></div>`;
    authScreen.innerHTML = JL.auth.tela({
      telaCheia: true, marca: 'JOINLOJA', marcaSub: 'Painel do lojista',
      titulo,
      sub,
      corpo,
      rodape: `<div class="jl-auth-separador">ou</div>
        ${JL.auth.cartao('index.html#parceiros', 'fa-bag-shopping', 'Sou cliente', 'Quero comprar nas lojas parceiras da JoinLoja')}
        <a class="jl-auth-voltar" href="index.html">← Voltar ao início</a>`,
    });
  }

  function abaAuth(aba) {
    if (aba === 'criar' && cadastroAberto) modoAuth = 'criar';
    else modoAuth = 'entrar';
    desenharAuth();
    const primeiro = authScreen.querySelector('input');
    if (primeiro) primeiro.focus();
  }

  function erroAuth(msg) {
    const e = document.getElementById('auth-error');
    if (!e) return;
    e.textContent = msg;
    e.classList.toggle('show', !!msg);
  }

  async function enviarAuth(form, caminho, corpo) {
    const botao = form.querySelector('button[type="submit"]');
    const texto = botao.textContent;
    botao.disabled = true; botao.textContent = 'Aguarde...'; erroAuth('');
    try {
      const res = await fetch('/api/auth/' + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(dados.error || 'Não foi possível continuar.');
      if(dados.tipo==='supremo'){sessionStorage.setItem('jl_supremo_token',dados.token);location.href='supremo.html';return;}
      if (dados.requerConfirmacao) { JL.conta.abrirCodigo(corpo.email,'confirmar',dados.message);return; }
      localStorage.setItem(TOKEN, dados.token);
      localStorage.setItem(LOJA, JSON.stringify(dados.loja));
      localStorage.setItem(USER, JSON.stringify(dados.lojista));
      loja = dados.loja; user = dados.lojista;
      // Continua na tela que a pessoa tentou abrir (se ela existir); senão, a página inicial
      if (caminho === 'registro' || !rotaValida(location.hash)) history.replaceState(null, '', '#/home');
      iniciarApp();
    } catch (e) {
      erroAuth(e.message === 'Failed to fetch' ? 'Sem conexão com o servidor. O "npm run dev" está rodando?' : e.message);
      botao.disabled = false; botao.textContent = texto;
    }
  }

  const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

  function entrar(ev) {
    ev.preventDefault();
    const f = ev.target;
    const email = valor(f, 'email').trim();
    if (!emailOk(email)) return erroAuth('Informe um e-mail válido.');
    if (!valor(f, 'senha')) return erroAuth('Informe sua senha.');
    enviarAuth(f, 'login', { email, senha: valor(f, 'senha') });
  }

  function criarLoja(ev) {
    ev.preventDefault();
    const f = ev.target;
    const nomeLoja = valor(f, 'nomeLoja').trim(), email = valor(f, 'email').trim(), senha = valor(f, 'senha');
    if (nomeLoja.length < 2) return erroAuth('Informe o nome da sua loja.');
    if (!emailOk(email)) return erroAuth('Informe um e-mail válido.');
    if (!JL.senha.valida(senha)) return erroAuth(JL.senha.erro(senha));
    if (senha !== valor(f, 'senha2')) return erroAuth('As senhas não coincidem.');
    enviarAuth(f, 'registro', { nomeLoja, email, senha });
  }

  function sair() {
    if(gestao){location.href='supremo.html';return;}
    [TOKEN, LOJA, USER].forEach((k) => localStorage.removeItem(k));
    loja = null; user = null;
    modoAuth = 'entrar';
    desenharAuth();
    authScreen.classList.add('show');
    view.innerHTML = '';
  }

  // ============================ 3) COMPONENTES ============================
  const vazio = (icone, msg) => `<div class="table-empty"><i class="fas ${icone}"></i>${msg}</div>`;
  const tituloPagina = (icone, texto) => `<div class="page-title"><i class="fas ${icone}"></i> ${texto}</div>`;

  const STATUS = {
    novo: ['Novo', 'badge-info'], pago: ['Pago', 'badge-success'], enviado: ['Em trânsito', 'badge-warning'],
    entregue: ['Entregue', 'badge-success'], cancelado: ['Cancelado', 'badge-danger'],
  };
  const badgeStatus = (s) => `<span class="badge ${(STATUS[s] || ['', 'badge-muted'])[1]}">${esc((STATUS[s] || [s])[0])}</span>`;

  // Nomes bonitos das opções do pedido (as chaves são as mesmas do backend/src/constantes.js)
  const CANAIS = {
    loja_virtual: 'Loja virtual', whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook',
    loja_fisica: 'Loja física', telefone: 'Telefone', marketplace: 'Marketplace', outro: 'Outro',
  };
  const PAGAMENTOS = {
    pix: 'PIX', cartao: 'Cartão de crédito', debito: 'Cartão de débito', dinheiro: 'Dinheiro',
    boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outro',
  };
  const ENTREGAS = {
    retirada: 'Retirada na loja', entrega_propria: 'Entrega própria / motoboy', correios: 'Correios',
    transportadora: 'Transportadora', entrega: 'Entrega (frete da loja)',
  };
  const nome = (mapa, chave) => mapa[chave] || chave || '—';
  const opcoes = (mapa, atual) => Object.entries(mapa).map(([v, n]) => `<option value="${v}" ${v === atual ? 'selected' : ''}>${esc(n)}</option>`).join('');

  // Ícones oferecidos no select (usados quando o produto/categoria não tem foto)
  const ICONES = {
    'Geral': [['fa-box', 'Caixa (geral)'], ['fa-bag-shopping', 'Sacola'], ['fa-gift', 'Presente'], ['fa-tag', 'Etiqueta'], ['fa-store', 'Loja']],
    'Moda e acessórios': [['fa-shirt', 'Roupa'], ['fa-shoe-prints', 'Calçado'], ['fa-glasses', 'Óculos'], ['fa-gem', 'Joia'], ['fa-clock', 'Relógio']],
    'Eletrônicos': [['fa-mobile-screen-button', 'Celular'], ['fa-tablet-screen-button', 'Tablet'], ['fa-laptop', 'Notebook'], ['fa-desktop', 'Computador'], ['fa-tv', 'TV'], ['fa-headphones', 'Fone de ouvido'], ['fa-camera', 'Câmera'], ['fa-computer-mouse', 'Mouse'], ['fa-keyboard', 'Teclado']],
    'Casa': [['fa-couch', 'Sofá / móveis'], ['fa-bed', 'Cama'], ['fa-kitchen-set', 'Cozinha'], ['fa-blender', 'Eletrodoméstico'], ['fa-fire-burner', 'Fogão'], ['fa-jar', 'Pote / conserva']],
    'Alimentos e bebidas': [['fa-bread-slice', 'Pão'], ['fa-cake-candles', 'Bolo / cuca'], ['fa-cookie', 'Biscoito'], ['fa-ice-cream', 'Sorvete'], ['fa-pizza-slice', 'Pizza'], ['fa-burger', 'Lanche'], ['fa-cheese', 'Queijo'], ['fa-bacon', 'Embutidos'], ['fa-apple-whole', 'Fruta'], ['fa-carrot', 'Hortifruti'], ['fa-mug-hot', 'Café'], ['fa-beer-mug-empty', 'Cerveja / chope'], ['fa-wine-bottle', 'Vinho'], ['fa-bottle-water', 'Bebida']],
    'Beleza': [['fa-spray-can-sparkles', 'Perfume'], ['fa-palette', 'Maquiagem'], ['fa-scissors', 'Cabelo']],
    'Lazer e outros': [['fa-book', 'Livro'], ['fa-guitar', 'Instrumento musical'], ['fa-puzzle-piece', 'Brinquedo'], ['fa-baby', 'Bebê'], ['fa-child-reaching', 'Infantil'], ['fa-dumbbell', 'Esporte'], ['fa-bicycle', 'Bicicleta'], ['fa-car', 'Automotivo'], ['fa-screwdriver-wrench', 'Ferramentas'], ['fa-hammer', 'Construção'], ['fa-seedling', 'Plantas'], ['fa-paw', 'Pet']],
  };
  const TODOS_ICONES = Object.values(ICONES).flat().map((i) => i[0]);

  // <select> de ícones + quadradinho que mostra o escolhido
  function selectIcone(nome, atual, extraOnchange = '') {
    const legado = atual && !TODOS_ICONES.includes(atual) ? `<option value="${esc(atual)}" selected>Outro (${esc(atual)})</option>` : '';
    return `<div class="icon-select">
      <select class="form-input form-select" name="${nome}" onchange="Admin.mudouIcone(this);${extraOnchange}">
        ${legado}${Object.entries(ICONES).map(([grupo, itens]) => `<optgroup label="${grupo}">${itens.map(([v, n]) => `<option value="${v}" ${v === atual ? 'selected' : ''}>${n}</option>`).join('')}</optgroup>`).join('')}
      </select>
      <div class="icon-preview"><i class="fas ${esc(atual || 'fa-box')}"></i></div></div>`;
  }
  function mudouIcone(select) {
    const i = select.parentElement.querySelector('.icon-preview i');
    if (i) i.className = 'fas ' + select.value;
    atualizarPreview('imagem_url');
  }

  // ---------- envio de imagem por ARQUIVO ----------
  const TIPOS_IMAGEM = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  const TIPOS_FAVICON = [...TIPOS_IMAGEM, 'image/x-icon', 'image/vnd.microsoft.icon'];
  const MAX_MB = 3;

  // Manda UM arquivo para o servidor e devolve o endereço dele (/uploads/...)
  async function subirArquivo(arquivo, tipos = TIPOS_IMAGEM) {
    if (!tipos.includes(arquivo.type) && !(tipos === TIPOS_FAVICON && /\.ico$/i.test(arquivo.name))) {
      throw new Error(`"${arquivo.name}": formato não aceito. Use JPG, PNG, WEBP ou GIF${tipos === TIPOS_FAVICON ? ' (ou ICO)' : ''}.`);
    }
    if (arquivo.size > MAX_MB * 1024 * 1024) throw new Error(`"${arquivo.name}" passa de ${MAX_MB} MB. Escolha uma imagem menor.`);
    const corpo = new FormData();
    corpo.append('arquivo', arquivo);
    let res;
    try { res = await fetch('/api/painel/upload', { method: 'POST', headers: cabecalhos(), body: corpo }); }
    catch { throw new Error('Sem conexão com o servidor.'); }
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) { sair(); throw new Error('Sessão expirada. Entre novamente.'); }
    if (!res.ok) throw new Error(json.error || 'Não foi possível enviar a imagem.');
    return json.url;
  }

  // Uploader de UMA imagem (logo, favicon, foto da categoria). O endereço fica num <input hidden name="campo">.
  function uploaderHTML(campo, urlAtual, dica, opts = {}) {
    const accept = opts.favicon ? 'image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico' : 'image/png,image/jpeg,image/webp,image/gif';
    return `<div class="uploader">
      <div class="uploader-preview ${opts.pequeno ? 'pequeno' : ''}" id="prev-${campo}"></div>
      <div class="uploader-actions">
        <input type="hidden" name="${campo}" value="${esc(urlAtual || '')}">
        <input type="file" id="file-${campo}" accept="${accept}" onchange="Admin.enviarImagem(this,'${campo}',${opts.favicon ? 'true' : 'false'})">
        <div class="uploader-botoes">
          <button type="button" class="btn btn-outline btn-sm" id="btn-${campo}" onclick="document.getElementById('file-${campo}').click()"><i class="fas fa-upload"></i> <span>${urlAtual ? 'Trocar imagem' : 'Escolher imagem'}</span></button>
          <button type="button" class="btn btn-ghost btn-sm" id="rm-${campo}" ${urlAtual ? '' : 'style="display:none"'} onclick="Admin.removerImagem('${campo}')"><i class="fas fa-trash"></i> Remover</button>
        </div>
        <span class="uploader-hint">${dica || `JPG, PNG, WEBP ou GIF · até ${MAX_MB} MB`}</span>
      </div></div>`;
  }

  // Desenha a miniatura: a foto, ou (nos produtos/categorias) o ícone escolhido, ou um quadrinho genérico
  function atualizarPreview(campo) {
    const box = document.getElementById('prev-' + campo);
    if (!box) return;
    const form = box.closest('form');
    const url = form.elements.namedItem(campo).value;
    if (url) { box.innerHTML = `<img src="${esc(url)}" alt="">`; box.style.background = ''; box.style.color = ''; return; }
    const icone = form.elements.namedItem('icone');
    const cor = form.elements.namedItem('cor');
    box.innerHTML = `<i class="fas ${esc(icone ? icone.value : 'fa-image')}"></i>`;
    box.style.background = icone ? (cor && cor.value) || 'var(--primary)' : '';
    box.style.color = icone ? '#fff' : '';
  }

  // Coloca (ou tira) a imagem de um uploader e acerta os botões
  function definirImagem(campo, url) {
    const box = document.getElementById('prev-' + campo);
    if (!box) return;
    box.closest('form').elements.namedItem(campo).value = url || '';
    document.getElementById('rm-' + campo).style.display = url ? '' : 'none';
    document.querySelector(`#btn-${campo} span`).textContent = url ? 'Trocar imagem' : 'Escolher imagem';
    atualizarPreview(campo);
  }

  async function enviarImagem(input, campo, favicon) {
    const arquivo = input.files[0];
    if (!arquivo) return;
    const botao = document.getElementById('btn-' + campo);
    const rotulo = botao.querySelector('span');
    const textoAntes = rotulo.textContent;
    botao.disabled = true; rotulo.textContent = 'Enviando...';
    try {
      definirImagem(campo, await subirArquivo(arquivo, favicon ? TIPOS_FAVICON : TIPOS_IMAGEM));
      showToast('Imagem enviada! Clique em Salvar para concluir.');
    } catch (e) {
      rotulo.textContent = textoAntes;
      erroToast(e);
    } finally {
      botao.disabled = false; input.value = '';
    }
  }

  const removerImagem = (campo) => definirImagem(campo, '');

  // ---------- galeria de várias fotos (produto) ----------
  const MAX_FOTOS = 8;
  let galeria = [];

  function desenharGaleria() {
    const box = document.getElementById('galeria');
    if (!box) return;
    box.innerHTML = galeria.map((url, i) => `
      <div class="galeria-item ${i === 0 ? 'principal' : ''}">
        <img src="${esc(url)}" alt="Foto ${i + 1}">
        ${i === 0 ? '<span class="galeria-selo">Principal</span>' : ''}
        <div class="galeria-acoes">
          <button type="button" title="Mover para a esquerda" ${i === 0 ? 'disabled' : ''} onclick="Admin.moverFoto(${i},-1)"><i class="fas fa-arrow-left"></i></button>
          ${i === 0 ? '' : `<button type="button" title="Usar como principal" onclick="Admin.fotoPrincipal(${i})"><i class="fas fa-star"></i></button>`}
          <button type="button" title="Mover para a direita" ${i === galeria.length - 1 ? 'disabled' : ''} onclick="Admin.moverFoto(${i},1)"><i class="fas fa-arrow-right"></i></button>
          <button type="button" class="del" title="Remover foto" onclick="Admin.removerFoto(${i})"><i class="fas fa-trash"></i></button>
        </div>
      </div>`).join('') + (galeria.length < MAX_FOTOS ? `
      <button type="button" class="galeria-add" id="galeria-add" onclick="document.getElementById('file-galeria').click()">
        <i class="fas fa-plus"></i><span>Adicionar fotos</span><small>${galeria.length}/${MAX_FOTOS}</small>
      </button>` : '');
    atualizarFotosCaracteristicas();
    desenharVariantes();
  }

  async function enviarFotos(input) {
    const arquivos = [...input.files];
    input.value = '';
    if (!arquivos.length) return;
    const cabem = MAX_FOTOS - galeria.length;
    if (arquivos.length > cabem) showToast(`Só cabem mais ${cabem} foto(s) — as demais foram ignoradas.`, true);
    const botao = document.getElementById('galeria-add');
    let enviadas = 0;
    for (const [i, arquivo] of arquivos.slice(0, cabem).entries()) {
      if (botao) botao.querySelector('span').textContent = `Enviando ${i + 1}/${Math.min(arquivos.length, cabem)}...`;
      try { galeria.push(await subirArquivo(arquivo)); enviadas++; } catch (e) { erroToast(e); }
    }
    desenharGaleria();
    if (enviadas) showToast(`${enviadas} foto(s) enviada(s). Clique em Salvar para concluir.`);
  }
  function moverFoto(i, d) {
    const j = i + d;
    if (j < 0 || j >= galeria.length) return;
    [galeria[i], galeria[j]] = [galeria[j], galeria[i]];
    desenharGaleria();
  }
  function fotoPrincipal(i) { galeria.unshift(...galeria.splice(i, 1)); desenharGaleria(); }
  function removerFoto(i) { galeria.splice(i, 1); desenharGaleria(); }

  const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

  // Mostra só as linhas que contêm o texto digitado na busca (sem ir ao servidor)
  function filtrarLinhas(input) {
    const termo = input.value.toLowerCase();
    input.closest('.table-wrap').querySelectorAll('tbody tr[data-i]').forEach((tr) => {
      tr.style.display = tr.textContent.toLowerCase().includes(termo) ? '' : 'none';
    });
  }
  const buscaHTML = (placeholder) => `<div class="search-input"><i class="fas fa-search"></i><input type="search" placeholder="${placeholder}" aria-label="${placeholder}" oninput="Admin.filtrarLinhas(this)"></div>`;

  // ============================ 4) EXPORTAR TABELAS ============================
  // Cada tela "registra" os dados da sua tabela (colunas + linhas) e ganha um botão Exportar.
  // O arquivo sai em CSV com ";" e acentos corretos — abre direto no Excel / Google Planilhas.
  // Se a busca estiver filtrando a tabela, exporta só o que está aparecendo.
  const tabelas = {};
  function registrarTabela(chave, arquivo, colunas, linhas) { tabelas[chave] = { arquivo, colunas, linhas }; }
  const botaoExportar = (chave) => `<button class="btn btn-outline" onclick="Admin.exportar('${chave}')" title="Baixar planilha (CSV para Excel)"><i class="fas fa-file-export"></i> <span>Exportar</span></button>`;
  const num = (v) => Number(v || 0).toFixed(2).replace('.', ',');

  function celulaCSV(v) {
    let t = String(v ?? '');
    // Proteção: texto que começa com = + - @ viraria fórmula no Excel (pode executar coisas)
    if ((/^[\t\r\n]/.test(t) || /^[=+\-@]/.test(t.trimStart())) && !/^-?\d+(,\d+)?$/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  }

  function exportar(chave) {
    const t = tabelas[chave];
    if (!t) return;
    const corpo = document.querySelector(`table[data-tabela="${chave}"] tbody`);
    let indices = t.linhas.map((_, i) => i);
    if (corpo) indices = [...corpo.querySelectorAll('tr[data-i]')].filter((tr) => tr.style.display !== 'none').map((tr) => Number(tr.dataset.i));
    if (!indices.length) return showToast('Não há linhas para exportar.', true);
    const csv = '﻿' + [t.colunas, ...indices.map((i) => t.linhas[i])].map((l) => l.map(celulaCSV).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${t.arquivo}-${(loja && loja.slug) || 'loja'}-${hojeISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast(`${indices.length} linha(s) exportada(s).`);
  }

  // ============================ 5) PÁGINAS ============================
  const PAGINAS = {
    'home': { titulo: 'Página Inicial', render: paginaHome },
    'dashboard': { titulo: 'Visão geral', render: paginaDashboard },
    'produtos': { titulo: 'Cadastro de Produtos', render: paginaProdutos },
    'novo-produto': { titulo: 'Cadastro de Produtos', render: paginaFormProduto, aba: 'produtos', lista: 'produtos' },
    'categorias': { titulo: 'Categorias', render: paginaCategorias },
    'fornecedores': { titulo: 'Cadastro de Fornecedores', render: paginaFornecedores },
    'novo-fornecedor': { titulo: 'Cadastro de Fornecedores', render: paginaFormFornecedor, aba: 'fornecedores', lista: 'fornecedores' },
    'clientes': { titulo: 'Clientes', render: paginaClientes },
    'pedidos': { titulo: 'Pedidos', render: paginaPedidos },
    'novo-pedido': { titulo: 'Pedidos', render: paginaNovoPedido, aba: 'pedidos' },
    'minhaloja': { titulo: 'Minha loja', render: paginaMinhaLoja },
    'configuracoes': { titulo: 'Configurações', render: paginaConfiguracoes },
  };

  // ---------- Página inicial ----------
  async function paginaHome() {
    view.innerHTML = `
      <section class="admin-welcome" aria-labelledby="boas-vindas-titulo">
        <div><p class="admin-eyebrow">SEU ESPAÇO PARA FAZER ACONTECER</p><h1 id="boas-vindas-titulo">Bem-vindo(a), ${esc(user.nome)}.</h1><p>Um lugar para cuidar da sua loja, organizar as ideias e preparar a próxima venda.</p></div>
        <a class="btn btn-primary" href="loja.html?loja=${encodeURIComponent(loja.slug)}" target="_blank" rel="noopener">Ver minha vitrine <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i></a>
      </section>
      <div class="admin-shortcut-heading"><h2>O que vamos fazer hoje?</h2><span>Os atalhos para o seu dia a dia.</span></div>
      <div class="home-grid">
        <a class="home-card" href="#/dashboard"><span class="home-card-symbol"><i class="fas fa-chart-line" aria-hidden="true"></i></span><h3>Seu negócio em números</h3><p>Veja vendas, pedidos, clientes e produtos para acompanhar o movimento da loja.</p><span class="home-card-link">Abrir visão geral ↗</span></a>
        <a class="home-card" href="#/produtos"><span class="home-card-symbol"><i class="fas fa-box-open" aria-hidden="true"></i></span><h3>Prepare os próximos achados</h3><p>Cuide das fotos, dos preços e do estoque dos produtos da sua vitrine.</p><span class="home-card-link">Gerenciar produtos ↗</span></a>
        <a class="home-card" href="#/pedidos"><span class="home-card-symbol"><i class="fas fa-bag-shopping" aria-hidden="true"></i></span><h3>Cada pedido importa</h3><p>Acompanhe as compras, atualize os status e registre vendas feitas fora do site.</p><span class="home-card-link">Acompanhar pedidos ↗</span></a>
        <a class="home-card" href="#/minhaloja"><span class="home-card-symbol"><i class="fas fa-palette" aria-hidden="true"></i></span><h3>Uma loja com a sua cara</h3><p>Personalize logo, cores, banners, informações de entrega e pagamentos.</p><span class="home-card-link">Personalizar minha loja ↗</span></a>
        <a class="home-card" href="#/categorias"><span class="home-card-symbol"><i class="fas fa-tags" aria-hidden="true"></i></span><h3>Um catálogo bem organizado</h3><p>Crie categorias e ajude seus clientes a encontrar o que procuram.</p><span class="home-card-link">Organizar categorias ↗</span></a>
        <a class="home-card" href="#/fornecedores"><span class="home-card-symbol"><i class="fas fa-truck" aria-hidden="true"></i></span><h3>Suas conexões de negócio</h3><p>Mantenha contatos e informações de fornecedores sempre por perto.</p><span class="home-card-link">Ver fornecedores ↗</span></a>
      </div>
      <p class="admin-home-note"><i class="fas fa-circle-check" aria-hidden="true"></i> Sua loja tem seu próprio endereço. Compartilhe a vitrine com os clientes e acompanhe os pedidos por aqui.</p>`;
  }

  // ---------- Dashboard ----------
  const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  function graficoVendas(vendasMensais) {
    const mapa = Object.fromEntries(vendasMensais.map((v) => [v.mes, v.total]));
    const agora = new Date();
    const pontos = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1);
      const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      pontos.push({ rotulo: MESES[d.getMonth()], total: Number(mapa[chave] || 0) });
    }
    const max = Math.max(...pontos.map((p) => p.total), 1);
    const xs = pontos.map((_, i) => 25 + i * 50);
    const ys = pontos.map((p) => 95 - (p.total / max) * 75);
    return `<svg viewBox="0 0 300 130" style="width:100%;height:100%;" role="img" aria-label="Vendas dos últimos 6 meses">
      <polyline points="${xs.map((x, i) => `${x},${ys[i]}`).join(' ')}" fill="none" stroke="#087C59" stroke-width="2"/>
      ${xs.map((x, i) => `<circle cx="${x}" cy="${ys[i]}" r="3" fill="#0A7FD6"><title>${pontos[i].rotulo}: ${brl(pontos[i].total)}</title></circle>
        <text x="${x}" y="120" fill="#9CA3AF" font-size="9" text-anchor="middle">${pontos[i].rotulo}</text>`).join('')}
    </svg>`;
  }

  async function paginaDashboard() {
    const r = await api('GET', '/resumo');
    const link = location.origin + '/loja.html?loja=' + loja.slug;
    registrarTabela('mais-vendidos', 'mais-vendidos', ['ID', 'Produto', 'Preço', 'Vendas', 'Estoque', 'Status'],
      r.maisVendidos.map((p) => [p.id, p.nome, num(p.preco), p.vendidos, p.estoque, textoEstoque(p)]));
    registrarTabela('pedidos-recentes', 'pedidos-recentes', ['Código', 'Cliente', 'Total', 'Data', 'Status'],
      r.pedidosRecentes.map((p) => [p.codigo, p.nome_cliente, num(p.total), dataBR(p.criado_em), (STATUS[p.status] || [p.status])[0]]));
    view.innerHTML = `
      ${tituloPagina('fa-chart-line', 'Visão geral')}
      <div class="stat-grid">
        <div class="stat-card featured"><div class="stat-label">Receita Total</div><div class="stat-value">${brl(r.faturamento)}</div><div class="stat-change">pedidos não cancelados</div></div>
        <div class="stat-card"><div class="stat-label">Total de clientes</div><div class="stat-value">${r.clientes}</div><div class="stat-change">cadastrados na loja</div></div>
        <div class="stat-card"><div class="stat-label">Total de pedidos</div><div class="stat-value">${r.pedidos}</div><div class="stat-change">${r.pedidosNovos} novo(s) aguardando</div></div>
        <div class="stat-card"><div class="stat-label">Total de produtos</div><div class="stat-value">${r.produtos}</div><div class="stat-change ${r.estoqueBaixo ? 'down' : ''}">${r.estoqueBaixo ? r.estoqueBaixo + ' com estoque baixo' : 'estoque em dia'}</div></div>
      </div>

      <div class="dash-row">
        <div>
          <div class="promo-banner">
            <h3>Sua loja está no ar</h3>
            <p>Compartilhe o link com seus clientes e comece a receber pedidos. Cada pedido aparece aqui no painel.</p>
            <div class="link-box" style="background:rgba(255,255,255,.18);color:#fff;"><span>${esc(link)}</span></div>
            <a class="btn-white" href="loja.html?loja=${esc(loja.slug)}" target="_blank" rel="noopener">Abrir loja</a>
            <button onclick="Admin.copiar('${esc(link)}')">Copiar link</button>
          </div>
        </div>
        <div class="meta-card">
          <div class="meta-header"><span>Vendas dos últimos 6 meses</span></div>
          <div class="chart-placeholder chart-wrap" style="height:180px;">${graficoVendas(r.vendasMensais)}</div>
        </div>
      </div>

      <div class="table-wrap">
        <div class="table-header"><span class="table-title">Mais Vendidos</span><div class="table-actions">${r.maisVendidos.length ? botaoExportar('mais-vendidos') : ''}<a class="link-ver" href="#/produtos">Ver todos →</a></div></div>
        ${r.maisVendidos.length ? `<div class="table-scroll"><table data-tabela="mais-vendidos"><thead><tr><th>Produto</th><th>Preço</th><th>Vendas</th><th>Status</th></tr></thead><tbody>
          ${r.maisVendidos.map((p, i) => `<tr data-i="${i}"><td><div class="product-id">${String(p.id).padStart(6, '0')}</div><div class="product-name">${esc(p.nome)}</div></td><td>${brl(p.preco)}</td><td>${p.vendidos}</td><td>${badgeEstoque(p)}</td></tr>`).join('')}
        </tbody></table></div>` : vazio('fa-box-open', 'Cadastre produtos para ver os mais vendidos.')}
      </div>

      <div class="table-wrap" style="margin-top:24px;">
        <div class="table-header"><span class="table-title">Pedidos recentes</span><div class="table-actions">${r.pedidosRecentes.length ? botaoExportar('pedidos-recentes') : ''}<a class="link-ver" href="#/pedidos">Ver todos →</a></div></div>
        ${r.pedidosRecentes.length ? `<div class="table-scroll"><table data-tabela="pedidos-recentes"><thead><tr><th>#</th><th>Cliente</th><th>Total</th><th>Data</th><th>Status</th></tr></thead><tbody>
          ${r.pedidosRecentes.map((p, i) => `<tr data-i="${i}"><td>${esc(p.codigo)}</td><td>${esc(p.nome_cliente)}</td><td>${brl(p.total)}</td><td style="font-size:12px;">${dataBR(p.criado_em)}</td><td>${badgeStatus(p.status)}${p.alerta_pagamento ? `<div class="small-muted" role="alert">${esc(p.alerta_pagamento)}</div>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : vazio('fa-receipt', 'Nenhum pedido ainda. Compartilhe o link da sua loja!')}
      </div>`;
  }

  // Status do produto: calculado SOZINHO pelo estoque (zerou → Esgotado; repôs → Disponível).
  // "Oculto" é só quando o lojista escolhe esconder o produto da loja.
  function situacaoEstoque(estoque) {
    const n = Number(estoque);
    if (!(n > 0)) return ['Esgotado', 'badge-danger'];
    if (n <= 3) return ['Estoque baixo', 'badge-warning'];
    return ['Disponível', 'badge-success'];
  }
  function badgeEstoque(p) {
    const [txt, cls] = situacaoEstoque(p.estoque);
    return `<span class="badge ${cls}">${txt}</span>${p.ativo ? '' : ' <span class="badge badge-muted" title="Escondido da loja">Oculto</span>'}`;
  }
  const textoEstoque = (p) => situacaoEstoque(p.estoque)[0] + (p.ativo ? '' : ' (oculto)');

  // ---------- Produtos ----------
  let produtos = [];
  let categorias = [];
  let abaCategoria = 'todos';

  const idsDaCategoria = (catId) => [catId, ...categorias.filter((c) => c.parent_id === catId).map((c) => c.id)];
  const fotoPrincipalDe = (p) => (p.imagens && p.imagens[0]) || p.imagem_url;

  function linhasProdutos() {
    let lista = produtos.map((p, i) => [p, i]);
    if (abaCategoria !== 'todos') {
      const ids = idsDaCategoria(Number(abaCategoria));
      lista = lista.filter(([p]) => ids.includes(p.categoria_id));
    }
    if (!lista.length) return `<tr><td colspan="7">${vazio('fa-box-open', 'Nenhum produto aqui ainda.')}</td></tr>`;
    return lista.map(([p, i]) => `<tr data-i="${i}">
      <td><div class="row-flex"><div class="thumb">${fotoPrincipalDe(p) ? `<img src="${esc(fotoPrincipalDe(p))}" alt="">` : `<i class="fas ${esc(p.icone)}"></i>`}</div>
        <div><div class="product-id">${String(p.id).padStart(6, '0')}${p.imagens && p.imagens.length > 1 ? ` · <i class="fas fa-images"></i> ${p.imagens.length}` : ''}</div><div class="product-name">${esc(p.nome)}</div></div></div></td>
      <td>${brl(p.preco)}${p.preco_antigo ? `<div class="small-muted" style="text-decoration:line-through;">${brl(p.preco_antigo)}</div>` : ''}</td>
      <td style="font-size:12px;">${esc(resumoOpcoes(p))}</td>
      <td>${p.estoque}</td>
      <td style="font-size:12px;">${dataBR(p.criado_em)}</td>
      <td>${badgeEstoque(p)}</td>
      <td><div class="action-btns">
        <a class="action-btn" title="Ver na loja" href="loja.html?loja=${esc(loja.slug)}#/produto/${p.id}" target="_blank" rel="noopener"><i class="fas fa-eye"></i></a>
        <button class="action-btn" title="Editar" onclick="Admin.navigate('novo-produto/${p.id}')"><i class="fas fa-pen"></i></button>
        <button class="action-btn del" title="Excluir" onclick="Admin.excluirProduto(${p.id})"><i class="fas fa-trash"></i></button></div></td></tr>`).join('');
  }

  async function paginaProdutos() {
    [produtos, categorias] = await Promise.all([api('GET', '/produtos'), api('GET', '/categorias')]);
    if (abaCategoria !== 'todos' && !categorias.some((c) => String(c.id) === String(abaCategoria))) abaCategoria = 'todos';
    const principais = categorias.filter((c) => !c.parent_id);
    const contar = (catId) => produtos.filter((p) => idsDaCategoria(catId).includes(p.categoria_id)).length;
    const nomeCat = (id) => { const c = categorias.find((x) => x.id === id); if (!c) return ''; const pai = categorias.find((x) => x.id === c.parent_id); return pai ? `${pai.nome} › ${c.nome}` : c.nome; };
    registrarTabela('produtos', 'produtos', ['ID', 'Nome', 'Categoria', 'Preço', 'Preço antigo', 'Estoque', 'Opções', 'Status', 'Visível na loja', 'Fotos', 'Cadastrado em'],
      produtos.map((p) => [p.id, p.nome, nomeCat(p.categoria_id), num(p.preco), p.preco_antigo ? num(p.preco_antigo) : '', p.estoque, resumoOpcoes(p),
        situacaoEstoque(p.estoque)[0], p.ativo ? 'Sim' : 'Não', (p.imagens || []).length, dataBR(p.criado_em)]));
    registrarTabela('variacoes','variacoes',['ID do produto','Produto','Combinação','Preço','Preço antigo','Estoque','SKU','Visível','Foto'],produtos.filter(p=>p.variacoes_ativas).flatMap(p=>(p.variantes||[]).map(v=>[p.id,p.nome,v.modelo,num(v.preco),v.preco_antigo?num(v.preco_antigo):'',v.estoque,v.sku||'',v.ativo?'Sim':'Não',v.imagem_url||''])));

    view.innerHTML = `
      ${tituloPagina('fa-shopping-bag', 'Cadastro de Produtos')}
      <div class="table-wrap">
        <div class="table-header">
          ${buscaHTML('Procure por ID, ou nome do produto')}
          <div class="table-actions">
            ${botaoExportar('produtos')}
            ${produtos.some(p=>p.variacoes_ativas)?botaoExportar('variacoes').replace('<span>Exportar</span>','<span>Exportar variações</span>'):''}
            <button class="btn btn-primary" onclick="Admin.navigate('novo-produto')"><i class="fas fa-plus"></i> Novo Produto</button>
          </div>
        </div>
        <div class="tabs">
          <div class="tab ${abaCategoria === 'todos' ? 'active' : ''}" onclick="Admin.setAba('todos')">Todos (${produtos.length})</div>
          ${principais.map((c) => `<div class="tab ${String(abaCategoria) === String(c.id) ? 'active' : ''}" onclick="Admin.setAba(${c.id})">${esc(c.nome)} (${contar(c.id)})</div>`).join('')}
        </div>
        <div class="table-scroll"><table data-tabela="produtos">
          <thead><tr><th>Produto</th><th>Preço</th><th>Opções</th><th>Qtd</th><th>Data</th><th>Status</th><th>Ação</th></tr></thead>
          <tbody id="tbody-produtos">${linhasProdutos()}</tbody>
        </table></div>
        <div class="pagination"><span>${produtos.length} produto${produtos.length === 1 ? '' : 's'}</span></div>
      </div>`;
  }

  function setAba(aba) { abaCategoria = aba; paginaProdutos(); }

  async function excluirProduto(id) {
    if (!confirm('Excluir este produto? Os pedidos antigos continuam guardados.')) return;
    try { await api('DELETE', '/produtos/' + id); showToast('Produto excluído.'); paginaProdutos(); }
    catch (e) { erroToast(e); }
  }

  function opcoesCategoria(selecionada) {
    return '<option value="">Sem categoria</option>' + categorias.filter((c) => !c.parent_id).map((c) =>
      `<option value="${c.id}" ${c.id === selecionada ? 'selected' : ''}>${esc(c.nome)}</option>` +
      categorias.filter((s) => s.parent_id === c.id).map((s) => `<option value="${s.id}" ${s.id === selecionada ? 'selected' : ''}>${esc(c.nome)} › ${esc(s.nome)}</option>`).join('')).join('');
  }

  // Mostra, enquanto a pessoa digita a quantidade, como o produto vai aparecer na loja
  function statusAuto(estoque) {
    const box = document.getElementById('status-auto');
    if (!box) return;
    const [txt, cls] = situacaoEstoque(estoque);
    box.innerHTML = `<span class="badge ${cls}">${txt}</span><span class="small-muted">${Number(estoque) > 0 ? 'O botão "Comprar" fica liberado na loja.' : 'Na loja aparece "Esgotado" e não dá para comprar.'}</span>`;
  }

  let gruposProduto = [];
  let variantesProduto = [];
  let variantesLigadas = false;
  let versaoProduto;
  function lerVariantes() {
    document.querySelectorAll('[data-variante]').forEach(linha => {
      const modelo=linha.dataset.variante;
      const dados={modelo};
      linha.querySelectorAll('[data-variante-campo]').forEach(c=>{dados[c.dataset.varianteCampo]=c.type==='checkbox'?c.checked:c.value;});
      variantesProduto=variantesProduto.filter(v=>v.modelo!==modelo);variantesProduto.push(dados);
    });
    return variantesProduto;
  }
  function modelosFormulario() {
    const grupos=lerCaracteristicas();
    if (grupos.some(g=>!g.nome || !g.valores.length)) return [];
    if (grupos.some(g=>g.valores.length>20) || grupos.reduce((n,g)=>n*g.valores.length,1)>120) return [];
    if (grupos.length) return grupos.reduce((comb,g)=>comb.flatMap(a=>g.valores.map(v=>[...a,`${g.nome}: ${v}`])),[[]]).map(a=>a.join(' | '));
    return [...new Set((document.querySelector('[name="modelos"]')?.value||'Único').split(',').map(s=>s.trim()).filter(Boolean))];
  }
  function desenharVariantes() {
    const box=document.getElementById('variantes-produto');
    if (!box) return;
    lerVariantes();
    const ligado=document.getElementById('usar-variantes').checked;
    box.hidden=!ligado;
    const f=document.getElementById('form-produto');
    ['preco','preco_antigo','estoque'].forEach(n=>{f.elements.namedItem(n).readOnly=ligado;});
    if (!ligado) {
      if (variantesLigadas) {const modelos=modelosFormulario();f.elements.namedItem('estoque').value=variantesProduto.filter(v=>modelos.includes(v.modelo)||v.arquivada).reduce((n,v)=>n+Number(v.estoque||0),0);statusAuto(f.elements.namedItem('estoque').value);}
      variantesLigadas=false;box.innerHTML='';return;
    }
    variantesLigadas=true;
    const modelos=modelosFormulario();
    if (!modelos.length || modelos.length>120) {box.innerHTML='<p class="small-muted">Preencha as características e use até 120 combinações.</p>';return;}
    const base=f.elements.namedItem('preco').value;
    box.innerHTML=`<p class="small-muted">Preencha o estoque de cada combinação. Novas combinações começam com estoque zero para não multiplicar seu estoque atual. Foto vazia usa a foto da característica. Desmarque Visível para uma combinação que não vende.</p><div class="variantes-scroll"><table class="variantes-tabela"><thead><tr><th>Combinação</th><th>Preço (R$)</th><th>Preço antigo</th><th>Estoque</th><th>Código (SKU)</th><th>Foto</th><th>Visível</th></tr></thead><tbody>${modelos.map(modelo=>{
      const v=variantesProduto.find(v=>v.modelo===modelo)||{modelo,preco:base,preco_antigo:'',estoque:0,sku:'',imagem_url:'',ativo:true};
      if (v.imagem_url && !galeria.includes(v.imagem_url)) v.imagem_url='';
      const campo=(nome,tipo,min,paso)=>`<input class="form-input" data-variante-campo="${nome}" type="${tipo}" ${min!==null?`min="${min}"`:''} ${paso?`step="${paso}"`:''} ${nome==='sku'?'maxlength="80"':''} value="${esc(v[nome]??'')}" aria-label="${esc(nome+' de '+modelo)}" ${['preco','estoque'].includes(nome)?'required':''} oninput="Admin.totaisVariantes()">`;
      return `<tr data-variante="${esc(modelo)}"><th scope="row">${esc(modelo)}</th><td>${campo('preco','number','0.01','0.01')}</td><td>${campo('preco_antigo','number','0.01','0.01')}</td><td>${campo('estoque','number','0','1')}</td><td>${campo('sku','text',null,null)}</td><td><select class="form-input" data-variante-campo="imagem_url" aria-label="${esc('Foto de '+modelo)}"><option value="">Da característica</option>${galeria.map((url,i)=>`<option value="${esc(url)}" ${url===v.imagem_url?'selected':''}>Foto ${i+1}</option>`).join('')}</select></td><td><input type="checkbox" data-variante-campo="ativo" aria-label="${esc('Mostrar '+modelo)}" ${v.ativo?'checked':''} onchange="Admin.totaisVariantes()"></td></tr>`;
    }).join('')}</tbody></table></div>`;
    totaisVariantes();
  }
  function totaisVariantes() {
    lerVariantes();
    const modelos=modelosFormulario();
    const todas=variantesProduto.filter(v=>modelos.includes(v.modelo));
    const lista=todas.filter(v=>v.ativo);
    const disponiveis=lista.filter(v=>Number(v.estoque)>0);
    const primeira=[...(disponiveis.length?disponiveis:lista.length?lista:todas)].sort((a,b)=>Number(a.preco)-Number(b.preco))[0];
    const f=document.getElementById('form-produto');
    f.elements.namedItem('estoque').value=lista.reduce((n,v)=>n+Number(v.estoque||0),0);
    if (primeira) {f.elements.namedItem('preco').value=primeira.preco;f.elements.namedItem('preco_antigo').value=primeira.preco_antigo||'';}
    statusAuto(f.elements.namedItem('estoque').value);
  }
  const resumoOpcoes = p => (p.opcoes || []).length ? p.opcoes.map(g => `${g.nome}: ${g.valores.join(', ')}`).join(' · ') : p.modelos;
  function lerCaracteristicas() {
    return [...document.querySelectorAll('[data-opcao-produto]')].map(linha => {
      const valores = linha.querySelector('[data-opcao-valores]').value.split(',').map(v => v.trim()).filter(Boolean);
      const imagens = Object.fromEntries([...linha.querySelectorAll('[data-imagem-opcao]')].filter(select => valores.includes(select.dataset.valor) && select.value && galeria.includes(select.value)).map(select => [select.dataset.valor, select.value]));
      return { nome: linha.querySelector('[data-opcao-nome]').value.trim(), valores, ...(Object.keys(imagens).length ? { imagens } : {}) };
    });
  }
  function atualizarFotosCaracteristicas() {
    document.querySelectorAll('[data-opcao-produto]').forEach((linha, indice) => {
      const grupo = gruposProduto[indice];
      if (!grupo) return;
      const imagens = Object.assign(Object.create(null), grupo.imagens || {});
      linha.querySelectorAll('[data-imagem-opcao]').forEach(select => {
        if (select.value) imagens[select.dataset.valor] = select.value;
        else delete imagens[select.dataset.valor];
      });
      for (const valor of Object.keys(imagens)) if (!galeria.includes(imagens[valor])) delete imagens[valor];
      grupo.imagens = imagens;
      const valores = [...new Set(linha.querySelector('[data-opcao-valores]').value.split(',').map(v => v.trim()).filter(Boolean))];
      const box = linha.querySelector('[data-fotos-opcao]');
      box.innerHTML = !valores.length ? '' : `<p class="opcao-foto-ajuda">Foto por opção (opcional). Envie as fotos na galeria e escolha qual mostrar ao selecionar cada valor.</p>` + valores.map((valor, i) => {
        const foto = imagens[valor];
        return `<div class="opcao-foto-linha"><span class="opcao-foto-preview">${foto ? `<img src="${esc(foto)}" alt="">` : '<i class="fas fa-image" aria-hidden="true"></i>'}</span><label for="foto-opcao-${indice}-${i}">${esc(valor)}</label><select class="form-input form-select" id="foto-opcao-${indice}-${i}" data-imagem-opcao data-valor="${esc(valor)}" onchange="Admin.atualizarFotosCaracteristicas()"><option value="">Sem foto específica</option>${galeria.map((url, n) => `<option value="${esc(url)}" ${url === foto ? 'selected' : ''}>Foto ${n + 1}${n === 0 ? ' (principal)' : ''}</option>`).join('')}</select></div>`;
      }).join('');
    });
  }
  function atualizarResumoOpcoes() {
    atualizarFotosCaracteristicas();
    const grupos = lerCaracteristicas();
    const total = grupos.reduce((n, g) => n * g.valores.length, 1);
    const resumo = document.getElementById('resumo-caracteristicas');
    if (resumo) resumo.textContent = !grupos.length ? 'Produto com opção única ou com as opções simples abaixo.' : grupos.some(g => !g.nome || !g.valores.length) ? 'Preencha o nome e os valores de cada característica.' : `${total} combinaç${total === 1 ? 'ão' : 'ões'}. Ative a configuração por combinação abaixo para separar preços e estoque.`;
    desenharVariantes();
  }
  function desenharCaracteristicas() {
    const box = document.getElementById('caracteristicas-produto');
    if (!box) return;
    box.innerHTML = gruposProduto.map((g, i) => `<div class="opcao-editor" data-opcao-produto>
      <div class="opcao-editor-head"><strong>Característica ${i + 1}</strong><button type="button" class="action-btn del" aria-label="Remover característica ${i + 1}" onclick="Admin.removerCaracteristica(${i})"><i class="fas fa-trash" aria-hidden="true"></i></button></div>
      <div class="form-group"><label class="form-label" for="opcao-nome-${i}">Nome *</label><input class="form-input" id="opcao-nome-${i}" data-opcao-nome value="${esc(g.nome)}" list="nomes-caracteristicas" maxlength="24" required placeholder="Ex.: Tamanho ou Cor" oninput="Admin.atualizarResumoOpcoes()"></div>
      <div class="form-group"><label class="form-label" for="opcao-valores-${i}">Opções *</label><input class="form-input" id="opcao-valores-${i}" data-opcao-valores value="${esc(g.valores.join(', '))}" maxlength="900" required placeholder="Ex.: P, M, G ou Preto, Branco" oninput="Admin.atualizarResumoOpcoes()"><p class="small-muted">Separe os valores por vírgula.</p></div>
      <div data-fotos-opcao></div>
    </div>`).join('');
    document.getElementById('adicionar-caracteristica').disabled = gruposProduto.length >= 3;
    document.getElementById('opcoes-simples').hidden = gruposProduto.length > 0;
    atualizarResumoOpcoes();
  }
  function adicionarCaracteristica() {
    gruposProduto = lerCaracteristicas();
    if (gruposProduto.length >= 3) return;
    gruposProduto.push({ nome: '', valores: [] }); desenharCaracteristicas();
    document.getElementById('opcao-nome-' + (gruposProduto.length - 1)).focus();
  }
  function removerCaracteristica(i) {
    gruposProduto = lerCaracteristicas().filter((_, k) => k !== i); desenharCaracteristicas();
  }

  async function paginaFormProduto(id) {
    [produtos, categorias] = await Promise.all([api('GET', '/produtos'), api('GET', '/categorias')]);
    const p = id ? produtos.find((x) => x.id === Number(id)) : { nome: '', descricao: '', preco: '', preco_antigo: '', estoque: 0, icone: 'fa-box', imagens: [], modelos: 'Único', ativo: 1, categoria_id: null };
    if (!p) return redirecionar('#/produtos', 'Produto não encontrado.');
    galeria = [...(p.imagens || (p.imagem_url ? [p.imagem_url] : []))];
    gruposProduto = (p.opcoes || []).map(g => ({ nome: g.nome, valores: [...g.valores], ...(g.imagens ? { imagens: { ...g.imagens } } : {}) }));
    variantesProduto=[...(p.variantes||[]),...(p.variantes_arquivadas||[])].map(v=>({...v}));
    versaoProduto=p.versao;
    variantesLigadas=Boolean(p.variacoes_ativas);

    view.innerHTML = `
      ${tituloPagina('fa-shopping-bag', id ? 'Editar produto' : 'Cadastro de Produtos')}
      <form id="form-produto" onsubmit="Admin.salvarProduto(event, ${Number(id) || 0})">
      <div class="form-grid">
        <div class="form-card">
          <div class="form-card-title">Informação do produto</div>
          <div class="form-card-sub">Cadastre as informações do produto</div>
          <div class="form-group"><label class="form-label">Nome do produto *</label><input class="form-input" name="nome" value="${esc(p.nome)}" required maxlength="160" placeholder="Nome do produto"></div>
          <section class="variacoes-editor" aria-labelledby="variacoes-titulo"><h2 id="variacoes-titulo">Características e opções</h2><p class="small-muted">Crie grupos para o cliente escolher uma opção de cada. Exemplo: Tamanho (P, M, G) e Cor (Preto, Branco).</p>
            <datalist id="nomes-caracteristicas"><option value="Tamanho"><option value="Cor"><option value="Material"><option value="Capacidade"></datalist>
            <div id="caracteristicas-produto"></div>
            <button type="button" class="btn btn-outline" id="adicionar-caracteristica" onclick="Admin.adicionarCaracteristica()"><i class="fas fa-plus" aria-hidden="true"></i> Adicionar característica</button>
            <p class="small-muted" id="resumo-caracteristicas" role="status"></p>
            <div class="form-group" id="opcoes-simples"><label class="form-label" for="modelos-simples">Opções simples</label><input class="form-input" id="modelos-simples" name="modelos" value="${esc(p.modelos)}" maxlength="255" placeholder="Único" oninput="Admin.desenharVariantes()"><p class="small-muted">Mantém as opções dos produtos antigos. Para combinar tamanho e cor, adicione características acima.</p></div>
            <label class="form-check"><input type="checkbox" id="usar-variantes" ${p.variacoes_ativas?'checked':''} onchange="Admin.desenharVariantes()"> Configurar preço e estoque por combinação</label>
            <p class="small-muted">Sem essa opção, o produto mantém preço e estoque compartilhados. Ao ativar, distribua o estoque disponível entre as combinações. Os pedidos anteriores mantêm seus valores e suas devoluções são vinculadas à opção comprada.</p>
            <div id="variantes-produto" hidden></div>
            ${(p.variantes_arquivadas||[]).length?`<p class="small-muted">Variações removidas ainda têm saldo, inclusive devoluções de pedidos anteriores: ${p.variantes_arquivadas.map(v=>`${esc(v.modelo)}: ${v.estoque}`).join('; ')}. Esse saldo fica fora da vitrine. Confira antes de repor ou recriar combinações.</p>`:''}
          </section>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Categoria</label><select class="form-input form-select" name="categoria_id">${opcoesCategoria(p.categoria_id)}</select></div>
            <div class="form-group"><label class="form-label">Quantidade em estoque *</label><input class="form-input" type="number" name="estoque" min="0" step="1" value="${p.estoque}" required oninput="Admin.statusAuto(this.value)"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Preço (R$) *</label><input class="form-input" type="number" name="preco" min="0.01" step="0.01" value="${p.preco}" required placeholder="0,00"></div>
            <div class="form-group"><label class="form-label">Preço antigo (R$)</label><input class="form-input" type="number" name="preco_antigo" min="0" step="0.01" value="${p.preco_antigo || ''}" placeholder="Para mostrar desconto"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Status do produto <span class="small-muted">(automático)</span></label>
              <div class="status-auto" id="status-auto"></div>
              <div class="small-muted" style="margin-top:6px;">Muda sozinho conforme o estoque: zerou, fica "Esgotado"; repôs, volta a "Disponível".</div></div>
            <div class="form-group"><label class="form-label">Visibilidade na loja</label>
              <select class="form-input form-select" name="status"><option value="1" ${p.ativo ? 'selected' : ''}>Mostrar na loja</option><option value="0" ${p.ativo ? '' : 'selected'}>Ocultar da loja</option></select></div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:16px;min-width:0;">
          <div class="form-card">
            <div class="form-card-title">Fotos do produto</div>
            <p style="font-size:12px;color:var(--text-muted);margin-bottom:14px;">Até ${MAX_FOTOS} fotos (JPG, PNG, WEBP ou GIF · até ${MAX_MB} MB cada). A primeira é a <b>principal</b>, que aparece na vitrine; use as setas ou a estrela para mudar a ordem.</p>
            <input type="file" id="file-galeria" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onchange="Admin.enviarFotos(this)">
            <div class="galeria" id="galeria"></div>
            <div class="form-group" style="margin-top:16px;"><label class="form-label">Ícone (usado quando não há foto)</label>${selectIcone('icone', p.icone)}</div>
          </div>
          <div class="form-card">
            <div class="form-card-title">Descrição do produto</div>
            <div class="form-card-sub">Fale sobre o produto</div>
            <textarea class="form-input form-textarea" name="descricao" maxlength="5000" placeholder="Descreva o produto...">${esc(p.descricao || '')}</textarea>
            <div class="form-actions">
              <button type="button" class="btn btn-ghost" onclick="Admin.navigate('produtos')">Descartar</button>
              <button type="submit" class="btn btn-primary">Salvar</button>
            </div>
          </div>
        </div>
      </div></form>`;
    desenharGaleria();
    desenharCaracteristicas();
    statusAuto(document.getElementById('form-produto').elements.namedItem('estoque').value);
  }

  async function salvarProduto(ev, id) {
    ev.preventDefault();
    const f = ev.target;
    lerVariantes();
    if (document.getElementById('usar-variantes').checked && (!modelosFormulario().length || modelosFormulario().length>120)) return showToast('Confira as características: use até 20 valores por grupo e 120 combinações, com os campos preenchidos.',true);
    const corpo = {
      nome: valor(f, 'nome'), modelos: valor(f, 'modelos'), categoria_id: valor(f, 'categoria_id'), estoque: valor(f, 'estoque'),
      opcoes: lerCaracteristicas(),
      versao: versaoProduto,
      variantes: document.getElementById('usar-variantes').checked ? modelosFormulario().map(m=>variantesProduto.find(v=>v.modelo===m)) : [],
      preco: valor(f, 'preco'), preco_antigo: valor(f, 'preco_antigo'), ativo: valor(f, 'status') === '1',
      descricao: valor(f, 'descricao'), imagens: galeria, icone: valor(f, 'icone'),
    };
    await comBotao(f, async () => {
      await api(id ? 'PUT' : 'POST', '/produtos' + (id ? '/' + id : ''), corpo);
      showToast('Produto salvo com sucesso!');
      navigate('produtos');
    });
  }

  // ---------- Categorias ----------
  let catEditando = 0;

  async function paginaCategorias() {
    categorias = await api('GET', '/categorias');
    catEditando = 0;
    const principais = categorias.filter((c) => !c.parent_id);
    const ordem = principais.flatMap((c) => [c, ...categorias.filter((s) => s.parent_id === c.id)]);
    const paiDe = (c) => (c.parent_id ? (categorias.find((x) => x.id === c.parent_id) || {}).nome || '' : '');
    registrarTabela('categorias', 'categorias', ['ID', 'Categoria', 'Dentro de', 'Cor', 'Ícone', 'Tem foto'],
      ordem.map((c) => [c.id, c.nome, paiDe(c), c.cor, c.icone, c.imagem_url ? 'Sim' : 'Não']));
    view.innerHTML = `
      ${tituloPagina('fa-tags', 'Categorias')}
      <div class="form-card cat-form">
        <div class="form-card-title" id="cat-titulo">Nova categoria</div>
        <div class="form-card-sub">As categorias aparecem no menu da sua loja. Use "subcategoria de" para criar itens dentro de uma categoria.</div>
        <form id="form-cat" onsubmit="Admin.salvarCategoria(event)">
          <div class="form-row cat-form-row">
            <div class="form-group"><label class="form-label">Nome *</label><input class="form-input" name="nome" required maxlength="80" placeholder="Ex.: Roupas"></div>
            <div class="form-group"><label class="form-label">É subcategoria de…</label><select class="form-input form-select" name="parent_id"><option value="">Nenhuma (principal)</option>${principais.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></div>
            <div class="form-group"><label class="form-label">Cor</label><input class="form-input" type="color" name="cor" value="#0A7FD6" style="height:40px;padding:4px;" onchange="Admin.atualizarPreview('imagem_url')"></div>
            <div class="form-group"><label class="form-label">Ícone</label>${selectIcone('icone', 'fa-tag')}</div>
          </div>
          <div class="form-group"><label class="form-label">Foto da categoria (opcional)</label>
            ${uploaderHTML('imagem_url', '', 'Aparece no lugar do ícone, na página inicial da loja. Use uma imagem quadrada · até 3 MB', { pequeno: true })}</div>
          <div class="form-actions" style="padding-top:0;">
            <button type="button" class="btn btn-ghost" id="cat-cancelar" style="display:none;" onclick="Admin.navigate('categorias');Admin.paginaCategorias()">Cancelar edição</button>
            <button type="submit" class="btn btn-primary" id="cat-botao">Adicionar categoria</button>
          </div>
        </form>
      </div>

      <div class="table-wrap">
        ${categorias.length ? `<div class="table-header">${buscaHTML('Pesquisar categoria')}<div class="table-actions">${botaoExportar('categorias')}</div></div>
        <div class="table-scroll"><table data-tabela="categorias"><thead><tr><th>Categoria</th><th>Dentro de</th><th>Ação</th></tr></thead><tbody>
          ${ordem.map((c, i) => `<tr data-i="${i}">
            <td><div class="row-flex"><div class="thumb" style="background:${esc(c.cor)}">${c.imagem_url ? `<img src="${esc(c.imagem_url)}" alt="">` : `<i class="fas ${esc(c.icone)}"></i>`}</div><div class="product-name">${c.parent_id ? '<span class="small-muted">↳</span> ' : ''}${esc(c.nome)}</div></div></td>
            <td>${c.parent_id ? esc(paiDe(c)) : '<span class="small-muted">—</span>'}</td>
            <td><div class="action-btns"><button class="action-btn" title="Editar" onclick="Admin.editarCategoria(${c.id})"><i class="fas fa-pen"></i></button>
            <button class="action-btn del" title="Excluir" onclick="Admin.excluirCategoria(${c.id})"><i class="fas fa-trash"></i></button></div></td></tr>`).join('')}
        </tbody></table></div>` : vazio('fa-tags', 'Nenhuma categoria ainda.')}
      </div>`;
    atualizarPreview('imagem_url');
  }

  function editarCategoria(id) {
    const c = categorias.find((x) => x.id === id);
    const f = document.getElementById('form-cat');
    catEditando = id;
    campo(f, 'nome').value = c.nome;
    campo(f, 'parent_id').value = c.parent_id || '';
    campo(f, 'cor').value = c.cor;
    campo(f, 'icone').value = TODOS_ICONES.includes(c.icone) ? c.icone : 'fa-tag';
    mudouIcone(campo(f, 'icone'));
    definirImagem('imagem_url', c.imagem_url || '');
    document.getElementById('cat-titulo').textContent = 'Editar categoria';
    document.getElementById('cat-botao').textContent = 'Salvar alterações';
    document.getElementById('cat-cancelar').style.display = '';
    window.scrollTo(0, 0);
  }

  async function salvarCategoria(ev) {
    ev.preventDefault();
    const f = ev.target;
    const corpo = { nome: valor(f, 'nome'), parent_id: valor(f, 'parent_id'), cor: valor(f, 'cor'), icone: valor(f, 'icone'), imagem_url: valor(f, 'imagem_url') };
    await comBotao(f, async () => {
      await api(catEditando ? 'PUT' : 'POST', '/categorias' + (catEditando ? '/' + catEditando : ''), corpo);
      showToast('Categoria salva!');
      paginaCategorias();
    });
  }

  async function excluirCategoria(id) {
    if (!confirm('Excluir esta categoria e as subcategorias dela? Os produtos ficam "sem categoria".')) return;
    try { await api('DELETE', '/categorias/' + id); showToast('Categoria excluída.'); paginaCategorias(); }
    catch (e) { erroToast(e); }
  }

  // ---------- Fornecedores ----------
  let fornecedores = [];

  async function paginaFornecedores() {
    fornecedores = await api('GET', '/fornecedores');
    registrarTabela('fornecedores', 'fornecedores', ['ID', 'Código', 'Nome', 'CNPJ/CPF', 'Contato', 'Telefone', 'Email', 'Fornece', 'CEP', 'Endereço', 'Complemento', 'Bairro', 'Cidade', 'UF', 'Observações'],
      fornecedores.map((f) => [f.id, f.codigo, f.nome, f.documento, f.contato, f.telefone, f.email, f.produto, f.cep, f.endereco, f.complemento, f.bairro, f.cidade, f.estado, f.observacoes]));
    view.innerHTML = `
      ${tituloPagina('fa-truck', 'Cadastro de Fornecedores')}
      <div class="table-wrap">
        <div class="table-header">
          ${buscaHTML('Pesquisar por ID, nome do fornecedor')}
          <div class="table-actions">${fornecedores.length ? botaoExportar('fornecedores') : ''}<button class="btn btn-primary" onclick="Admin.navigate('novo-fornecedor')"><i class="fas fa-plus"></i> Adicionar Fornecedor</button></div>
        </div>
        ${fornecedores.length ? `<div class="table-scroll"><table data-tabela="fornecedores"><thead><tr><th>Fornecedor</th><th>Contato</th><th>Fornece</th><th>Cidade</th><th>Ação</th></tr></thead><tbody>
          ${fornecedores.map((f, i) => `<tr data-i="${i}">
            <td><div class="client-id">ID ${f.id}${f.codigo ? ' · ' + esc(f.codigo) : ''}</div><div class="client-name">${esc(f.nome)}</div></td>
            <td style="font-size:12px;">${esc(f.email || '—')}<br>${esc(f.telefone || '')}${f.contato ? `<br><span class="small-muted">${esc(f.contato)}</span>` : ''}</td>
            <td style="font-size:12px;">${esc(f.produto || '—')}</td>
            <td style="font-size:12px;">${esc([f.cidade, f.estado].filter(Boolean).join('/') || '—')}</td>
            <td><div class="action-btns"><button class="action-btn" title="Editar" onclick="Admin.navigate('novo-fornecedor/${f.id}')"><i class="fas fa-pen"></i></button>
            <button class="action-btn del" title="Excluir" onclick="Admin.excluirFornecedor(${f.id})"><i class="fas fa-trash"></i></button></div></td></tr>`).join('')}
        </tbody></table></div>` : vazio('fa-truck', 'Nenhum fornecedor cadastrado.')}
        <div class="pagination"><span>${fornecedores.length} fornecedor${fornecedores.length === 1 ? '' : 'es'}</span></div>
      </div>`;
  }

  async function paginaFormFornecedor(id) {
    fornecedores = await api('GET', '/fornecedores');
    const vazioF = { codigo: '', nome: '', documento: '', cep: '', endereco: '', complemento: '', estado: 'SC', cidade: '', bairro: '', contato: '', telefone: '', email: '', produto: '', observacoes: '' };
    const f = id ? fornecedores.find((x) => x.id === Number(id)) : vazioF;
    if (!f) return redirecionar('#/fornecedores', 'Fornecedor não encontrado.');
    const inp = (nome, rotulo, ph = '', req = false, extra = '') => `<div class="form-group"><label class="form-label">${rotulo}${req ? ' *' : ''}</label><input class="form-input" name="${nome}" value="${esc(f[nome] || '')}" placeholder="${ph || rotulo}" ${req ? 'required' : ''} ${extra}></div>`;

    view.innerHTML = `
      ${tituloPagina('fa-truck', id ? 'Editar fornecedor' : 'Cadastro de Fornecedores')}
      <form onsubmit="Admin.salvarFornecedor(event, ${Number(id) || 0})">
      <div class="form-grid">
        <div class="form-card">
          <div class="form-card-title">Informação do fornecedor</div>
          <div class="form-card-sub">Cadastre as informações do fornecedor</div>
          <div class="form-row">${inp('codigo', 'Código', 'código', false, 'maxlength="30"')}${inp('nome', 'Nome do fornecedor', '', true, 'maxlength="120"')}</div>
          <div class="form-row">${inp('documento', 'CNPJ / CPF', '00.000.000/0000-00', false, 'data-mascara="documento" inputmode="numeric" maxlength="18"')}${JL.cep.campo({ name: 'cep', value: f.cep, alvos: { rua: 'endereco', bairro: 'bairro', cidade: 'cidade', uf: 'estado', foco: 'complemento' } })}</div>
          ${inp('endereco', 'Endereço', 'Rua, número', false, 'maxlength="255"')}
          <div class="form-row">${inp('complemento', 'Complemento', '', false, 'maxlength="120"')}${inp('bairro', 'Bairro', '', false, 'maxlength="80"')}</div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Estado</label><select class="form-input form-select" name="estado">${UFS.map((u) => `<option ${u === f.estado ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
            ${inp('cidade', 'Cidade', '', false, 'maxlength="80"')}
          </div>
          <div class="form-row">${inp('contato', 'Contato / Representante', '', false, 'maxlength="120"')}${inp('telefone', 'Telefone', '(47) 90000-0000', false, 'data-mascara="telefone" inputmode="tel" maxlength="15"')}</div>
          <div class="form-row"><div class="form-group"><label class="form-label">Email</label><input class="form-input" type="email" name="email" value="${esc(f.email || '')}" maxlength="160" placeholder="Email"></div>${inp('produto', 'Produto que fornece', '', false, 'maxlength="160"')}</div>
        </div>
        <div class="form-card">
          <div class="form-card-title">Observações</div>
          <div class="form-card-sub">Informações adicionais sobre o fornecedor</div>
          <textarea class="form-input form-textarea" name="observacoes" style="min-height:200px;" maxlength="3000" placeholder="Observações...">${esc(f.observacoes || '')}</textarea>
          <div class="form-actions">
            <button type="button" class="btn btn-ghost" onclick="Admin.navigate('fornecedores')">Descartar</button>
            <button type="submit" class="btn btn-primary">Salvar</button>
          </div>
        </div>
      </div></form>`;
  }

  async function salvarFornecedor(ev, id) {
    ev.preventDefault();
    const form = ev.target;
    const corpo = Object.fromEntries(new FormData(form).entries());
    await comBotao(form, async () => {
      await api(id ? 'PUT' : 'POST', '/fornecedores' + (id ? '/' + id : ''), corpo);
      showToast('Fornecedor salvo com sucesso!');
      navigate('fornecedores');
    });
  }

  async function excluirFornecedor(id) {
    if (!confirm('Excluir este fornecedor?')) return;
    try { await api('DELETE', '/fornecedores/' + id); showToast('Fornecedor excluído.'); paginaFornecedores(); }
    catch (e) { erroToast(e); }
  }

  // ---------- Clientes ----------
  async function paginaClientes() {
    const clientes = await api('GET', '/clientes');
    registrarTabela('clientes', 'clientes', ['ID', 'Nome', 'Email', 'Pedidos', 'Total gasto', 'Cliente desde'],
      clientes.map((c) => [c.id, c.nome, c.email, c.pedidos, num(c.total_gasto), dataBR(c.criado_em)]));
    view.innerHTML = `
      ${tituloPagina('fa-users', 'Clientes')}
      <div class="table-wrap">
        <div class="table-header">${buscaHTML('Pesquisar por nome ou email')}<div class="table-actions">${clientes.length ? botaoExportar('clientes') : ''}</div></div>
        ${clientes.length ? `<div class="table-scroll"><table data-tabela="clientes"><thead><tr><th>Cliente</th><th>Email</th><th>Pedidos</th><th>Total gasto</th><th>Cliente desde</th></tr></thead><tbody>
          ${clientes.map((c, i) => `<tr data-i="${i}"><td><div class="client-id">ID ${c.id}</div><div class="client-name">${esc(c.nome)}</div></td><td style="font-size:12px;">${esc(c.email)}</td><td>${c.pedidos}</td><td>${brl(c.total_gasto)}</td><td style="font-size:12px;">${dataBR(c.criado_em)}</td></tr>`).join('')}
        </tbody></table></div>` : vazio('fa-users', 'Os clientes que criarem conta na sua loja aparecem aqui.')}
        <div class="pagination"><span>${clientes.length} cliente${clientes.length === 1 ? '' : 's'}</span></div>
      </div>`;
  }

  // ---------- Pedidos ----------
  async function paginaPedidos() {
    const pedidos = await api('GET', '/pedidos');
    const itensTexto = (p) => p.itens.map((i) => `${i.quantidade}x ${i.nome}${i.modelo !== 'Único' ? ' (' + i.modelo + ')' : ''} @ ${num(i.preco)}`).join(' | ');
    registrarTabela('pedidos', 'pedidos', ['Código', 'Data', 'Status', 'Canal', 'Cliente', 'Email', 'Telefone', 'Pagamento', 'Entrega', 'Endereço', 'Cidade', 'UF', 'CEP', 'Itens', 'Subtotal', 'Frete', 'Desconto', 'Total', 'Observações'],
      pedidos.map((p) => [p.codigo, dataBR(p.criado_em), (STATUS[p.status] || [p.status])[0], nome(CANAIS, p.canal), p.nome_cliente, p.email_cliente, p.telefone,
        nome(PAGAMENTOS, p.forma_pagamento), nome(ENTREGAS, p.metodo_entrega), p.endereco, p.cidade, p.estado, p.cep, itensTexto(p),
        num(p.subtotal), num(p.frete), num(p.desconto), num(p.total), p.observacoes || '']));
    const endereco = (p) => (p.metodo_entrega === 'retirada' || !p.endereco ? '' : `<br>${esc(p.endereco)}, ${esc(p.cidade)}/${esc(p.estado)}${p.cep ? ' — ' + esc(p.cep) : ''}`);
    view.innerHTML = `
      ${tituloPagina('fa-shopping-cart', 'Pedidos')}
      <p class="small-muted">Pedidos novos reservam estoque por até ${reservaHoras} horas. Cancelar aqui não estorna uma cobrança: confira o Mercado Pago.</p>
      <div class="table-wrap">
        <div class="table-header">${buscaHTML('Pesquisar por código, cliente, canal ou produto')}
          <div class="table-actions">${pedidos.length ? botaoExportar('pedidos') : ''}<button class="btn btn-primary" onclick="Admin.navigate('novo-pedido')"><i class="fas fa-plus"></i> Novo pedido</button></div></div>
        ${pedidos.length ? `<div class="table-scroll"><table data-tabela="pedidos"><thead><tr><th>#</th><th>Cliente</th><th>Produtos</th><th>Total</th><th>Canal / entrega</th><th>Data</th><th>Status</th><th>Ação</th></tr></thead><tbody>
          ${pedidos.map((p, i) => `<tr data-i="${i}">
            <td><b>${esc(p.codigo)}</b></td>
            <td>${esc(p.nome_cliente)}<div class="small-muted">${[p.email_cliente, p.telefone].filter(Boolean).map(esc).join(' · ')}${endereco(p)}</div></td>
            <td style="font-size:12px;">${p.itens.map((i) => `${i.quantidade}× ${esc(i.nome)}${i.modelo !== 'Único' ? ' (' + esc(i.modelo) + ')' : ''}`).join('<br>')}${p.observacoes ? `<div class="small-muted" title="${esc(p.observacoes)}"><i class="fas fa-note-sticky"></i> ${esc(p.observacoes.slice(0, 60))}${p.observacoes.length > 60 ? '…' : ''}</div>` : ''}</td>
            <td><b>${brl(p.total)}</b><div class="small-muted">${Number(p.frete) ? 'frete ' + brl(p.frete) : 'sem frete'}${Number(p.desconto) ? ' · desc. ' + brl(p.desconto) : ''}<br>${esc(nome(PAGAMENTOS, p.forma_pagamento))}</div></td>
            <td style="font-size:12px;"><span class="badge badge-muted">${esc(nome(CANAIS, p.canal))}</span><div class="small-muted" style="margin-top:4px;">${esc(nome(ENTREGAS, p.metodo_entrega))}</div></td>
            <td style="font-size:12px;">${dataBR(p.criado_em)}</td>
            <td>${badgeStatus(p.status)}${p.alerta_pagamento ? `<div class="small-muted" role="alert"><strong>Pagamento em conferência:</strong> ${esc(p.alerta_pagamento)}</div>` : ''}</td>
            <td>${p.status === 'cancelado' ? '<span class="small-muted">—</span>' : `<select class="status-select" aria-label="Mudar status" onchange="Admin.mudarStatus(${p.id}, this.value)">
              ${Object.keys(STATUS).filter(s => s === p.status || s === 'cancelado' || (!p.alerta_pagamento && Object.keys(STATUS).indexOf(s) > Object.keys(STATUS).indexOf(p.status))).map((s) => `<option value="${s}" ${s === p.status ? 'selected' : ''}>${STATUS[s][0]}</option>`).join('')}</select>`}</td></tr>`).join('')}
        </tbody></table></div>` : vazio('fa-receipt', 'Nenhum pedido ainda. Vendeu fora do site? Clique em "Novo pedido".')}
        <div class="pagination"><span>${pedidos.length} pedido${pedidos.length === 1 ? '' : 's'}${pedidos.length >= 200 ? ' (os 200 mais recentes)' : ''}</span></div>
      </div>`;
  }

  async function mudarStatus(id, status) {
    if (status === 'cancelado' && !confirm('Cancelar o pedido? Os itens voltam para o estoque e isso não pode ser desfeito.')) return paginaPedidos();
    try { await api('PATCH', `/pedidos/${id}/status`, { status }); showToast('Status atualizado.'); }
    catch (e) { erroToast(e); }
    paginaPedidos();
  }

  // ---------- Novo pedido (venda lançada à mão: WhatsApp, loja física, Instagram...) ----------
  let itensPedido = [];
  const produtoPorId = (id) => produtos.find((p) => p.id === Number(id));
  const modelosDe = (p) => (p ? p.variacoes_ativas ? (p.variantes||[]).filter(v=>v.ativo).map(v=>v.modelo) : p.modelos_lista || p.modelos.split(',').map((m) => m.trim()).filter(Boolean) : []);

  function linhasItens() {
    if (!itensPedido.length) return `<tr><td colspan="6">${vazio('fa-box-open', 'Nenhum produto adicionado. Clique em "Adicionar produto".')}</td></tr>`;
    return itensPedido.map((it, i) => {
      const p = produtoPorId(it.produtoId);
      const mods = modelosDe(p);
      return `<tr>
        <td data-rotulo="Produto"><select class="form-input form-select" aria-label="Produto" onchange="Admin.itemCampo(${i},'produtoId',this.value)">
          <option value="">Escolha o produto…</option>
          ${produtos.map((x) => `<option value="${x.id}" ${x.id === Number(it.produtoId) ? 'selected' : ''}>${esc(x.nome)} — ${x.estoque} em estoque${x.ativo ? '' : ' (oculto)'}</option>`).join('')}
        </select></td>
        <td data-rotulo="Opção">${mods.length > 1 ? `<select class="form-input form-select" aria-label="Opção" onchange="Admin.itemCampo(${i},'modelo',this.value)">${mods.map((m) => `<option ${m === it.modelo ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>` : `<span class="small-muted">${esc(mods[0] || '—')}</span>`}</td>
        <td data-rotulo="Qtd"><input class="form-input" type="number" min="1" max="9999" step="1" value="${it.quantidade}" aria-label="Quantidade" oninput="Admin.itemCampo(${i},'quantidade',this.value)"></td>
        <td data-rotulo="Preço vendido (un.)"><input class="form-input" type="number" min="0" step="0.01" value="${it.preco}" aria-label="Preço vendido" oninput="Admin.itemCampo(${i},'preco',this.value)"></td>
        <td data-rotulo="Subtotal" class="item-subtotal" id="item-sub-${i}">${brl(Number(it.preco || 0) * Number(it.quantidade || 0))}</td>
        <td><button type="button" class="action-btn del" title="Remover item" onclick="Admin.removerItem(${i})"><i class="fas fa-trash"></i></button></td>
      </tr>`;
    }).join('');
  }

  function desenharItens() {
    const tb = document.getElementById('itens-pedido');
    if (tb) tb.innerHTML = linhasItens();
    atualizarTotais();
  }

  function adicionarItem() { itensPedido.push({ produtoId: '', modelo: '', quantidade: 1, preco: '' }); desenharItens(); }
  function removerItem(i) { itensPedido.splice(i, 1); desenharItens(); }

  // Escolheu o produto → já preenche a primeira opção e o preço atual (dá para mudar o preço vendido)
  function itemCampo(i, chave, v) {
    const it = itensPedido[i];
    it[chave] = v;
    if (chave === 'produtoId') {
      const p = produtoPorId(v);
      it.modelo = modelosDe(p)[0] || '';
      it.preco = p ? (p.variantes||[]).find(v=>v.modelo===it.modelo)?.preco ?? p.preco : '';
      desenharItens();
      return;
    }
    if (chave==='modelo') {const p=produtoPorId(it.produtoId);it.preco=(p?.variantes||[]).find(v=>v.modelo===it.modelo)?.preco ?? p?.preco ?? '';desenharItens();return;}
    const sub = document.getElementById('item-sub-' + i);
    if (sub) sub.textContent = brl(Number(it.preco || 0) * Number(it.quantidade || 0));
    atualizarTotais();
  }

  function atualizarTotais() {
    const f = document.getElementById('form-pedido');
    if (!f) return;
    const retirada = valor(f, 'metodo') === 'retirada';
    const subtotal = itensPedido.reduce((s, it) => s + Number(it.preco || 0) * Number(it.quantidade || 0), 0);
    const frete = retirada ? 0 : Number(valor(f, 'frete') || 0);
    const desconto = Number(valor(f, 'desconto') || 0);
    document.getElementById('tot-subtotal').textContent = brl(subtotal);
    document.getElementById('tot-frete').textContent = retirada ? 'Grátis (retirada)' : brl(frete);
    document.getElementById('tot-desconto').textContent = '− ' + brl(desconto);
    document.getElementById('tot-total').textContent = brl(Math.max(0, subtotal + frete - desconto));
    document.getElementById('bloco-endereco').style.display = retirada ? 'none' : '';
    campo(f, 'frete').disabled = retirada;
    // campos de endereço só são obrigatórios quando há entrega
    ['rua', 'cidade'].forEach((n) => { campo(f, n).required = !retirada; });
  }

  async function paginaNovoPedido() {
    produtos = await api('GET', '/produtos');
    itensPedido = [];
    view.innerHTML = `
      ${tituloPagina('fa-cart-plus', 'Novo pedido')}
      <p class="page-sub">Registre uma venda feita fora do site (WhatsApp, loja física, Instagram...). Ela entra nos relatórios e, se quiser, baixa do estoque.</p>
      <form id="form-pedido" onsubmit="Admin.salvarPedido(event)" oninput="Admin.atualizarTotais()" onchange="Admin.atualizarTotais()">
        <div class="form-grid">
          <div class="form-card">
            <div class="form-card-title">Cliente</div>
            <div class="form-card-sub">Se o e-mail for de um cliente cadastrado, o pedido aparece na conta dele.</div>
            <div class="form-group"><label class="form-label">Nome do cliente *</label><input class="form-input" name="nome" required maxlength="120" placeholder="Nome completo"></div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">Telefone / WhatsApp</label><input class="form-input" name="telefone" data-mascara="telefone" inputmode="tel" maxlength="15" placeholder="(47) 90000-0000"></div>
              <div class="form-group"><label class="form-label">E-mail</label><input class="form-input" type="email" name="email" maxlength="160" placeholder="opcional"></div>
            </div>
          </div>
          <div class="form-card">
            <div class="form-card-title">Venda</div>
            <div class="form-card-sub">Onde e como a venda aconteceu.</div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">Canal de venda *</label><select class="form-input form-select" name="canal" required>${opcoes(CANAIS, 'whatsapp')}</select></div>
              <div class="form-group"><label class="form-label">Forma de pagamento *</label><select class="form-input form-select" name="pagamento" required>${opcoes(PAGAMENTOS, 'pix')}</select></div>
            </div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">Status</label><select class="form-input form-select" name="status">${Object.entries(STATUS).filter(([k]) => k !== 'cancelado').map(([k, v]) => `<option value="${k}" ${k === 'pago' ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
              <div class="form-group"><label class="form-label">Data da venda</label><input class="form-input" type="date" name="data" value="${hojeISO()}" max="${hojeISO()}"></div>
            </div>
          </div>
        </div>

        <div class="form-card" style="margin-top:24px;">
          <div class="form-card-title">Produtos vendidos *</div>
          <div class="form-card-sub">O preço já vem o da loja, mas você pode trocar pelo valor que realmente cobrou.</div>
          ${produtos.length ? `<div class="table-scroll"><table class="tabela-itens"><thead><tr><th style="min-width:220px;">Produto</th><th>Opção</th><th style="width:90px;">Qtd</th><th style="width:140px;">Preço vendido (un.)</th><th>Subtotal</th><th></th></tr></thead>
            <tbody id="itens-pedido"></tbody></table></div>
          <button type="button" class="btn btn-outline" style="margin-top:12px;" onclick="Admin.adicionarItem()"><i class="fas fa-plus"></i> Adicionar produto</button>
          <label class="form-check" style="margin-top:14px;"><input type="checkbox" name="baixar" checked> Baixar do estoque <span class="small-muted">(desmarque se o estoque já foi ajustado à mão)</span></label>`
            : vazio('fa-box-open', 'Cadastre produtos antes de lançar um pedido.')}
        </div>

        <div class="form-grid" style="margin-top:24px;">
          <div class="form-card">
            <div class="form-card-title">Entrega</div>
            <div class="form-card-sub">Como o produto chega ao cliente.</div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">Método de entrega *</label><select class="form-input form-select" name="metodo">${opcoes(ENTREGAS, 'retirada')}</select></div>
              <div class="form-group"><label class="form-label">Frete cobrado (R$)</label><input class="form-input" type="number" name="frete" min="0" step="0.01" value="0"></div>
            </div>
            <div id="bloco-endereco">
              <div class="form-row">
                ${JL.cep.campo({ name: 'cep', alvos: { rua: 'rua', bairro: 'bairro', cidade: 'cidade', uf: 'estado', foco: 'numero' } })}
                <div class="form-group"><label class="form-label">Número</label><input class="form-input" name="numero" maxlength="10"></div>
              </div>
              <div class="form-group"><label class="form-label">Rua / Avenida *</label><input class="form-input" name="rua" maxlength="150"></div>
              <div class="form-row">
                <div class="form-group"><label class="form-label">Complemento</label><input class="form-input" name="complemento" maxlength="60"></div>
                <div class="form-group"><label class="form-label">Bairro</label><input class="form-input" name="bairro" maxlength="60"></div>
              </div>
              <div class="form-row">
                <div class="form-group"><label class="form-label">Cidade *</label><input class="form-input" name="cidade" maxlength="80" value="${esc(loja.cidade || '')}"></div>
                <div class="form-group"><label class="form-label">Estado</label><select class="form-input form-select" name="estado">${UFS.map((u) => `<option ${u === 'SC' ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
              </div>
            </div>
          </div>
          <div class="form-card">
            <div class="form-card-title">Resumo</div>
            <div class="form-group"><label class="form-label">Desconto (R$)</label><input class="form-input" type="number" name="desconto" min="0" step="0.01" value="0"></div>
            <div class="resumo-pedido">
              <div><span>Subtotal</span><span id="tot-subtotal">R$ 0,00</span></div>
              <div><span>Frete</span><span id="tot-frete">R$ 0,00</span></div>
              <div><span>Desconto</span><span id="tot-desconto">− R$ 0,00</span></div>
              <div class="total"><span>Total</span><span id="tot-total">R$ 0,00</span></div>
            </div>
            <div class="form-group" style="margin-top:16px;"><label class="form-label">Observações</label><textarea class="form-input form-textarea" name="observacoes" style="min-height:90px;" maxlength="2000" placeholder="Ex.: cliente vai retirar sábado; pagou metade no PIX..."></textarea></div>
            <div class="form-actions">
              <button type="button" class="btn btn-ghost" onclick="Admin.navigate('pedidos')">Descartar</button>
              <button type="submit" class="btn btn-primary" ${produtos.length ? '' : 'disabled'}><i class="fas fa-check"></i> Registrar pedido</button>
            </div>
          </div>
        </div>
      </form>`;
    if (produtos.length) adicionarItem();
    atualizarTotais();
  }

  async function salvarPedido(ev) {
    ev.preventDefault();
    const f = ev.target;
    const itens = itensPedido.filter((it) => it.produtoId);
    if (!itens.length) return showToast('Adicione pelo menos um produto.', true);
    if (itens.some((it) => !(Number(it.quantidade) >= 1) || it.preco === '' || !(Number(it.preco) >= 0))) return showToast('Confira a quantidade e o preço de cada produto.', true);
    const retirada = valor(f, 'metodo') === 'retirada';
    const endereco = [[valor(f, 'rua').trim(), valor(f, 'numero').trim()].filter(Boolean).join(', '), valor(f, 'complemento').trim(), valor(f, 'bairro').trim()].filter(Boolean).join(' - ');
    const corpo = {
      cliente: { nome: valor(f, 'nome'), telefone: valor(f, 'telefone'), email: valor(f, 'email') },
      canal: valor(f, 'canal'), pagamento: valor(f, 'pagamento'), status: valor(f, 'status'), data: valor(f, 'data'),
      itens: itens.map((it) => ({ produtoId: Number(it.produtoId), modelo: it.modelo, quantidade: Number(it.quantidade), preco: Number(it.preco) })),
      entrega: retirada ? { metodo: 'retirada' } : { metodo: valor(f, 'metodo'), cep: valor(f, 'cep'), endereco, cidade: valor(f, 'cidade'), estado: valor(f, 'estado') },
      frete: retirada ? 0 : valor(f, 'frete'), desconto: valor(f, 'desconto'),
      observacoes: valor(f, 'observacoes'), baixarEstoque: campo(f, 'baixar').checked,
    };
    await comBotao(f, async () => {
      const r = await api('POST', '/pedidos', corpo);
      showToast(`Pedido ${r.codigo} registrado (${brl(r.total)}).`);
      navigate('pedidos');
    });
  }

  // ---------- Minha loja ----------
  let banners = [];
  let opcoesLink = [];
  const MAX_BANNERS = 8;

  function desenharBanners() {
    const box = document.getElementById('lista-banners');
    if (!box) return;
    const opts = (atual) => {
      const lista = atual && !opcoesLink.some(([v]) => v === atual) ? [...opcoesLink, [atual, atual]] : opcoesLink;
      return lista.map(([v, n]) => `<option value="${esc(v)}" ${v === (atual || '') ? 'selected' : ''}>${esc(n)}</option>`).join('');
    };
    box.innerHTML = banners.length ? banners.map((b, i) => `
      <div class="banner-item">
        <div class="banner-thumb"><img src="${esc(b.imagem_url)}" alt="Banner ${i + 1}"><span>${i + 1}</span></div>
        <div class="banner-campos">
          <div class="form-group"><label class="form-label">Texto sobre a imagem (opcional)</label><input class="form-input" maxlength="120" value="${esc(b.titulo || '')}" placeholder="Ex.: Promoção de inverno" oninput="Admin.bannerCampo(${i},'titulo',this.value)"></div>
          <div class="form-group"><label class="form-label">Ao clicar, levar para</label><select class="form-input form-select" onchange="Admin.bannerCampo(${i},'link',this.value)">${opts(b.link)}</select></div>
        </div>
        <div class="banner-acoes">
          <button type="button" class="action-btn" title="Subir" ${i === 0 ? 'disabled' : ''} onclick="Admin.moverBanner(${i},-1)"><i class="fas fa-arrow-up"></i></button>
          <button type="button" class="action-btn" title="Descer" ${i === banners.length - 1 ? 'disabled' : ''} onclick="Admin.moverBanner(${i},1)"><i class="fas fa-arrow-down"></i></button>
          <button type="button" class="action-btn del" title="Remover" onclick="Admin.removerBanner(${i})"><i class="fas fa-trash"></i></button>
        </div>
      </div>`).join('') : '<div class="small-muted" style="padding:8px 0 4px;">Nenhum banner. Sem banners, a loja mostra o banner padrão com o nome e a descrição.</div>';
    const add = document.getElementById('btn-banner');
    if (add) add.style.display = banners.length >= MAX_BANNERS ? 'none' : '';
  }

  async function enviarBanners(input) {
    const arquivos = [...input.files];
    input.value = '';
    const cabem = MAX_BANNERS - banners.length;
    if (arquivos.length > cabem) showToast(`No máximo ${MAX_BANNERS} banners — os demais foram ignorados.`, true);
    const rotulo = document.querySelector('#btn-banner span');
    for (const [i, arquivo] of arquivos.slice(0, cabem).entries()) {
      rotulo.textContent = `Enviando ${i + 1}...`;
      try { banners.push({ imagem_url: await subirArquivo(arquivo), titulo: '', link: '' }); } catch (e) { erroToast(e); }
    }
    rotulo.textContent = 'Adicionar banner';
    desenharBanners();
  }
  function bannerCampo(i, chave, v) { banners[i][chave] = v; }
  function moverBanner(i, d) { const j = i + d; [banners[i], banners[j]] = [banners[j], banners[i]]; desenharBanners(); }
  function removerBanner(i) { banners.splice(i, 1); desenharBanners(); }

  async function paginaMinhaLoja() {
    const [l, bs, cats] = await Promise.all([api('GET', '/loja'), api('GET', '/banners'), api('GET', '/categorias')]);
    banners = bs.map((b) => ({ imagem_url: b.imagem_url, titulo: b.titulo || '', link: b.link || '' }));
    opcoesLink = [['', 'Não leva a lugar nenhum'], ['#/categoria', 'Todos os produtos'], ['#/categoria?sort=off', 'Promoções (maior desconto)'],
      ...cats.filter((c) => !c.parent_id).flatMap((c) => [[`#/categoria/${c.slug}`, `Categoria: ${c.nome}`],
        ...cats.filter((s) => s.parent_id === c.id).map((s) => [`#/categoria/${c.slug}?sub=${s.slug}`, `Categoria: ${c.nome} › ${s.nome}`])])];
    const link = location.origin + '/loja.html?loja=' + l.slug;
    const inp = (nome, rotulo, extra = '') => `<div class="form-group"><label class="form-label">${rotulo}</label><input class="form-input" name="${nome}" value="${esc(l[nome] ?? '')}" ${extra}></div>`;
    view.innerHTML = `
      ${tituloPagina('fa-store', 'Minha loja')}
      <form id="form-loja" onsubmit="Admin.salvarLoja(event)">
        <div class="settings-card">
          <div class="settings-card-title">Endereço da sua loja</div>
          <div class="link-box"><span>${esc(link)}</span><button type="button" class="btn btn-outline btn-sm" data-link="${esc(link)}" onclick="Admin.copiar(this.dataset.link)"><i class="fas fa-copy"></i> Copiar</button></div>
          <div class="small-muted">Este é o link para enviar aos seus clientes.</div>
        </div>
        <div class="settings-card">
          <div class="settings-card-title">Informação da loja</div>
          <div class="settings-grid-2">
            ${inp('nome', 'Nome da loja *', 'required maxlength="120"')}
            ${inp('cidade', 'Cidade', 'maxlength="80"')}
          </div>
          <div class="form-group"><label class="form-label">Descrição curta</label><input class="form-input" name="descricao" value="${esc(l.descricao || '')}" maxlength="255" placeholder="Aparece no topo da loja"></div>
          <div class="settings-grid-2">
            <div class="form-group"><label class="form-label">Cor da loja</label><input class="form-input" type="color" name="cor" value="${esc(l.cor)}" style="height:40px;padding:4px;"></div>
            ${inp('whatsapp', 'WhatsApp', 'placeholder="(47) 90000-0000" data-mascara="telefone" inputmode="tel" maxlength="15"')}
          </div>
          <div class="settings-grid-2">
            <div class="form-group"><label class="form-label">Logo da loja (opcional)</label>${uploaderHTML('logo_url', l.logo_url, 'Sem logo, o nome da loja aparece no topo. JPG, PNG, WEBP ou GIF · até 3 MB')}</div>
            <div class="form-group"><label class="form-label">Favicon — ícone da aba do navegador (opcional)</label>${uploaderHTML('favicon_url', l.favicon_url, 'Imagem quadrada (ex.: 64×64), PNG ou ICO. Sem favicon, fica o ícone da JoinLoja.', { favicon: true, pequeno: true })}</div>
          </div>
        </div>
        <div class="settings-card">
          <div class="settings-card-title">Banners da página inicial <span class="small-muted" style="font-weight:500;">(carrossel)</span></div>
          <p class="small-muted" style="font-size:12px;margin:-10px 0 14px;">Os banners passam sozinhos no topo da loja, na ordem abaixo. Tamanho ideal: <b>1600 × 500 px</b> (no celular as laterais podem ser cortadas — deixe o principal no centro). Até ${MAX_BANNERS} banners.</p>
          <div id="lista-banners"></div>
          <input type="file" id="file-banner" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onchange="Admin.enviarBanners(this)">
          <button type="button" class="btn btn-outline" id="btn-banner" style="margin-top:12px;" onclick="document.getElementById('file-banner').click()"><i class="fas fa-plus"></i> <span>Adicionar banner</span></button>
        </div>
        <div class="settings-card">
          <div class="settings-card-title">Páginas da loja</div>
          <div class="form-group"><label class="form-label">Sobre a loja</label><textarea class="form-input form-textarea" name="sobre" style="min-height:110px;" maxlength="3000" placeholder="Conte a história da sua loja (aparece na página Sobre nós).">${esc(l.sobre || '')}</textarea></div>
          <div class="form-group"><label class="form-label">Entrega, trocas e devoluções</label><textarea class="form-input form-textarea" name="politica_trocas" style="min-height:110px;" maxlength="3000" placeholder="Prazos de entrega, regras de troca... (aparece na página Entrega e trocas).">${esc(l.politica_trocas || '')}</textarea></div>
        </div>
        <div class="settings-card" id="card-mp">${mpHTML(!!l.mp_conectado)}</div>
        <div class="settings-card">
          <div class="settings-card-title">Pagamento manual (Pix por chave)</div>
          <div class="form-group"><label class="form-label">Chave PIX (opcional)</label><input class="form-input" name="chave_pix" value="${esc(l.chave_pix || '')}" maxlength="120" placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória"><div class="small-muted" style="margin-top:4px;">Mostrada ao cliente que escolher PIX. O sistema registra o pedido; você confirma o pagamento e marca como "Pago".</div></div>
        </div>
        <div class="settings-card">
          <div class="settings-card-title">Frete</div>
          <div class="settings-grid-2">
            <div class="form-group"><label class="form-label">Frete padrão (R$)</label><input class="form-input" type="number" step="0.01" min="0" name="frete_padrao" value="${l.frete_padrao}"></div>
            <div class="form-group"><label class="form-label">Frete grátis acima de (R$)</label><input class="form-input" type="number" step="0.01" min="0" name="frete_gratis_acima" value="${l.frete_gratis_acima}"><div class="small-muted" style="margin-top:4px;">Use 0 para nunca cobrar frete.</div></div>
          </div>
        </div>
        <div class="salvar-fixo"><button class="btn btn-primary" type="submit"><i class="fas fa-check"></i> Salvar alterações</button></div>
      </form>`;
    atualizarPreview('logo_url');
    atualizarPreview('favicon_url');
    desenharBanners();
  }

  // ---------- Mercado Pago (pagamento online) ----------
  function mpHTML(conectado) {
    const titulo = '<div class="settings-card-title">Pagamento online — Mercado Pago</div>';
    if (conectado) {
      return `${titulo}
        <div style="display:flex;align-items:center;gap:8px;color:#17663a;font-weight:600;margin-bottom:6px;"><i class="fas fa-circle-check"></i> Conectado</div>
        <div class="small-muted" style="margin-bottom:12px;">Pix, cartão e boleto são cobrados pelo Mercado Pago e o dinheiro cai direto na sua conta. O pedido muda para "Pago" sozinho. A chave Pix manual abaixo só é usada se o pagamento online falhar.</div>
        <button type="button" class="btn btn-outline btn-sm" onclick="Admin.desconectarMP()"><i class="fas fa-link-slash"></i> Desconectar</button>`;
    }
    return `${titulo}
      <div class="small-muted" style="margin-bottom:12px;">Receba Pix, cartão e boleto direto na sua conta do Mercado Pago, com confirmação automática. Sem isso, a loja funciona no modo manual (você combina e marca como pago).</div>
      <div class="form-group"><label class="form-label">Access Token de produção</label>
        <input class="form-input" type="password" id="mp-token" autocomplete="off" spellcheck="false" placeholder="APP_USR-0000000000000000-000000-...">
        <div class="small-muted" style="margin-top:4px;">Onde pegar: <b>mercadopago.com.br/developers</b> → Suas integrações → criar aplicação → <b>Credenciais de produção</b> → Access Token. Ele fica guardado criptografado e nunca é mostrado de volta.</div></div>
      <button type="button" class="btn btn-primary btn-sm" onclick="Admin.conectarMP()"><i class="fas fa-plug"></i> Conectar Mercado Pago</button>`;
  }
  async function conectarMP() {
    const campo = document.getElementById('mp-token');
    const token = (campo && campo.value || '').trim();
    if (!token) { showToast('Cole o Access Token do Mercado Pago.', true); return; }
    try {
      const r = await api('POST', '/loja/mercadopago', { access_token: token });
      document.getElementById('card-mp').innerHTML = mpHTML(true);
      showToast('Mercado Pago conectado' + (r.conta ? ' (' + r.conta + ')' : '') + '!');
    } catch (e) { showToast(e.message, true); }
  }
  async function desconectarMP() {
    if (!confirm('Desconectar o Mercado Pago? Novos pedidos voltam ao modo manual.')) return;
    try {
      await api('DELETE', '/loja/mercadopago');
      document.getElementById('card-mp').innerHTML = mpHTML(false);
      showToast('Mercado Pago desconectado.');
    } catch (e) { showToast(e.message, true); }
  }

  async function salvarLoja(ev) {
    ev.preventDefault();
    const form = ev.target;
    const corpo = Object.fromEntries(new FormData(form).entries());
    await comBotao(form, async () => {
      await api('PUT', '/loja', corpo);
      await api('PUT', '/banners', { banners });
      loja.nome = corpo.nome;
      loja.cidade = corpo.cidade;
      loja.logo_url = corpo.logo_url;
      loja.favicon_url = corpo.favicon_url;
      armazenamento.setItem(LOJA, JSON.stringify(loja));
      desenharCabecalho();
      showToast('Configurações da loja salvas!');
    });
  }

  // ---------- Configurações (conta do lojista) ----------
  async function paginaConfiguracoes() {
    const c = await api('GET', '/conta');
    if(gestao){view.innerHTML=`<div class="page-title">Conta do lojista</div><div class="settings-card"><h2>Dados do titular</h2><p>${esc(c.nome)} · ${esc(c.email)}</p><p class="small-muted">Para alterar nome, e-mail, senha ou situação desta conta, abra Detalhes no painel da plataforma. As alterações de acesso ficam registradas no histórico administrativo.</p><a class="btn btn-primary" href="supremo.html">Voltar à administração da JoinLoja</a></div>`;return;}
    view.innerHTML = `
      <div class="page-title">Configurações</div>
      <div class="settings-tabs">
        <button class="settings-tab active" onclick="Admin.abaConfig(this,'tab-conta')">Conta</button>
        <button class="settings-tab" onclick="Admin.abaConfig(this,'tab-seguranca')">Segurança</button>
      </div>

      <div id="tab-conta">
        <form class="settings-card" onsubmit="Admin.salvarConta(event)">
          <div class="settings-card-title">Informação do perfil</div>
          <div class="settings-grid-2">
            <div class="form-group"><label class="form-label">Nome</label><input class="form-input" name="nome" value="${esc(c.nome)}" required maxlength="120"></div>
            <div class="form-group"><label class="form-label">Email</label><input class="form-input" value="${esc(c.email)}" disabled></div>
          </div>
          <button class="btn btn-primary" type="submit">Salvar alterações</button>
        </form>
      </div>

      <div id="tab-seguranca" style="display:none;">
        <form class="settings-card" onsubmit="Admin.salvarSenha(event)">
          <div class="settings-card-title">Alterar senha</div>
          <div class="settings-grid">
            ${JL.senha.campo({ name: 'atual', label: 'Senha atual' })}
            ${JL.senha.campo({ name: 'nova', label: 'Nova senha', regras: true, autocomplete: 'new-password' })}
            ${JL.senha.campo({ name: 'nova2', label: 'Confirmar nova senha', autocomplete: 'new-password' })}
          </div>
          <button class="btn btn-primary" style="margin-top:8px;" type="submit">Atualizar senha</button>
        </form>
      </div>`;
  }

  function abaConfig(el, id) {
    el.closest('.settings-tabs').querySelectorAll('.settings-tab').forEach((t) => t.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('tab-conta').style.display = id === 'tab-conta' ? 'block' : 'none';
    document.getElementById('tab-seguranca').style.display = id === 'tab-seguranca' ? 'block' : 'none';
  }

  async function salvarConta(ev) {
    ev.preventDefault();
    const f = ev.target;
    await comBotao(f, async () => {
      await api('PUT', '/conta', { nome: valor(f, 'nome') });
      user.nome = valor(f, 'nome');
      localStorage.setItem(USER, JSON.stringify(user));
      desenharCabecalho();
      showToast('Perfil atualizado!');
    });
  }

  async function salvarSenha(ev) {
    ev.preventDefault();
    const f = ev.target;
    const nova = valor(f, 'nova');
    if (!JL.senha.valida(nova)) return showToast(JL.senha.erro(nova), true);
    if (nova !== valor(f, 'nova2')) return showToast('As senhas não coincidem.', true);
    await comBotao(f, async () => {
      await api('PUT', '/senha', { atual: valor(f, 'atual'), nova });
      f.reset();
      f.querySelectorAll('[data-senha-regras]').forEach((i) => i.dispatchEvent(new Event('input', { bubbles: true })));
      sair();
      showToast('Senha atualizada. Entre novamente.');
    });
  }

  // ============================ 6) NAVEGAÇÃO ============================
  function navigate(destino) { location.hash = '#/' + destino; }

  // A rota digitada na barra de endereço existe? (#/pagina ou #/pagina/123)
  function rotaValida(hash) {
    const [pagina, arg, ...resto] = (hash || '').replace(/^#\/?/, '').split('/');
    const def = PAGINAS[pagina];
    if (!def || resto.length) return false;
    if (arg === undefined || arg === '') return true;
    return !!def.lista && /^\d{1,10}$/.test(arg);
  }

  // Troca o endereço SEM criar item no histórico e desenha a tela certa
  function redirecionar(hash, msg) {
    history.replaceState(null, '', hash);
    if (msg) showToast(msg, true);
    return rotear();
  }

  function desenharCabecalho() {
    document.getElementById('topbar-nome').textContent = loja.nome;
    document.getElementById('sidebar-nome').textContent = loja.nome;
    const icone = document.querySelector('.sidebar-brand-icon');
    if (icone) {
      const img = loja.favicon_url || loja.logo_url;
      icone.classList.toggle('com-logo', !!img);
      icone.innerHTML = img
        ? `<img src="${esc(img)}" alt="Ícone de ${esc(loja.nome)}" onerror="this.parentNode.classList.remove('com-logo');this.parentNode.innerHTML='<i class=&quot;fas fa-store&quot;></i>'">`
        : '<i class="fas fa-store"></i>';
    }
    document.getElementById('topbar-user').textContent = user.email || user.nome;
    document.getElementById('ver-loja').href = 'loja.html?loja=' + encodeURIComponent(loja.slug);
  }

  let ultimaBoa = '#/home';
  async function rotear() {
    if (location.hash.startsWith('#/validar-conta')) { desenharAuth(); authScreen.classList.add('show'); return; }
    if (!loja || !armazenamento.getItem(TOKEN)) {
      desenharAuth();
      authScreen.querySelector('.jl-conta .jl-auth-titulo')?.focus();
      return;
    }
    // Endereço inventado ou adulterado (#/qualquercoisa, #/novo-produto/abc...) → volta para onde estava
    if (!rotaValida(location.hash)) {
      const [pagina] = location.hash.replace(/^#\/?/, '').split('/');
      // ex.: #/novo-produto/abc → lista de produtos; qualquer outra coisa → a tela em que estava
      let destino = PAGINAS[pagina] && PAGINAS[pagina].lista ? '#/' + PAGINAS[pagina].lista : ultimaBoa;
      if (!rotaValida(destino)) destino = '#/home';
      history.replaceState(null, '', destino);
      if (pagina) showToast('Página não encontrada. Você continua onde estava.', true);
    }
    const [pagina, arg] = (location.hash.replace('#/', '') || 'home').split('/');
    const def = PAGINAS[pagina] || PAGINAS.home;
    const chave = PAGINAS[pagina] ? pagina : 'home';

    toggleMenu(false);
    document.querySelectorAll('.sidebar-item').forEach((i) => i.classList.remove('active'));
    const nav = document.getElementById('nav-' + (def.aba || chave));
    if (nav) nav.classList.add('active');
    document.getElementById('page-label').textContent = def.titulo;
    view.innerHTML = '<div class="table-empty"><i class="fas fa-circle-notch fa-spin"></i>Carregando...</div>';
    window.scrollTo(0, 0);
    try { await def.render(arg); ultimaBoa = location.hash || '#/home'; }
    catch (e) { view.innerHTML = vazio('fa-triangle-exclamation', esc(e.message)); }
  }

  function toggleDark() {
    const ligado = document.getElementById('dark-toggle').checked;
    document.body.classList.toggle('dark', ligado);
    localStorage.setItem('jl_dark', ligado ? '1' : '');
  }

  // Menu lateral no celular: abre/fecha como gaveta
  function toggleMenu(abrir) {
    const sidebar = document.getElementById('sidebar');
    const aberto = typeof abrir === 'boolean' ? abrir : !sidebar.classList.contains('open');
    sidebar.classList.toggle('open', aberto);
    document.getElementById('sidebar-overlay').classList.toggle('show', aberto);
  }

  function copiar(texto) {
    if (navigator.clipboard) navigator.clipboard.writeText(texto).then(() => showToast('Link copiado!'));
    else showToast(texto);
  }

  function iniciarApp() {
    authScreen.classList.remove('show');
    if(gestao){const voltar=document.querySelector('.topbar-user button');if(voltar){voltar.textContent='Voltar à plataforma';voltar.title='Voltar ao painel da administração';}}
    desenharCabecalho();
    if (!gestao) api('GET','/minhas-lojas').then(lojas => {
      const seletor = document.getElementById('seletor-loja');
      seletor.replaceChildren(...lojas.map(l => new Option(l.nome,l.id)));
      seletor.value = String(loja.id);
      seletor.hidden = lojas.length < 2;
      seletor.onchange = () => {
        const selecionada = lojas.find(l => String(l.id) === seletor.value);
        armazenamento.setItem(LOJA, JSON.stringify(selecionada));
        location.replace('admin.html');
      };
    }).catch(erroToast);
    // o login só devolve nome e slug: busca o ícone/logo para mostrar na lateral
    api('GET', '/loja').then((l) => {
      loja.logo_url = l.logo_url; loja.favicon_url = l.favicon_url;
      armazenamento.setItem(LOJA, JSON.stringify(loja));
      desenharCabecalho();
      if(!l.ativa||l.lojista_ativo===0){const aviso=document.getElementById('aviso-suspensao');if(aviso){aviso.hidden=false;aviso.textContent=l.lojista_ativo===0?'Conta do lojista desativada. A vitrine e o login do titular estão bloqueados.':'Loja suspensa pela plataforma: '+(l.motivo_suspensao||'Entre em contato com a JoinLoja.');}}
    }).catch(() => {});
    rotear();
  }

  // ---------- início ----------
  // Se o cadastro de novas lojas estiver desativado no servidor, esconde "Criar minha loja"
  fetch('/api/config').then((r) => r.json()).then((c) => {
    cadastroAberto = c.cadastroLojaAberto !== false;
    reservaHoras = Number(c.reservaHoras) || 72;
    if (!cadastroAberto && modoAuth === 'criar') modoAuth = 'entrar';
    if (!cadastroAberto && authScreen.classList.contains('show') && !authScreen.querySelector('.jl-conta')) desenharAuth();
  }).catch(() => {});
  if (localStorage.getItem('jl_dark')) { document.body.classList.add('dark'); document.getElementById('dark-toggle').checked = true; }
  window.addEventListener('hashchange', rotear);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleMenu(false); });
  if(gestao){
    if(!armazenamento.getItem(TOKEN))location.replace('supremo.html');
    else fetch('/api/supremo/lojas/'+gestao+'/gerenciar',{method:'POST',headers:cabecalhos()}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);loja=d.loja;user={...d.lojista,nome:'Administração da plataforma'};armazenamento.setItem(LOJA,JSON.stringify(loja));armazenamento.setItem(USER,JSON.stringify(user));document.getElementById('aviso-gestao').hidden=false;iniciarApp();}).catch(()=>location.replace('supremo.html'));
  }
  else if (location.hash.startsWith('#/validar-conta')) { desenharAuth(); authScreen.classList.add('show'); }
  else if (loja && user && localStorage.getItem(TOKEN)) iniciarApp();
  else { desenharAuth(); authScreen.classList.add('show'); }

  return {
    abaAuth, desenharAuth, entrar, criarLoja, sair, navigate, toggleDark, toggleMenu, copiar, filtrarLinhas, exportar,
    setAba, excluirProduto, salvarProduto, enviarImagem, removerImagem, atualizarPreview, mudouIcone, statusAuto,
    enviarFotos, moverFoto, fotoPrincipal, removerFoto,
    adicionarCaracteristica, removerCaracteristica, atualizarResumoOpcoes, atualizarFotosCaracteristicas, desenharVariantes, totaisVariantes,
    paginaCategorias, editarCategoria, salvarCategoria, excluirCategoria,
    salvarFornecedor, excluirFornecedor, mudarStatus,
    adicionarItem, removerItem, itemCampo, atualizarTotais, salvarPedido,
    salvarLoja, conectarMP, desconectarMP, enviarBanners, bannerCampo, moverBanner, removerBanner,
    abaConfig, salvarConta, salvarSenha,
  };
})();
