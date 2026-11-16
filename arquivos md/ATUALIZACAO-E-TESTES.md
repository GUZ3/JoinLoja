# Atualização de segurança e correções — 05/11/2026

Para os achados e testes da revisão posterior de 16/11/2026, consulte [REVISAO-DO-PROJETO.md](REVISAO-DO-PROJETO.md).

## Antes de atualizar

Faça backup do banco `joinloja` pelo MySQL Workbench e da pasta `backend/uploads`.
O ZIP é uma cópia do código e das imagens locais; não contém o banco MySQL nem os arquivos `.env`.
Preserve os seus `.env` e não troque `JWT_SECRET` ou `MP_CRYPTO_KEY` ao atualizar: isso também
poderia exigir reconectar o Mercado Pago. Não rode `npm run reset` nem `npm run setup` para atualizar.

As tabelas se atualizam ao ligar o servidor. Contas, produtos, pedidos, cores e arquivos de marca
existentes são preservados. As contas antigas continuam confirmadas para não impedir seu acesso;
os novos cadastros precisam confirmar o e-mail. Todos precisarão fazer login novamente uma vez.

## Rodar no Windows com XAMPP

1. Ligue o MySQL no XAMPP. Use Node.js 20+ (recomendado 22 ou superior).
2. Se for uma pasta nova e ainda não tiver `backend/.env`, copie `backend/.env.example` para
   `backend/.env`. Não substitua um arquivo já configurado. O padrão do banco local é root sem senha.
3. Abra o PowerShell e execute:

   ```powershell
   cd C:\Users\Windows\Documents\JoinLoja\backend
   npm.cmd ci
   npm.cmd test
   npm.cmd run dev
   ```

4. Abra [a plataforma local](http://localhost:3000) pelo servidor, não clicando diretamente nos HTMLs.
   Se usar outra porta, adapte o endereço e `PORT`.

## E-mails: teste local e produção

Sem `SMTP_HOST`, em desenvolvimento o terminal mostra `[EMAIL LOCAL — não enviado]` e o código.
Digite os 8 números na tela da JoinLoja para testar. O código é um segredo temporário: não compartilhe
prints dele. Não aparece na resposta pública da API. Em produção esse modo é proibido.

Para enviar e-mails de verdade, acrescente ao `.env` os dados do seu provedor:

```dotenv
PUBLIC_URL=https://seu-dominio.com.br
SMTP_HOST=smtp.seu-provedor.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=seu-usuario
SMTP_PASSWORD=sua-senha-do-servico
MAIL_FROM=JoinLoja <contato@seu-dominio.com.br>
RESERVA_HORAS=72
```

Na porta 465, use `SMTP_SECURE=true`. Na 587, `false` usa STARTTLS (a conexão é promovida para
criptografada). Não desative a validação do certificado. Use um remetente autorizado pelo provedor.
No Docker, configure essas mesmas variáveis no `.env` da raiz e atualize com
`docker compose up -d --build`. O Compose agora encaminha também `PUBLIC_URL` e `MP_CRYPTO_KEY`.
O servidor verifica a presença da configuração; a entrega real deve ser conferida com seu provedor.

## Testar pela interface

1. **Cadastro:** crie uma conta de teste. Antes de confirmar o e-mail, o login deve ser recusado.
   Digite o código recebido por e-mail e entre. Reutilizar o mesmo código deve apresentar erro.
   Repita com um lojista e com um cliente na vitrine.
2. **Recuperação:** saia da conta, abra “Esqueci minha senha” e informe o e-mail. A tela deve pedir
   apenas o e-mail, nunca trocar a senha imediatamente. Digite o código recebido e escolha a nova senha
   na próxima tela. A senha antiga e a reutilização do código não devem funcionar. Códigos vencem em 10 minutos.
   Se precisar, use “Reenviar confirmação de cadastro”; há intervalo de um minuto entre envios por conta.
3. **Sessões:** entre também em uma janela anônima. Troque a senha no painel da outra janela.
   Ao tentar acessar novamente o painel na janela antiga, deve ser solicitado novo login.
   Recuperar a senha também revoga os acessos antigos de clientes.
4. **Estoque:** crie um produto de teste com 10 unidades e modelos `P,M`. Compre 2 P e 3 M.
   O estoque deve cair para 5. Cancele o pedido: deve voltar a 10. Repetir o cancelamento não deve somar de novo.
5. **Reservas:** pedidos novos têm reserva por 72 horas, configurável em `RESERVA_HORAS`.
   O servidor confere a cada minuto. Para testar o vencimento sem esperar, use o teste automatizado abaixo.
   Pedidos antigos que ainda estavam novos recebem um prazo contado a partir da atualização.
   Com gateway indisponível, a reserva permanece até ser possível conferir o pagamento.
6. **Indicadores:** pedido novo não aumenta faturamento ou “mais vendidos”. Marcar como pago aumenta;
   cancelar remove. Estornos e contestações não entram nos indicadores de receita recebida.
7. **Data:** lance uma venda manual com a data de hoje, inclusive antes do meio-dia.
   A venda deve ser aceita. Uma data futura ou inexistente, como 30 de fevereiro, deve ser recusada.
8. **Pagamentos:** faça testes com credenciais/contas de teste do Mercado Pago. Confirme aprovação,
   estorno e contestação. O painel deve apresentar os avisos. Não faça cobranças reais para validar o código.
   Cancelar um pedido aqui não faz estorno financeiro: confira e execute a operação no Mercado Pago.

Pedidos pagos após o cancelamento não são reabertos automaticamente: o estoque já pode ter sido vendido.
O painel sinaliza o caso. Confira o recebimento e atenda o cliente ou faça o estorno no Mercado Pago.
Um estorno de pedido já enviado/entregue não devolve automaticamente mercadoria ao estoque: é necessário
conferir a devolução física. Contestações também não devolvem estoque automaticamente.

## Testes automatizados

Na pasta `backend`:

```powershell
npm.cmd test
npm.cmd run test:integracao
```

O primeiro comando verifica datas, códigos com repetição em caso de colisão, limite seguro de senha,
paginação e sintaxe dos scripts. Não acessa o banco.

O segundo precisa do MySQL ligado e de permissão para criar bancos com o usuário do `.env`.
Cria um banco exclusivo `joinloja_test_<código aleatório>`, testa a API HTTP de verdade e apaga
somente esse banco ao terminar. **Não migra nem modifica o banco `joinloja`.** Os e-mails são capturados
em memória e os pagamentos são simulados; não há envio de mensagens nem cobranças reais.
Se o processo for encerrado à força, pode sobrar um banco com esse prefixo; confira o nome antes de removê-lo.

Os testes cobrem confirmação, recuperação, códigos inválidos/vencidos/reutilizados, separação entre contas,
revogação de sessões, estoque de múltiplos modelos, cancelamentos repetidos, expiração,
pagamentos/estornos/contestações, indicadores, venda manual e compatibilidade com contas existentes.

## O que mudou nos arquivos

- `backend/src/contas.js`, `codigos-conta.js`, `email.js` e `middlewares/auth.js`: códigos seguros, confirmação e versão das sessões.
- `routes/auth.routes.js`, `loja.routes.js` e `painel.routes.js`: validação das contas e correções de pedidos/indicadores.
- `estoque.js`, `reservas.js`, `mercadopago.js` e `server.js`: devolução agrupada, rotina de reservas e avisos financeiros.
- `utils.js`: códigos maiores, nova tentativa em colisões, data local e limite de senha em bytes.
- `database/schema.sql` e `migrate.js`: novas colunas e armazenamento somente do resumo criptográfico dos códigos/links antigos.
- `frontend/assets/comum/conta.js`, páginas de acesso e scripts do painel/vitrine: novos formulários e avisos.
- `pages/categoria.js`: paginação inválida ou acima do limite não esconde produtos existentes.
- `package.json`/`package-lock.json`: Nodemailer fixado e comandos dos testes, usando o testador incluído no Node.
- Exemplos de `.env`, Compose, README e DEPLOY: configuração e instruções atualizadas.

A página `plataforma.html` foi acrescentada em 06/11/2026, com fotos de Joinville, apresentação dos
recursos, vitrines da API e uma prévia da loja pública. Veja o README para acesso e arquivos.
A identidade visual e os arquivos de marca existentes foram preservados.
