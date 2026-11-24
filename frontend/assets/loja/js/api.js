/* ==========================================================================
   API — único lugar que fala com o servidor (fetch). Todo o resto do site
   chama Store.api.get/post, nunca fetch direto.
   ========================================================================== */
(function(global){
  let slug = '';
  let getToken = () => null;

  async function request(method, path, body){
    const headers = {'Content-Type':'application/json'};
    const token = getToken();
    if(token) headers.Authorization = 'Bearer ' + token;

    let res;
    try{
      const base = path.startsWith('/clientes/') ? '/api' : `/api/lojas/${encodeURIComponent(slug)}`;
      res = await fetch(base + path, {method, headers, body: body ? JSON.stringify(body) : undefined});
    }catch(e){
      throw new Error('Sem conexão com o servidor. Tente novamente.');
    }
    const data = await res.json().catch(()=>({}));
    if(!res.ok) {
      if (res.status === 401 && token && token === getToken()) Store.state.logout();
      throw Object.assign(new Error(data.error || 'Algo deu errado. Tente novamente.'),{status:res.status});
    }
    return data;
  }

  global.Store = global.Store || {};
  global.Store.api = {
    configure(lojaSlug, tokenFn){ slug = lojaSlug; getToken = tokenFn; },
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
  };
})(window);
