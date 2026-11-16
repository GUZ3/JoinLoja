// Confere conexão e autenticação, sem enviar mensagens e sem imprimir credenciais.
require('./email').verificar().then(() => {
  console.log('Conexão e autenticação SMTP aprovadas. Nenhuma mensagem foi enviada.');
  console.log('Reinicie o servidor e teste Esqueci minha senha com uma conta cadastrada na JoinLoja.');
}).catch(e => {
  if (e.code === 'EAUTH') console.error('O servidor de e-mail recusou o acesso. Confira SMTP_USER e a senha de app em SMTP_PASSWORD.');
  else if (['EDNS', 'ENOTFOUND', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED'].includes(e.code)) console.error('Não foi possível conectar ao servidor de e-mail. Confira a internet, SMTP_HOST, SMTP_PORT e SMTP_SECURE. Código: ' + e.code);
  else console.error(e.code ? 'Falha ao verificar o e-mail. Código: ' + e.code : e.message);
  process.exitCode = 1;
});
