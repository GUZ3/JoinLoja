# Publicar a JoinLoja na Vultr

## Situação atual

O projeto já tem Dockerfile, docker-compose.yml e Caddyfile. O Compose executa Node.js,
MySQL e HTTPS no mesmo servidor, com volumes persistentes para banco e fotos.
A publicação depende da conta,
do servidor e do endereço público. Este guia pressupõe um servidor novo, sem outros sites.

## O que contratar e informar

- Vultr Cloud Compute com CPU compartilhada, Ubuntu 24.04 LTS x64, IPv4 público.
- Recomendo começar com 2 GB de RAM, 1 vCPU e pelo menos 25 GB de disco para poucos acessos.
  O consumo real deve ser acompanhado após a publicação; 4 GB oferece mais folga para crescimento.
- Compare o preço final de São Paulo com outras regiões no painel. Não é necessário contratar
  banco gerenciado, Kubernetes, balanceador nem painel cPanel para este projeto.
- Backup automático é opcional e acrescenta 20% ao preço da instância. Ainda precisamos de
  cópias do SQL e das fotos fora do servidor.
- Precisamos do IP público e de um domínio/subdomínio sob seu controle para o HTTPS previsto
  nesta configuração. Se ainda não tiver domínio, resolva esse endereço antes de iniciar a aplicação.
- Precisamos do SMTP já configurado localmente. As senhas são preenchidas diretamente no servidor.

Confira o total na tela antes de criar o servidor: a criação inicia a cobrança.
Desligar uma instância não encerra a cobrança; recursos precisam ser removidos quando não forem
mais necessários, depois de preservar os dados.

Fontes: [criar instância](https://docs.vultr.com/products/compute/instances/cloud-compute/provisioning),
[backups](https://docs.vultr.com/support/platform/billing/how-much-does-it-cost-to-enable-automatic-backups),
[cobrança de instâncias desligadas](https://docs.vultr.com/support/platform/billing/are-stopped-instances-still-billed-on-vultr).

## 1. Criar e acessar o servidor

No painel da Vultr, escolha Compute/Cloud Compute, CPU compartilhada, a região, Ubuntu 24.04,
o tamanho e IPv4 público. Use o nome `joinloja`. Cadastre uma chave SSH sua e selecione-a na
criação; guarde a chave privada no seu computador. Não envie chaves privadas ou senhas pelo chat.

No firewall da Vultr, associe ao servidor regras de entrada TCP:

| Porta | Origem | Uso |
|---|---|---|
| 22 | Seu IP público | Administração SSH |
| 80 | Internet | HTTP e emissão do certificado |
| 443 | Internet | HTTPS |

Não abra 3306 nem 3000: o Compose mantém banco e aplicação na rede interna.
Se habilitar IPv6, configure as regras IPv6 correspondentes. Mantenha acesso SSH ao ajustar regras.

No PowerShell, substituindo `IP_DO_SERVIDOR` pelo IP real:

```powershell
ssh root@IP_DO_SERVIDOR
```

Se sua chave não usa o nome padrão, use `ssh -i CAMINHO_DA_CHAVE root@IP_DO_SERVIDOR`.
Confira a impressão digital do servidor antes de aceitar a primeira conexão.
[Acesso SSH](https://docs.vultr.com/products/compute/instances/cloud-compute/connection/openssh).

## 2. Preparar Linux, Docker e DNS

No servidor novo, atualize os pacotes e instale Docker Engine, Buildx e Compose pelo
[repositório oficial para Ubuntu](https://docs.docker.com/engine/install/ubuntu/#install-using-the-repository).
Não é necessário instalar Node.js ou MySQL diretamente no Linux: os containers incluem ambos.

Confirme a instalação:

```sh
docker --version
docker compose version
mkdir -p /opt/joinloja
```

No provedor do domínio, crie um registro **A** para o IPv4 do servidor. Exemplo: `loja.seudominio.com.br`.
Se existir um registro AAAA, ele também precisa apontar para o IPv6 correto, ou deve ser removido
se não for utilizado. Aguarde a resolução DNS antes de iniciar o Caddy.

## 3. Enviar o código

Em outro PowerShell no computador:

```powershell
cd C:\Users\Windows\Documents\JoinLoja
ssh root@IP_DO_SERVIDOR "mkdir -p /opt/joinloja/backend"
scp -r frontend root@IP_DO_SERVIDOR:/opt/joinloja/
scp -r backend/src backend/package.json backend/package-lock.json root@IP_DO_SERVIDOR:/opt/joinloja/backend/
scp Dockerfile docker-compose.yml Caddyfile .dockerignore .env.example root@IP_DO_SERVIDOR:/opt/joinloja/
```

No servidor:

```sh
cd /opt/joinloja
test -f .env || cp .env.example .env
chmod 600 .env
nano .env
```

Preencha `DOMINIO` com o nome sem `https://`, e `PUBLIC_URL` com a origem completa HTTPS.
Preencha também `PRIVACIDADE_CONTROLADOR` e `PRIVACIDADE_EMAIL` com o nome público do responsável pela plataforma e o e-mail monitorado para pedidos dos titulares. Se houver encarregado designado, informe seu nome em `PRIVACIDADE_ENCARREGADO`.
Defina senhas fortes diferentes em `DB_PASSWORD` e `DB_ROOT_PASSWORD`. Gere o `JWT_SECRET` com:

```sh
openssl rand -hex 48
```

Preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM`
com a configuração válida usada no projeto. Para Gmail na porta 465, `SMTP_SECURE=true`.
A Vultr bloqueia a porta 25 por padrão; o projeto pode usar 465/587 com SMTP externo.
[Política SMTP](https://docs.vultr.com/support/products/compute/why-is-smtp-blocked).

Neste caminho, o banco padrão chama-se `joinloja`, com usuário `joinloja`, criado pelo Docker.
Não é necessário criar `joinlojabd` ou `zella` no painel da Vultr.
Não envie o `backend/.env` local: ele contém configurações do XAMPP.

Se forem importadas lojas existentes, use `PERMITIR_CADASTRO_LOJA=false`. Para instalação vazia,
mantenha `true` até criar sua conta e depois desative se o portfólio não aceitar novas lojas.

## 4. Decidir sobre os dados antes de publicar

Para conservar as lojas atuais, exporte o banco local em SQL e copie o conteúdo de
`backend/uploads`. A pasta bruta do XAMPP não serve para esta migração.
Importe o SQL em um banco novo e transfira as fotos ao volume `uploads`, preservando as
subpastas numéricas e permitindo escrita ao usuário `node` (UID/GID 1000).

Faça essa etapa com a aplicação parada. Primeiro execute somente `docker compose up -d db`,
aguarde o banco ficar saudável, importe e confira o resultado. A transferência MariaDB → MySQL
precisa ser validada antes de liberar o site. Preserve as cópias locais durante a homologação.
Não use `setup`, `reset` ou `docker compose down -v` para uma migração: podem apagar dados.

Importar o banco conserva usuários e hashes de senha; revise contas de demonstração.
Se preservar tokens Mercado Pago criptografados, use a chave original em `MP_CRYPTO_KEY`;
se não havia chave explícita, era usado o `JWT_SECRET` antigo. No portfólio, evite cobranças reais.

## 5. Iniciar e verificar

Quando configuração e dados estiverem prontos:

```sh
cd /opt/joinloja
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=80 app caddy
docker compose exec app npm run email:verificar
```

O comando `config --quiet` valida sem imprimir os segredos. O verificador de SMTP não envia e-mail.
O MySQL pode levar alguns minutos na primeira inicialização.

Abra `https://SEU_DOMINIO/api/health` e confirme `status: "ok"`. Verifique também apresentação,
login, confirmação por e-mail, catálogo, upload de foto e pedido de demonstração.
Reinicie os containers e confirme a persistência dos dados. Só então divulgue o endereço.

## Manutenção

Atualize o código preservando `.env` e volumes, depois use `docker compose up -d --build`.
Faça backup do banco e das fotos antes. O backup da VM complementa uma exportação SQL consistente;
guarde cópias fora da Vultr. Nunca use `down -v` em uma atualização normal.
Agende atualizações do Linux, acompanhe disco/memória e mantenha um acesso administrativo testado.

## Pendências para concluir

- Servidor criado e preço final aceito pelo usuário.
- IP, acesso SSH e domínio/DNS definidos.
- Docker instalado e configuração de produção preenchida.
- Banco e fotos migrados, ou decisão explícita por instalação vazia.
- Testes no servidor, HTTPS, e-mail e backup verificados.

Guia preparado em 16/11/2026. Nenhum recurso pago foi criado por esta preparação local.
