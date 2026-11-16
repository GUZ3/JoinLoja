# Administração da plataforma JoinLoja

Acesse `http://localhost:3000/supremo.html`. Também pode entrar pelo login normal de `admin.html`:
a conta administrativa é encaminhada automaticamente para o painel da plataforma.

A conta solicitada, `joinloja.jlle@gmail.com`, foi configurada no ambiente local com a senha informada
na conversa. A senha não aparece nos arquivos públicos nem neste documento. Troque-a em **Minha senha**
antes de publicar a plataforma ou compartilhar o computador.

## Recursos

- Visão geral com lojas, lojistas, produtos, pedidos e vendas confirmadas.
- Busca por nome ou endereço da loja, nome ou e-mail do lojista; filtro de ativas e suspensas.
- Consulta e edição do cadastro básico da loja.
- **Gerenciar** abre o painel completo da loja, com aviso de gestão administrativa. Produtos, categorias,
  pedidos, clientes, fornecedores e personalização continuam usando as rotas existentes.
- Suspensão e reativação de vitrines, com motivo registrado. O lojista continua acessando os pedidos.
  Vitrines suspensas saem da lista pública e não aceitam novas compras; consultas de cobranças anteriores
  e notificações do gateway continuam funcionando.
- Encerramento das sessões atuais de um lojista, permitindo novo login com a própria senha.
- Histórico das 100 ações administrativas mais recentes. O banco mantém também as ações mais antigas.
- Troca da senha do próprio administrador, invalidando suas sessões anteriores.
- Tema claro/escuro e layout adaptado a celular.

Em **Detalhes**, o administrador também pode alterar nome, e-mail e confirmação do cadastro do lojista,
definir uma nova senha, desativar/reativar a conta e excluir permanentemente lojas ou titulares.

## Controle das contas dos lojistas

- **Dados do lojista:** salve nome e e-mail. Ao trocar o endereço, a caixa de confirmação é desmarcada.
  Só marque **E-mail confirmado pela administração** se já verificou que o endereço pertence ao titular.
  Caso contrário, ele terá de confirmar o novo e-mail com um código antes de entrar.
  Endereços de outros lojistas ou reservados a administradores são recusados.
- **Redefinir senha:** preencha a nova senha duas vezes. A anterior é substituída; não é possível consultar
  a senha antiga. A nova senha segue as regras do sistema e não aparece no histórico nem é enviada em texto por e-mail.
- **Desativar conta:** informe um motivo. Isso bloqueia o login do titular e oculta todas as suas vitrines,
  preservando produtos, clientes e pedidos. Trocar ou recuperar uma senha não reativa a conta desativada.
- **Reativar conta:** libera o acesso. Lojas que já estavam suspensas separadamente continuam suspensas.

Alterar e-mail/confirmacão, redefinir senha ou desativar/reativar invalida os acessos e as solicitações de
recuperação anteriores. Essas alterações valem para todas as lojas pertencentes ao mesmo lojista.
A administração da plataforma continua sendo uma conta separada: editar ou excluir um lojista não altera
a conta administrativa de mesmo endereço, se houver um cadastro antigo com essa coincidência.

## Exclusão permanente

Em **Detalhes → Exclusão permanente**, escolha o alcance, digite a frase mostrada e informe **sua senha
de administrador**. A confirmação não vem preenchida. A operação apaga os dados vinculados e não pode
ser desfeita pelo painel; exporte dados e faça backup antes.

- **Somente esta loja:** disponível quando o titular tem outra loja. O cadastro e as demais lojas são preservados.
- **Lojista e todas as suas lojas:** remove o titular e os registros vinculados de todas as suas lojas.
  Para a última loja do titular, esta é a opção de exclusão; para preservar os dados, use suspensão ou desativação.
- Pedidos novos, pagos ou enviados, e cancelamentos ainda com pagamento para conferir, impedem excluir.
  Resolva essas pendências primeiro; a suspensão e a desativação continuam disponíveis nesse intervalo.
- Produtos, categorias, clientes, pedidos e imagens vinculados às lojas excluídas são removidos.
  As ações administrativas permanecem no histórico, com uma referência ao nome/endereço da loja excluída.

Não foram excluídas nem desativadas lojas reais para testar esta atualização.

## Segurança e configuração

Administradores ficam em `administradores_plataforma`, separados dos lojistas e clientes. O servidor
confere o tipo da sessão, a conta ativa e sua versão em todas as rotas administrativas.
Ter esse e-mail em um cadastro de cliente não concede acesso administrativo.

A sessão administrativa dura até 2 horas e fica apenas no armazenamento da aba do navegador. Ao abrir
uma loja pelo painel, o servidor continua identificando o administrador; nenhuma senha de lojista é usada.
As rotas exigem o token administrativo e a loja selecionada. Alterar o endereço ou os cabeçalhos do
navegador não concede a um lojista acesso à outra loja.

O arquivo privado `backend/.env` recebeu `SUPREMO_EMAIL` e `SUPREMO_SENHA_HASH` (hash bcrypt da senha).
A migração cria essa conta somente se ela ainda não existir. Inicializações seguintes **não redefinem
a senha**, não reativam uma conta desabilitada e não promovem lojistas.
Depois de criar a conta, as variáveis de criação inicial podem ser removidas; a conta permanece no banco.

Em produção, use HTTPS e siga `DEPLOY.md`. Para criar a primeira conta em um banco novo, configure
essas duas variáveis no `.env` privado da raiz. O Docker Compose as encaminha ao backend.
Coloque o hash entre aspas simples no `.env`, pois contém `$`. Não coloque a senha em texto no código.
Preserve o banco em backup: trocar essas variáveis não redefine a senha de uma conta já existente.

## Conferir no computador

1. Com MySQL e backend ligados, atualize com Ctrl+F5 e entre em `supremo.html`.
2. Confira as lojas reais em **Lojas e lojistas** e teste a busca.
3. Abra **Detalhes** e verifique o cadastro sem alterar dados de lojas reais para teste.
4. Clique em **Gerenciar**: confira o nome da loja e o aviso antes de fazer qualquer alteração.
5. Volte por **Voltar à plataforma**. Os acessos de lojistas permanecem separados.
6. Para testar suspensão e encerramento de sessões manualmente, use uma loja e conta de teste.
7. Confira o **Histórico de ações**. Para encerrar a sessão administrativa, use **Sair da administração**.

Os testes automatizados usam banco temporário e contas fictícias, sem suspender lojas reais.
Na pasta `backend`, execute `npm test` e `npm run test:integracao`.
Eles verificam login, acesso indevido, separação de lojas, gestão, suspensão, acompanhamento de pagamentos,
histórico, encerramento de sessões, mudança de senha e criação inicial sem redefinir senhas.
Também verificam troca de e-mail, revogação de códigos antigos, redefinição de senha por administrador,
desativação/reativação, duplicidade de e-mail, exclusão isolada e total, confirmação digitada,
senha administrativa, preservação do histórico e bloqueio por pedidos em andamento.
A aparência no navegador ainda requer conferência visual.

As alterações estão nos arquivos locais. Não é necessário extrair ZIP ou executar `reset`/`setup`.
