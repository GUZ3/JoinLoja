// Os links usam configuração confiável, nunca o cabeçalho Host enviado pelo visitante.
function origemPublica(valor, producao = false) {
  let url;
  try { url = new URL(String(valor || '').trim()); }
  catch { throw new Error('PUBLIC_URL precisa ser um endereço válido, como http://localhost:3000 ou https://sua-loja.com.br.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PUBLIC_URL deve conter somente http(s)://dominio e, se necessário, a porta, sem caminhos, usuário ou parâmetros.');
  }
  if (producao && (url.protocol !== 'https:' || /^(localhost|.+\.localhost|127\..*|0\.0\.0\.0|\[::1\])$/i.test(url.hostname))) {
    throw new Error('Em produção, PUBLIC_URL deve usar HTTPS e o domínio público do site, nunca localhost.');
  }
  return url.origin;
}
module.exports = { origemPublica };
