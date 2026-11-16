// Teste opcional de entrega. Não acessa o banco nem cria links de recuperação.
const env = require('./config/env');
const email = require('./email');
const { emailValido } = require('./utils');
const mensagem = {
  para: env.smtp.user,
  assunto: 'JoinLoja — teste de envio',
  texto: 'Este é um teste da configuração de e-mail da JoinLoja. Nenhuma senha ou dado de cliente está incluído nesta mensagem.',
};

if (!process.argv.includes('--enviar')) {
  console.log('Este comando envia uma mensagem de teste para o próprio e-mail configurado em SMTP_USER.');
  console.log('Assunto: ' + mensagem.assunto);
  console.log('Texto: ' + mensagem.texto);
  console.log('Para enviar, execute: npm.cmd run email:teste -- --enviar');
} else if (!emailValido(mensagem.para)) {
  console.error('Preencha SMTP_USER com um e-mail válido no backend/.env.');
  process.exitCode = 1;
} else {
  (async () => {
    if (await email.preparar() !== 'smtp') throw Object.assign(new Error('Configure SMTP para enviar a mensagem de teste.'), { code: 'EMAIL_CONFIG' });
    await email.enviar(mensagem);
    console.log('O serviço de e-mail aceitou a mensagem de teste. Confira a caixa de entrada e o spam.');
  })().catch(e => {
    console.error('Não foi possível enviar o teste. Código: ' + (e.code || 'EMAIL_SEND'));
    process.exitCode = 1;
  });
}
