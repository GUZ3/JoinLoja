# JoinLoja no alwaysdata Free

Caminho escolhido para publicar o **projeto acadêmico/portfólio**, sem precisar manter o computador ligado.
Conta informada: `joinloja`. Banco desejado: `joinlojabd`. Usuário desejado: `zella`.
Confirme no painel o nome completo de cada um: a hospedagem pode acrescentar o prefixo da conta.
O endereço esperado, se esse for o identificador da conta, é `https://joinloja.alwaysdata.net`.

## O plano escolhido

O plano Free tem 1 GB de disco, 256 MB de RAM e 1/4 de CPU. O espaço é compartilhado entre
arquivos, banco e e-mails. É exclusivo para uso sem fins lucrativos, usando o endereço
`alwaysdata.net` da conta. Não permite serviços separados em segundo plano; configure a
JoinLoja como **site Node.js**. [Plano e restrições oficiais](https://help.alwaysdata.com/en/docs/admin-billing/billing/public-cloud-prices/).

É possível usar a conta sem cartão, com filtros adicionais e limitações para o SMTP do provedor.
[Modo restrito](https://help.alwaysdata.com/en/docs/admin-billing/profile/restricted-mode/).
A configuração abaixo usa o SMTP externo já utilizado pela JoinLoja, que deve ser verificado no servidor.

O site poderá receber acessos com o seu computador desligado, sujeito aos limites e à disponibilidade
do serviço. Não há promessa de funcionamento sem interrupções. Entre periodicamente no painel:
contas com menos de um ano precisam de acesso à administração a cada 120 dias para evitar suspensão.
[Política de inatividade](https://help.alwaysdata.com/en/docs/admin-billing/profile/alerts-notifications/).

## 1. Preparar a conta e o banco

1. Entre em [admin.alwaysdata.com](https://admin.alwaysdata.com/). Se necessário,
   [crie uma conta Free](https://www.alwaysdata.com/en/register/?p=2012) e confirme o e-mail.
2. Em **Environment → Node.js**, escolha **22**.
3. Em **Databases → MySQL**, crie o banco com o sufixo `joinlojabd` e o usuário com o sufixo `zella`.
   Defina uma senha forte no próprio painel e dê ao usuário **All privileges apenas nesse banco**.
4. Anote os nomes completos e o servidor informados. Exemplos, sujeitos ao que o painel mostrar:

   | Campo | Exemplo |
   |---|---|
   | `DB_HOST` | `mysql-joinloja.alwaysdata.net` |
   | `DB_NAME` | `joinloja_joinlojabd` |
   | `DB_USER` | `joinloja_zella` |
   | `DB_PORT` | `3306` |

O serviço é MariaDB, compatível com o banco usado neste projeto. As tabelas serão criadas e
atualizadas na primeira inicialização. `DB_AUTO_CREATE=false` evita que a aplicação tente criar
o próprio banco fora do painel. [Banco no alwaysdata](https://help.alwaysdata.com/en/docs/web-hosting/databases/mariadb/).

## 2. Enviar o código

Para conservar as lojas já cadastradas, veja a seção de migração antes de iniciar o site.

Em **Remote access → SSH/SFTP**, confira o servidor, o usuário e a impressão digital da chave SSH.
Nos exemplos abaixo, o usuário SSH é `joinloja`; ele é diferente do usuário do banco.
Se o painel mostrar outro usuário, substitua-o nos comandos.
[Acesso SSH oficial](https://help.alwaysdata.com/en/docs/web-hosting/remote-access/ssh/).

No PowerShell do computador, envie o código e o exemplo de configuração:

```powershell
cd C:\Users\Windows\Documents\JoinLoja
ssh joinloja@ssh-joinloja.alwaysdata.net "mkdir -p joinloja/backend joinloja/deploy joinloja-uploads"
scp -r frontend joinloja@ssh-joinloja.alwaysdata.net:joinloja/
scp -r backend/src backend/package.json backend/package-lock.json joinloja@ssh-joinloja.alwaysdata.net:joinloja/backend/
scp deploy/alwaysdata.env.example joinloja@ssh-joinloja.alwaysdata.net:joinloja/deploy/
ssh joinloja@ssh-joinloja.alwaysdata.net
```

Na primeira conexão, confira a impressão digital com o painel antes de aceitar.
Digite a senha SSH diretamente no terminal quando solicitada; ela não aparece enquanto você digita.

Os próximos comandos são executados **no servidor Linux**, depois do `ssh`:

```sh
cd /home/joinloja/joinloja/backend
node --version
npm ci --omit=dev --no-audit --no-fund
```

Confirme que `node --version` mostra a versão 22 selecionada no painel. Não é necessário Docker,
Apache, PM2 nem um repositório GitHub para este caminho. O próprio provedor gerencia o processo web.

## 3. Configurar o ambiente no servidor

Ainda no servidor:

```sh
cd /home/joinloja/joinloja/backend
test -f .env || cp ../deploy/alwaysdata.env.example .env
chmod 600 .env
nano .env
```

Preencha os valores abaixo usando o [modelo](deploy/alwaysdata.env.example):

| Variável | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Valores reais do painel |
| `DB_AUTO_CREATE` | `false` |
| `PUBLIC_URL` | `https://joinloja.alwaysdata.net` |
| `PRIVACIDADE_CONTROLADOR`, `PRIVACIDADE_EMAIL` | Nome público do responsável pela plataforma e e-mail monitorado que recebe solicitações dos titulares |
| `PRIVACIDADE_ENCARREGADO` | Nome público do encarregado, se designado |
| `UPLOAD_DIR` | `/home/joinloja/joinloja-uploads` |
| `TRUST_PROXY` | `1` |
| `JWT_SECRET` | Segredo aleatório gerado abaixo |
| `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Configuração de e-mail já utilizada no projeto |

Troque também `SUA_CONTA` por `joinloja` em todos os campos do modelo.
**Não defina `PORT=3000`, `HOST` ou `IP` nesse arquivo:** o processo web recebe o endereço e a porta do provedor.
O código foi preparado para usar esses valores automaticamente.
[Configuração Node.js do provedor](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/).

Gere um segredo no terminal do servidor e copie-o para `JWT_SECRET`:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use os mesmos dados SMTP válidos do seu `backend/.env` local, preenchendo-os diretamente no
servidor. Não copie o arquivo local inteiro, pois contém configurações de desenvolvimento.
O Gmail requer a senha de app, não a senha normal da conta. Veja [CONFIGURAR-EMAIL.md](CONFIGURAR-EMAIL.md).
No nano, salve com Ctrl+O, Enter e saia com Ctrl+X. Depois confira a configuração e a conexão SMTP:

```sh
node -e "require('./src/config/env').validarProducao(); console.log('Configuração de produção válida')"
npm run email:verificar
```

O segundo comando autentica no SMTP sem enviar e-mail. A confirmação de entrega deve ser feita
no cadastro normal do site. Para habilitar o painel Supremo, siga [PAINEL-SUPREMO.md](PAINEL-SUPREMO.md).

## 4. Criar o site Node.js

Em **Web → Sites**, edite o site padrão que usa `joinloja.alwaysdata.net` ou crie um site se ainda
não existir. Não deixe dois sites disputando o mesmo endereço.

| Campo | Valor |
|---|---|
| Nome | `JoinLoja` |
| Endereço | `joinloja.alwaysdata.net` |
| Tipo | `Node.js` |
| Comando | `node /home/joinloja/joinloja/backend/src/server.js` |
| Diretório de trabalho | `/home/joinloja/joinloja/backend` |

Mantenha o IP e a porta atribuídos pelo alwaysdata. Ative o redirecionamento para HTTPS nas opções
SSL do site e salve. Se houver alterações no `.env` depois disso, reinicie o site pelo painel.
Não selecione o tipo de site estático: o frontend é servido pelo backend.

## 5. Conferir a publicação

Abra os endereços após salvar o site:

- `https://joinloja.alwaysdata.net/api/health` — deve responder com `status: "ok"` e a hora.
- `https://joinloja.alwaysdata.net/plataforma.html` — apresentação do projeto.
- `https://joinloja.alwaysdata.net/admin.html` — painel e cadastro.

Cadastre uma loja de demonstração, confirme o código recebido por e-mail, envie uma foto e abra
a vitrine. Reinicie o site pelo painel e confira que o cadastro e a foto continuam disponíveis.
Depois, defina `PERMITIR_CADASTRO_LOJA=false` e reinicie para deixar só as lojas do portfólio.
Use dados fictícios e pedidos de demonstração, sem cobranças reais.

Se houver erro de inicialização, consulte os logs em `/home/joinloja/admin/logs/sites`:

| Erro | Conferir |
|---|---|
| `Access denied` | Usuário, senha e permissão no banco correto |
| `Unknown database` | Nome completo do banco criado no painel |
| `Connection to upstream refused` | Comando, Node.js, `.env`, IP/porta e log de inicialização |
| `Cannot find module` | Execução de `npm ci --omit=dev` na pasta backend |
| Falha de e-mail | Senha de app, remetente e resultado de `npm run email:verificar` |
| Fotos antigas não aparecem | Cópia de `backend/uploads` para `UPLOAD_DIR`, mantendo subpastas |

## Migrar as lojas e fotos que já estão no computador

Para manter o catálogo atual, transfira **banco e fotos juntos**, antes do primeiro uso público.
O ZIP de código sozinho inicia uma instalação sem os dados locais.

1. No phpMyAdmin do XAMPP, selecione o banco `joinloja` e exporte em SQL, com estrutura e dados,
   sem instruções `CREATE DATABASE` ou `USE joinloja`. Use somente dados adequados ao portfólio.
2. No phpMyAdmin do alwaysdata, selecione o banco novo correto e importe o SQL **antes de iniciar
   o site**. Essa instrução pressupõe um banco vazio: não importe sobre dados existentes sem backup.
3. Por SFTP, copie **o conteúdo** de `backend/uploads/` para `/home/joinloja/joinloja-uploads/`,
   mantendo as subpastas numéricas das lojas. Ex.: `backend/uploads/4/foto.webp` vira
   `/home/joinloja/joinloja-uploads/4/foto.webp`.
4. Revise contas de demonstração e remova credenciais reais de pagamento do ambiente de portfólio.
   Importar o banco também importa as contas e os hashes de senha existentes.
5. Se houver tokens Mercado Pago a preservar em outro ambiente autorizado, mantenha em
   `MP_CRYPTO_KEY` a chave usada no ambiente original. Ela pode ser a chave explícita do Mercado Pago,
   o segredo JWT usado ao conectar a loja ou, em desenvolvimento, o conteúdo de `backend/.env.chave-local`.
   Se houver lojas com chaves de origens diferentes, reconecte as credenciais dessas lojas no painel.

Nunca envie a pasta de dados brutos do XAMPP, arquivos `.ibd`/`.frm` ou os backups do projeto para
uma pasta pública. O SQL exportado contém dados privados: mantenha-o fora de `frontend` e `uploads`.
Não rode `setup` nem `reset` para migrar: essas rotinas não são uma atualização dos dados.

## Atualizações e cópias de segurança

Reenvie os arquivos da seção 2. Execute `npm ci --omit=dev` quando as dependências
mudarem e reinicie o site no painel. As migrações de tabelas são automáticas.

Guarde cópias do SQL e da pasta `joinloja-uploads` fora da hospedagem antes de atualizações.
Os backups de três dias do plano ajudam, mas não substituem sua cópia. Acompanhe o uso de disco e
memória no painel; se atingir o limite, será necessário reduzir o conteúdo ou mudar de plano.

## Por que não Render gratuito para esta versão

O Render Free suspende o processo após 15 minutos sem acessos, não oferece disco persistente e
bloqueia as portas SMTP comuns. A JoinLoja usa fotos no disco e SMTP, portanto exigiria trocar
essas partes e separar o banco. [Limitações oficiais do Render](https://render.com/docs/free).

Condições dos provedores conferidas em 16/11/2026; confirme os valores no painel ao contratar.
