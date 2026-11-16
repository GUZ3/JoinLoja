# Confirmar e-mail e recuperar senha com códigos

Os novos e-mails da JoinLoja enviam **um código de 8 números**, sem link de confirmação ou recuperação.
A mudança vale para o painel do lojista e para as contas de clientes em cada loja.
As alterações estão nos arquivos locais do projeto; não é necessário extrair ZIP.

## Como funciona

- Ao cadastrar a conta, a JoinLoja abre a tela para digitar o código enviado por e-mail.
- Em **Esqueci minha senha**, informe o e-mail do cadastro e clique em **Enviar código de recuperação**.
  Na próxima tela, digite o código, a nova senha e a confirmação da senha.
- Se já pediu o código e saiu da tela, informe seu e-mail e use **Já tenho um código de confirmação**
  ou **Já tenho um código de recuperação**.
- O código vale por **10 minutos**, uma única vez. Preserve zeros no início.
- Após **5 códigos incorretos** naquela solicitação, peça outro. A conta continua podendo fazer login
  normalmente se já estava confirmada; o bloqueio afeta a tentativa de confirmação/recuperação.
- Aguarde **1 minuto** entre envios. Um reenvio efetivo substitui o código anterior.
- Pode corrigir o e-mail na tela antes de reenviar. Código e e-mail precisam corresponder à conta
  e, no caso de cliente, à loja onde o cadastro foi feito.

Os códigos não ficam na URL nem são salvos no navegador. Para retomar a tela após atualizar a página,
a aba guarda apenas e-mail e finalidade da solicitação. O banco guarda um resumo criptográfico protegido
pela chave do servidor, nunca o código utilizável. Tentativas incorretas são contadas no banco.
Confirmar ou recuperar não faz login automático. Entre normalmente após a mensagem de sucesso.
Recuperar ou trocar a senha encerra as sessões anteriores e invalida as solicitações pendentes.

Links já enviados pela versão anterior continuam válidos até o prazo original ou até serem usados/invalidados.
O sistema não gera novos links de conta. Essa compatibilidade evita interromper quem já tinha um e-mail antigo.

## Rodar e testar

Se o backend não estiver rodando, na raiz do projeto:

```powershell
cd backend
npm run dev
```

Se usa `npm start`, reinicie o processo. O nodemon usado por `npm run dev` reinicia automaticamente.
A nova tabela `codigos_conta` é criada automaticamente ao iniciar. Não execute `reset` ou `setup`.
Abra `http://localhost:3000/admin.html` e atualize com **Ctrl+F5**.

1. Em uma conta existente, escolha **Esqueci minha senha** e peça o código.
2. Confira a caixa de entrada e o spam. O e-mail deve conter 8 números, sem URL de recuperação.
3. Digite os números na JoinLoja e escolha uma nova senha.
4. Entre com a nova senha. A anterior e o código já usado devem ser recusados.
5. Para testar confirmação, cadastre uma conta de teste: antes de confirmar, o login deve ser recusado;
   depois de digitar o código, o login deve funcionar. Repita com um cliente na vitrine.

Os testes automatizados usam um banco temporário e mensagens simuladas, sem enviar e-mail real:

```powershell
cd backend
npm test
npm run test:integracao
```

Conferem código com zeros, expiração, uso único, tentativas esgotadas, envio concorrente, reenvio,
separação entre contas/lojas/finalidades, falha de SMTP, compatibilidade com links antigos e revogação de sessões.
Também executam os scripts das telas com elementos simulados; a aparência no navegador requer conferência visual.

Sem SMTP, somente em desenvolvimento, os códigos aparecem no terminal com o aviso
`[EMAIL LOCAL — não enviado]`. Em produção, SMTP precisa estar configurado e o site deve usar HTTPS.
A configuração existente do Gmail continua sendo utilizada; não é necessário alterar a senha de app.

Referência de segurança: [OWASP — recuperação de senha](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
