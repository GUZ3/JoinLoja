(function(global){
  const {breadcrumb} = Store.components;
  const {formatPrice, escapeHtml} = Store.utils;

  // Texto livre escrito pelo lojista: escapa o HTML e preserva as quebras de linha
  const paragrafos = (t) => escapeHtml(t).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');

  function sobre(){
    const s = Store.data.getStore();
    return `
    ${breadcrumb([{label:'Início',href:'#/home'},{label:'Sobre nós',href:'#'}])}
    <div class="static-page">
      <h1>Sobre a ${escapeHtml(s.nome)}</h1>
      ${s.descricao ? `<p class="lead">${escapeHtml(s.descricao)}</p>` : ''}
      ${s.sobre ? paragrafos(s.sobre) : `<p>Somos uma loja de ${escapeHtml(s.cidade)}. Fique à vontade para conhecer nossos produtos${s.whatsapp ? ' ou falar com a gente pelo WhatsApp' : ''}.</p>`}
      <div class="value-grid">
        <div class="value-card"><i class="fa-solid fa-location-dot"></i><h3>Feito em ${escapeHtml(s.cidade)}</h3><p>Negócio local, com gente de verdade do outro lado.</p></div>
        <div class="value-card"><i class="fa-solid fa-receipt"></i><h3>Pedido acompanhado</h3><p>Você recebe o código do pedido e acompanha pela sua conta ou pelo WhatsApp.</p></div>
        <div class="value-card"><i class="fa-solid fa-headset"></i><h3>Atendimento próximo</h3><p>${s.whatsapp ? 'Fale com a gente pelo WhatsApp: ' + escapeHtml(s.whatsapp) : 'Estamos à disposição para ajudar.'}</p></div>
      </div>
    </div>`;
  }

  function politicas(){
    const s = Store.data.getStore();
    return `
    ${breadcrumb([{label:'Início',href:'#/home'},{label:'Entrega e trocas',href:'#'}])}
    <div class="static-page">
      <h1>Entrega e trocas</h1>
      <h2>Frete</h2>
      <ul>
        <li>Frete: ${formatPrice(s.frete_padrao)}</li>
        ${s.frete_gratis_acima>0 ? `<li>Frete grátis em compras acima de ${formatPrice(s.frete_gratis_acima)}</li>` : ''}
      </ul>
      <h2>Formas de pagamento</h2>
      ${s.pagamento_online ? '<p>PIX, cartão de crédito e boleto, pagos online com segurança pelo Mercado Pago. O pagamento é confirmado automaticamente.</p>' : `<p>PIX, cartão de crédito e boleto. Depois de finalizar o pedido, a loja combina o pagamento com você${s.whatsapp ? ' (pelo WhatsApp ' + escapeHtml(s.whatsapp) + ')' : ''}.</p>`}
      <h2>Entrega, trocas e devoluções</h2>
      ${s.politica_trocas ? paragrafos(s.politica_trocas) : '<p>Em compras feitas pela internet você tem direito de desistir em até 7 dias após o recebimento, conforme o Código de Defesa do Consumidor. Entre em contato com a loja para combinar a troca ou devolução.</p>'}
    </div>`;
  }

  // Pergunta ao servidor, de 5 em 5 segundos, se o pagamento já caiu (para quando sai da tela)
  function acompanhar(order){
    clearInterval(global.__jlPoll);
    const verificar = async () => {
      const el = document.getElementById('pg-status');
      if(!el){ clearInterval(global.__jlPoll); return; }
      try{
        const r = await Store.api.get('/pedidos/' + encodeURIComponent(order.codigo) + '/status?email=' + encodeURIComponent(order.email));
        if(r.status === 'novo' && !r.alerta_pagamento) return;
        clearInterval(global.__jlPoll);
        const inst = document.getElementById('pg-instrucao');
        if(inst) inst.remove();
        el.outerHTML = (r.alerta_pagamento || ['refunded', 'charged_back'].includes(r.mp_status))
          ? `<div class="checkout-card" role="alert">${escapeHtml(r.alerta_pagamento || 'Há uma ocorrência no pagamento. Entre em contato com a loja.')}</div>`
          : (r.status === 'cancelado')
          ? '<div class="checkout-card" role="status">Este pedido foi cancelado. Entre em contato com a loja se já fez o pagamento.</div>'
          : '<div style="margin:14px auto;max-width:460px;padding:10px 14px;border-radius:10px;background:#e8f6ec;color:#17663a;font-size:14px;font-weight:600;"><i class="fa-solid fa-circle-check"></i> Pagamento confirmado! A loja já foi avisada.</div>';
      }catch(e){ /* sem rede agora: tenta de novo no próximo ciclo */ }
    };
    global.__jlPoll = setInterval(verificar, 5000);
    setTimeout(verificar, 600);
  }

  // Tela depois de finalizar: mostra o código e como concluir o pagamento
  function pedidoConfirmado(){
    const order = Store.state.getLastOrder();
    const s = Store.data.getStore();
    if(!order){
      return `<div class="static-page" style="text-align:center;">
        ${Store.components.emptyState('fa-receipt','Nenhum pedido recente','Não encontramos um pedido para exibir.', `<a class="btn btn-dark" href="#/home">Voltar à loja</a>`)}
      </div>`;
    }
    const zap = s.whatsapp ? 'https://wa.me/55' + s.whatsapp.replace(/\D/g,'') + '?text=' + encodeURIComponent(`Olá! Fiz o pedido ${order.codigo} (${formatPrice(order.total)}) e quero combinar o pagamento.`) : null;
    let instrucao = '';
    const g = order.gateway;
    const pagoAgora = order.status === 'pago';
    if (g && g.tipo === 'erro') {
      instrucao = `<div class="checkout-card" id="pg-instrucao" role="alert"><h3>Pagamento precisa de conferência</h3><p>Não foi possível confirmar a criação da cobrança online. Seu pedido está salvo. Antes de tentar outro pagamento, fale com a loja para verificar se já existe uma cobrança no Mercado Pago.</p></div>`;
    } else if(g && g.tipo === 'pix' && /^[A-Za-z0-9+/=]*$/.test(g.qr_base64 || '')){
      instrucao = `<div class="checkout-card" id="pg-instrucao" style="text-align:left;">
        <h3><i class="fa-solid fa-qrcode"></i> Pague com PIX</h3>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px;">No app do seu banco, escolha <b>Pix → Ler QR Code</b> (ou <b>Pix copia e cola</b>) e pague <b>${formatPrice(order.total)}</b>.</p>
        ${g.qr_base64 ? `<div style="text-align:center;margin-bottom:12px;"><img alt="QR Code do PIX" src="data:image/png;base64,${g.qr_base64}" style="width:210px;height:210px;max-width:100%;border:1px solid var(--border);border-radius:10px;padding:6px;background:#fff;"></div>` : ''}
        <div class="confirm-order-id" style="margin-bottom:10px;word-break:break-all;font-size:12px;font-weight:500;">${escapeHtml(g.qr_code)}</div>
        <button class="btn btn-outline btn-sm" onclick="Store.actions.copyText(${Store.utils.jsArg(g.qr_code)}, 'Código PIX copiado!')"><i class="fa-regular fa-copy"></i> Copiar código PIX</button>
      </div>`;
    } else if(g && g.tipo === 'redirect' && /^https:\/\//.test(g.url || '')){
      instrucao = `<div class="checkout-card" id="pg-instrucao" style="text-align:left;">
        <h3><i class="fa-solid fa-lock"></i> Pagamento seguro</h3>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:10px;">Ainda não concluiu? Finalize ${order.pagamento === 'boleto' ? 'o boleto' : 'o pagamento no cartão'} no Mercado Pago.</p>
        <a class="btn btn-dark" href="${escapeHtml(g.url)}"><i class="fa-solid fa-arrow-up-right-from-square"></i> Pagar no Mercado Pago</a>
      </div>`;
    } else if(order.pagamento === 'pix' && s.chave_pix){
      instrucao = `<div class="checkout-card" style="text-align:left;">
        <h3><i class="fa-solid fa-qrcode"></i> Pague com PIX</h3>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:10px;">Faça o PIX de <b>${formatPrice(order.total)}</b> para a chave abaixo e envie o comprovante com o código do pedido.</p>
        <div class="confirm-order-id" style="margin-bottom:10px;word-break:break-all;">${escapeHtml(s.chave_pix)}</div>
        <button class="btn btn-outline btn-sm" onclick="Store.actions.copyText(${Store.utils.jsArg(s.chave_pix)}, 'Chave PIX copiada!')"><i class="fa-regular fa-copy"></i> Copiar chave</button>
      </div>`;
    } else {
      const forma = {pix:'o PIX', cartao:'o pagamento no cartão', boleto:'o boleto'}[order.pagamento] || 'o pagamento';
      instrucao = `<p>${g && g.tipo === 'erro' ? 'Não conseguimos gerar o pagamento online agora, mas seu pedido está salvo. ' : ''}A loja vai entrar em contato para combinar ${forma}.</p>`;
    }
    const online = g && ['pix', 'redirect', 'erro'].includes(g.tipo);
    const faixa = online ? `<div id="pg-status" style="margin:14px auto;max-width:460px;padding:10px 14px;border-radius:10px;background:var(--bg-soft,#f3f4f6);font-size:14px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Aguardando o pagamento…</div>` : '';
    if(online) setTimeout(() => acompanhar(order), 0);
    return `
    <div class="confirm-page">
      <div class="confirm-icon"><i class="fa-solid fa-check"></i></div>
      <h1>Pedido recebido!</h1>
      <p>Obrigado pela compra. Guarde o código do pedido:</p>
      <div class="confirm-order-id">Pedido ${escapeHtml(order.codigo)} — Total: ${formatPrice(order.total)}</div>
      ${faixa}
      ${instrucao}
      <div class="confirm-actions">
        ${zap ? `<a class="btn btn-dark" href="${zap}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Falar com a loja</a>` : ''}
        ${Store.state.isLoggedIn() ? '<a class="btn btn-outline" href="#/conta">Ver meus pedidos</a>' : ''}
        <a class="btn btn-outline" href="#/categoria">Continuar comprando</a>
      </div>
    </div>`;
  }

  function notFound(){
    return `<div class="static-page" style="text-align:center;">
      ${Store.components.emptyState('fa-compass','Página não encontrada','O endereço acessado não existe ou foi movido.', `<a class="btn btn-dark" href="#/home">Voltar à loja</a>`)}
    </div>`;
  }

  Store.router.register('sobre', {render: sobre});
  Store.router.register('politicas', {render: politicas});
  // Sem um pedido recém-feito (ex.: alguém abriu o endereço direto) não há o que confirmar
  Store.router.register('pedido-confirmado', {render: pedidoConfirmado, guard: () => Store.state.getLastOrder() ? null : {to:'#/home'}});
  Store.router.register('404', {render: notFound});
})(window);
