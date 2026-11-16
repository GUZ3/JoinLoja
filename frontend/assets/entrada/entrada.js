(function () {
  const grid = document.getElementById('vitrine');
  const busca = document.getElementById('buscar-lojas');
  const total = document.getElementById('total-lojas');
  const retry = document.getElementById('tentar-lojas');
  const demonstracoes = new Set(['loja-modelo', 'emporio-germanico']);
  let lojas = [];
  const normalizar = texto => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function criar(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto != null) el.textContent = texto;
    return el;
  }
  function cartao(loja) {
    const a = criar('a', 'entry-store'); a.href = 'loja.html?loja=' + encodeURIComponent(loja.slug);
    a.style.setProperty('--loja', /^#[0-9a-f]{6}$/i.test(loja.cor || '') ? loja.cor : '#087fb8');
    const cover = criar('div', 'entry-store-cover');
    const logo = criar('span', 'entry-store-logo', loja.nome.trim().charAt(0).toUpperCase());
    const imagem = loja.favicon_url || loja.logo_url;
    if (typeof imagem === 'string' && /^\/uploads\/\d+\/[a-f0-9]{24}\.(jpg|png|webp|gif|ico)$/.test(imagem)) {
      const img = document.createElement('img'); img.src = imagem; img.alt = ''; img.loading = 'lazy'; img.addEventListener('error', () => logo.replaceChildren(document.createTextNode(loja.nome.trim().charAt(0).toUpperCase())), { once: true });
      logo.replaceChildren(img);
    }
    cover.append(logo);
    if (demonstracoes.has(loja.slug)) cover.append(criar('span', 'entry-demo', 'Vitrine de demonstração'));
    const body = criar('div', 'entry-store-body');
    body.append(criar('h3', '', loja.nome), criar('p', '', loja.descricao || 'Conheça a vitrine e encontre seus próximos favoritos.'));
    const meta = criar('div', 'entry-store-meta');
    const cidade = criar('span'); const pin = criar('i', 'fa-solid fa-location-dot'); pin.setAttribute('aria-hidden', 'true'); cidade.append(pin, document.createTextNode(loja.cidade || 'Loja JoinLoja'));
    const n = Math.max(0, Number(loja.produtos) || 0); meta.append(cidade, criar('span', '', n + ' produto' + (n === 1 ? '' : 's')));
    const visit = criar('div', 'entry-store-visit'); visit.append(criar('span', '', 'Conhecer a loja'), criar('span', '', '↗')); body.append(meta, visit); a.append(cover, body); return a;
  }
  function renderizar() {
    const termo = normalizar(busca.value.trim());
    const filtradas = lojas.filter(l => normalizar(l.nome + ' ' + (l.cidade || '')).includes(termo));
    total.textContent = filtradas.length + ' loja' + (filtradas.length === 1 ? '' : 's') + (termo ? ' encontrada' + (filtradas.length === 1 ? '' : 's') : ' para conhecer');
    if (filtradas.length) grid.replaceChildren(...filtradas.map(cartao));
    else grid.replaceChildren(criar('p', 'entry-empty', termo ? 'Nenhuma loja encontrada. Tente outro nome ou limpe a busca.' : 'As primeiras vitrines estão a caminho. Volte em breve para conhecer.'));
  }
  async function carregar() {
    retry.hidden = true; grid.setAttribute('aria-busy', 'true');
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const r = await fetch('/api/lojas', { signal: controller.signal });
      if (!r.ok) throw new Error(); const data = await r.json(); if (!Array.isArray(data)) throw new Error();
      lojas = data.filter(l => l && typeof l.nome === 'string' && /^[a-z0-9-]{1,80}$/.test(l.slug)).sort((a, b) => Number(demonstracoes.has(a.slug)) - Number(demonstracoes.has(b.slug)));
      renderizar();
    } catch { total.textContent = ''; grid.replaceChildren(criar('p', 'entry-empty', 'Não conseguimos carregar as lojas agora. Tente novamente em instantes.')); retry.hidden = false; }
    finally { clearTimeout(timer); grid.setAttribute('aria-busy', 'false'); }
  }
  busca.addEventListener('input', renderizar); retry.addEventListener('click', carregar);
  document.getElementById('ano-entrada').textContent = new Date().getFullYear();
  carregar();
})();
