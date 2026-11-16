(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const imagemLocal = url => typeof url === 'string' && /^\/uploads\/\d+\/[a-f0-9]{24}\.(jpg|png|webp|gif|ico)$/.test(url) ? url : null;
  const slugValido = slug => typeof slug === 'string' && /^[a-z0-9-]{1,80}$/.test(slug);
  const demonstracoes = new Set(['loja-modelo', 'emporio-germanico']);
  const marca = 'assets/marca/icone-apresentacao.png';
  let lojaDestaque = null;
  let produtoDestaque = null;
  let abaPreview = 'home';
  let carregando = false;

  function foto(src, alt, classe) {
    const img = document.createElement('img');
    img.src = src; img.alt = alt; img.loading = 'lazy';
    if (classe) img.className = classe;
    img.addEventListener('error', () => {
      if (img.getAttribute('src') !== marca) img.src = marca;
    }, { once: true });
    return img;
  }
  function elemento(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto != null) el.textContent = texto;
    return el;
  }
  function icone(nome) {
    const el = elemento('i', 'fa-solid ' + nome);
    el.setAttribute('aria-hidden', 'true');
    return el;
  }
  async function buscar(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error('Não foi possível carregar os dados.');
      return await res.json();
    } finally { clearTimeout(timer); }
  }

  // O tema compartilha a preferência do painel, sem depender do JavaScript do admin.
  function aplicarTema(escuro) {
    document.documentElement.dataset.theme = escuro ? 'dark' : 'light';
    $('tema').setAttribute('aria-pressed', String(escuro));
    $('tema').setAttribute('aria-label', escuro ? 'Ativar tema claro' : 'Ativar tema escuro');
    $('tema').replaceChildren(icone(escuro ? 'fa-sun' : 'fa-moon'));
    document.querySelector('meta[name="theme-color"]').content = escuro ? '#10232b' : '#f4f8f5';
  }
  let temaEscuro = false;
  try { temaEscuro = Boolean(localStorage.getItem('jl_dark')); } catch { /* preferência indisponível */ }
  aplicarTema(temaEscuro);
  window.addEventListener('storage', ev => {
    if (ev.key === 'jl_dark') { temaEscuro = Boolean(ev.newValue); aplicarTema(temaEscuro); }
  });
  $('tema').addEventListener('click', () => {
    temaEscuro = !temaEscuro;
    aplicarTema(temaEscuro);
    try { localStorage.setItem('jl_dark', temaEscuro ? '1' : ''); } catch { /* segue sem persistir */ }
  });

  function fecharMenu() {
    $('menu-mobile').hidden = true;
    $('abrir-menu').setAttribute('aria-expanded', 'false');
    $('abrir-menu').setAttribute('aria-label', 'Abrir menu');
  }
  $('abrir-menu').addEventListener('click', () => {
    const abrir = $('menu-mobile').hidden;
    $('menu-mobile').hidden = !abrir;
    $('abrir-menu').setAttribute('aria-expanded', String(abrir));
    $('abrir-menu').setAttribute('aria-label', abrir ? 'Fechar menu' : 'Abrir menu');
  });
  $('menu-mobile').querySelectorAll('a').forEach(a => a.addEventListener('click', fecharMenu));
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !$('menu-mobile').hidden) { fecharMenu(); $('abrir-menu').focus(); }
  });
  $('ano').textContent = new Date().getFullYear();

  // A prévia usa exclusivamente a vitrine pública. Não acessa pedidos, clientes nem o painel.
  function dimensionarPreview() {
    const largura = $('preview-janela').clientWidth;
    const viewport = largura < 600 ? 390 : 1280;
    $('preview-frame').style.width = viewport + 'px';
    $('preview-frame').style.transform = `scale(${largura / viewport})`;
  }
  function atualizarPreview(aba) {
    if (!lojaDestaque) return;
    if (aba === 'produto' && !produtoDestaque) return;
    abaPreview = aba;
    document.querySelectorAll('[data-preview]').forEach(btn => {
      const ativo = btn.dataset.preview === aba;
      btn.classList.toggle('active', ativo);
      btn.setAttribute('aria-pressed', String(ativo));
    });
    const base = 'loja.html?loja=' + encodeURIComponent(lojaDestaque.slug);
    const hash = aba === 'produto' ? '#/produto/' + produtoDestaque.id : '#/' + aba;
    const src = base + hash;
    const frame = $('preview-frame');
    if (frame.getAttribute('src') !== src) frame.src = src;
    frame.title = 'Prévia da vitrine pública de ' + lojaDestaque.nome;
    frame.hidden = false;
    $('preview-aviso').hidden = true;
    $('preview-endereco').textContent = 'JoinLoja / ' + lojaDestaque.slug;
    $('preview-loja').textContent = lojaDestaque.nome;
    $('abrir-vitrine').href = src;
    $('abrir-vitrine').replaceChildren(document.createTextNode('Abrir a vitrine de ' + lojaDestaque.nome + ' '), elemento('span', '', '↗'));
    dimensionarPreview();
  }
  document.querySelectorAll('[data-preview]').forEach(btn => btn.addEventListener('click', () => atualizarPreview(btn.dataset.preview)));
  if ('ResizeObserver' in window) new ResizeObserver(dimensionarPreview).observe($('preview-janela'));
  else window.addEventListener('resize', dimensionarPreview);
  $('preview-frame').addEventListener('load', dimensionarPreview);

  function cartaoLoja(loja, catalogo) {
    const a = elemento('a', 'store-card');
    a.href = 'loja.html?loja=' + encodeURIComponent(loja.slug);
    const art = elemento('div', 'store-art');
    const demo = demonstracoes.has(loja.slug);
    art.append(elemento('span', 'store-label', demo ? 'Loja de demonstração' : 'Loja na plataforma'));
    const produtos = Array.isArray(catalogo?.produtos) ? catalogo.produtos : [];
    const fotos = produtos.map(p => imagemLocal(p.image)).filter(Boolean).slice(0, 2);
    if (fotos.length) fotos.forEach(src => art.append(foto(src, '')));
    else art.append(foto(imagemLocal(loja.logo_url) || marca, '', 'store-brand-only'));
    const copy = elemento('div', 'store-card-copy');
    const titulo = elemento('div', 'store-title');
    titulo.append(foto(imagemLocal(loja.favicon_url) || imagemLocal(loja.logo_url) || marca, '', 'store-icon'), elemento('h3', '', loja.nome));
    copy.append(titulo, elemento('p', '', loja.descricao || 'Conheça o catálogo e os produtos desta loja.'));
    const meta = elemento('div', 'store-meta');
    const cidade = elemento('span');
    cidade.append(icone('fa-location-dot'), document.createTextNode(loja.cidade || 'Loja JoinLoja'));
    meta.append(cidade, elemento('span', '', 'Visitar loja ↗'));
    copy.append(meta); a.append(art, copy);
    return a;
  }

  async function carregarLojas() {
    if (carregando) return;
    carregando = true;
    const grid = $('lojas-grid');
    grid.setAttribute('aria-busy', 'true');
    $('recarregar-lojas').hidden = true;
    try {
      const resposta = await buscar('/api/lojas');
      if (!Array.isArray(resposta)) throw new Error('Resposta inválida.');
      const lojas = resposta.filter(l => l && slugValido(l.slug) && typeof l.nome === 'string').sort((a, b) => {
        const prioridade = l => l.slug === 'zella-informatica' ? 0 : demonstracoes.has(l.slug) ? 2 : 1;
        return prioridade(a) - prioridade(b);
      }).slice(0, 6);
      if (!lojas.length) {
        grid.replaceChildren(elemento('p', 'load-message', 'As próximas vitrines estão por vir. Sua loja pode ser uma delas.'));
        $('preview-aviso').querySelector('p').textContent = 'Assim que uma loja estiver disponível, você poderá conhecer a vitrine por aqui.';
        return;
      }
      const catalogos = await Promise.all(lojas.map(async loja => {
        try { return await buscar('/api/lojas/' + encodeURIComponent(loja.slug) + '/catalogo'); }
        catch { return null; }
      }));
      grid.replaceChildren(...lojas.map((loja, i) => cartaoLoja(loja, catalogos[i])));
      lojaDestaque = lojas[0];
      const produtos = Array.isArray(catalogos[0]?.produtos) ? catalogos[0].produtos : [];
      produtoDestaque = produtos.find(p => Number.isSafeInteger(p.id) && p.id > 0) || null;
      document.querySelector('[data-preview="produto"]').disabled = !produtoDestaque;
      $('destaque-loja').href = 'loja.html?loja=' + encodeURIComponent(lojaDestaque.slug);
      $('destaque-legenda').textContent = demonstracoes.has(lojaDestaque.slug) ? 'VITRINE DE DEMONSTRAÇÃO' : 'UMA LOJA NA JOINLOJA';
      $('destaque-nome').textContent = lojaDestaque.nome;
      $('destaque-descricao').textContent = 'Conheça os produtos desta loja';
      $('destaque-imagem').src = imagemLocal(produtoDestaque?.image) || imagemLocal(lojaDestaque.logo_url) || marca;
      $('destaque-imagem').addEventListener('error', () => { $('destaque-imagem').src = marca; }, { once: true });
      atualizarPreview(abaPreview);
    } catch {
      grid.replaceChildren(elemento('p', 'load-message', 'Não foi possível carregar as lojas agora. Você pode tentar novamente.'));
      $('recarregar-lojas').hidden = false;
      $('preview-aviso').querySelector('p').textContent = 'A prévia está indisponível agora. Tente recarregar as lojas mais abaixo.';
    } finally { carregando = false; grid.setAttribute('aria-busy', 'false'); }
  }
  $('recarregar-lojas').addEventListener('click', carregarLojas);
  carregarLojas();

  buscar('/api/config').then(config => {
    if (config.cadastroLojaAberto !== false) return;
    document.querySelectorAll('[data-cadastro]').forEach(link => { link.href = 'admin.html'; link.textContent = 'Acessar o painel ↗'; });
    $('cadastro-aviso').textContent = 'O cadastro de novas lojas está temporariamente fechado. Lojistas cadastrados podem acessar o painel.';
  }).catch(() => { /* O cadastro será validado também pelo backend. */ });
})();
