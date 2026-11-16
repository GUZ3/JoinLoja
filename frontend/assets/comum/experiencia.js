/* Preferência de aparência compartilhada entre entrada, painel e vitrines. */
(function () {
  function atualizarBotoes() {
    const escuro = document.body.classList.contains('dark');
    document.querySelectorAll('[data-jl-tema]').forEach(botao => {
      botao.setAttribute('aria-pressed', String(escuro));
      botao.setAttribute('aria-label', escuro ? 'Ativar tema claro' : 'Ativar tema escuro');
      const icon = botao.querySelector('i');
      if (icon) icon.className = 'fa-solid ' + (escuro ? 'fa-sun' : 'fa-moon');
    });
  }
  try { document.body.classList.toggle('dark', Boolean(localStorage.getItem('jl_dark'))); } catch { /* segue com tema padrão */ }
  document.addEventListener('click', event => {
    const atalho = event.target.closest('a.jl-skip');
    if (atalho) {
      const destino = document.getElementById((atalho.getAttribute('href') || '').slice(1));
      if (destino) { event.preventDefault(); destino.setAttribute('tabindex', '-1'); destino.focus({ preventScroll: true }); destino.scrollIntoView({ block: 'start' }); }
      return;
    }
    const botao = event.target.closest('[data-jl-tema]');
    if (!botao) return;
    const escuro = document.body.classList.toggle('dark');
    try { localStorage.setItem('jl_dark', escuro ? '1' : ''); } catch { /* sem armazenamento */ }
    const toggle = document.getElementById('dark-toggle');
    if (toggle) toggle.checked = escuro;
    atualizarBotoes();
  });
  window.addEventListener('storage', event => {
    if (event.key !== 'jl_dark') return;
    document.body.classList.toggle('dark', Boolean(event.newValue));
    const toggle = document.getElementById('dark-toggle');
    if (toggle) toggle.checked = Boolean(event.newValue);
    atualizarBotoes();
  });
  new MutationObserver(atualizarBotoes).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  atualizarBotoes();
})();
