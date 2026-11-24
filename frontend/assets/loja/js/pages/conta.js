(function(global){
  const {breadcrumb, emptyState} = Store.components;
  const {formatPrice, escapeHtml} = Store.utils;
  let activeTab = 'pedidos';

  const STATUS = {
    novo:      ['Pedido recebido', 'badge-warning'],
    pago:      ['Pago', 'badge-success'],
    enviado:   ['Enviado', 'badge-success'],
    entregue:  ['Entregue', 'badge-success'],
    cancelado: ['Cancelado', 'badge-muted'],
  };

  function render(){
    const session = Store.state.getSession();
    return `
    ${breadcrumb([{label:'Início',href:'#/home'},{label:'Minha conta',href:'#'}])}
    <div class="account-layout">
      <nav class="account-menu">
        <button class="${activeTab==='pedidos'?'active':''}" onclick="Store.pages_.conta.setTab('pedidos')"><i class="fa-solid fa-bag-shopping"></i> Meus pedidos</button>
        <button class="${activeTab==='dados'?'active':''}" onclick="Store.pages_.conta.setTab('dados')"><i class="fa-solid fa-id-card"></i> Meus dados</button>
        <button onclick="Store.router.navigate('favoritos')"><i class="fa-solid fa-heart"></i> Favoritos</button>
        <button onclick="Store.actions.doLogout()"><i class="fa-solid fa-right-from-bracket"></i> Sair</button>
      </nav>
      <div class="account-panel" id="account-panel">
        ${activeTab==='pedidos'
          ? '<h2>Meus pedidos</h2><div id="orders-box" class="listing-count">Carregando pedidos...</div>'
          : `<h2>Meus dados</h2>
             <div class="form-row">
               <div class="form-group"><label class="form-label">Nome</label><input class="form-input" value="${escapeHtml(session.nome)}" disabled></div>
               <div class="form-group"><label class="form-label">E-mail</label><input class="form-input" value="${escapeHtml(session.email)}" disabled></div>
             </div>`}
      </div>
    </div>`;
  }

  // Depois de desenhar a página, busca os pedidos no servidor e preenche a caixa.
  async function after(){
    const box = document.getElementById('orders-box');
    if(!box) return;
    const sessao = Store.state.getSession();
    try{
      const pedidos = await Store.api.get('/meus-pedidos');
      const alvo = document.getElementById('orders-box');
      if(alvo !== box || Store.state.getSession() !== sessao) return;
      alvo.className = '';
      alvo.innerHTML = pedidos.length ? pedidos.map(p=>{
        const [rotulo, classe] = STATUS[p.status] || [p.status,'badge-muted'];
        return `<div class="order-history-row">
          <div><strong>${escapeHtml(p.codigo)}</strong>
            <div style="font-size:11px;color:var(--text-muted);">${new Date(p.criado_em).toLocaleDateString('pt-BR')} · ${p.itens.map(i=>`${i.quantidade}× ${escapeHtml(i.nome)}`).join(', ')}</div></div>
          <div><span class="badge ${classe}">${p.mp_status === 'refunded' ? 'Estornado' : p.mp_status === 'charged_back' ? 'Contestado' : p.alerta_pagamento ? 'Pagamento em conferência' : rotulo}</span>${p.alerta_pagamento ? `<p>${escapeHtml(p.alerta_pagamento)}</p>` : ''}</div>
          <div>${formatPrice(p.total)}</div>
        </div>`;
      }).join('') : emptyState('fa-receipt','Nenhum pedido ainda','Quando você comprar, seus pedidos aparecem aqui.');
    }catch(err){
      if (document.getElementById('orders-box') !== box || Store.state.getSession() !== sessao) return;
      box.textContent = err.message;
      // sessão vencida: sai e manda para o login (que devolve para cá depois)
      if(/Entre na sua conta/.test(err.message)){ Store.state.logout(); }
    }
  }

  function setTab(tab){ activeTab = tab; Store.router.render({scroll:false}); }

  Store.router.register('conta', {render, after, guard: () => Store.router.exigirLogin()});
  global.Store.pages_ = global.Store.pages_ || {};
  global.Store.pages_.conta = {setTab};
})(window);
