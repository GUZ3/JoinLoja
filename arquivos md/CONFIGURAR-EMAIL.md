# E-mail no computador e no servidor

O envio funciona nos dois lugares com a mesma configuração SMTP do Gmail. Não depende de o site
estar publicado, mas o computador ou servidor precisa ter conexão com a internet.

O Gmail `joinloja.jlle@gmail.com` é o remetente. Ele não vira automaticamente uma conta de lojista.
“Esqueci minha senha” só envia códigos para e-mails que já têm conta no painel ou na loja escolhida.
Para criar uma conta nova, use o cadastro normal. Nenhuma conta foi criada ou teve senha alterada por esta atualização.

## No computador

O arquivo é `backend/.env`. A configuração do Gmail já foi preenchida nesse arquivo; preserve a
senha de app que você salvou. Ela não faz parte dos ZIPs.

```dotenv
PUBLIC_URL=http://localhost:3000
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=joinloja.jlle@gmail.com
SMTP_PASSWORD=SUA_SENHA_DE_APP_SEM_ESPACOS
MAIL_FROM="JoinLoja <joinloja.jlle@gmail.com>"
```

`PUBLIC_URL` é o endereço público da plataforma, usado no retorno do pagamento e nas integrações.
Se mudar `PORT`, ajuste também a porta nesse endereço. A confirmação e a recuperação de conta usam
códigos de 8 números, sem depender de um link para localhost. No celular, localhost significa o próprio celular.

Para verificar a conexão sem enviar mensagens:

```powershell
cd C:\Users\Windows\Documents\JoinLoja\backend
npm.cmd run email:verificar
```

Para enviar um único e-mail de teste para o próprio Gmail configurado, sem acessar contas ou senhas da plataforma:

```powershell
npm.cmd run email:teste -- --enviar
```

O teste tem assunto “JoinLoja — teste de envio” e não inclui dados de clientes. A aceitação pelo
serviço SMTP confirma o envio ao provedor; confira a caixa de entrada e o spam para validar a entrega.

Reinicie o servidor depois de editar o `.env`: pare com Ctrl+C e execute `npm.cmd run dev`.
Atualize a página com Ctrl+F5. O backend agora carrega `backend/.env` mesmo quando iniciado a partir
da raiz do projeto, respeitando as variáveis recebidas do ambiente/Docker.

## Quando publicar

No Docker, use o `.env` da raiz conforme `DEPLOY.md`. Sem Docker, configure `backend/.env` no servidor.
Mantenha as configurações SMTP e troque o endereço para o domínio real:

```dotenv
PUBLIC_URL=https://SEU-DOMINIO.com.br
```

No Docker, preencha também `DOMINIO=SEU-DOMINIO.com.br` e as demais variáveis exigidas pelo deploy.
O Compose já encaminha o endereço público e as configurações SMTP para a aplicação.

Em produção, o sistema exige HTTPS e recusa `PUBLIC_URL` de localhost. As integrações usam somente
a origem configurada. Os códigos de conta funcionam nos dois ambientes, sem alterar o código da aplicação.

## Como interpretar as respostas

- **SMTP configurado e disponível:** uma conta cadastrada recebe o código no e-mail. A resposta não confirma
  publicamente se o cadastro existe, para proteger as contas.
- **E-mail sem conta:** não há senha para recuperar. Use o cadastro ou informe o e-mail com que criou a conta.
- **Repetição em menos de um minuto:** aguarde antes de solicitar outro código.
- **Serviço indisponível ou senha de app incorreta:** agora a tela informa a falha; não apresenta sucesso de envio.
- **Desenvolvimento sem SMTP:** a tela avisa que nenhum e-mail será enviado e o código aparece apenas no terminal.

Senhas de app do Gmail podem deixar de funcionar se forem revogadas ou se a senha principal da conta mudar.
Gere outra senha de app nesses casos e atualize somente o `.env`. Não envie senhas pelo chat nem as coloque no frontend.

## Verificações desta atualização

Os testes automatizados usam e-mails simulados e um banco temporário exclusivo. Cobrem códigos em localhost
e produção, leitura do `.env` a partir de pastas diferentes, falhas de SMTP e envio, limpeza dos códigos
de tentativas malsucedidas e manutenção das proteções de senha. Rode `npm.cmd test` e
`npm.cmd run test:integracao` na pasta backend.

Veja [CODIGOS-DE-EMAIL.md](CODIGOS-DE-EMAIL.md) para o fluxo com códigos, validade e limites de tentativas.
