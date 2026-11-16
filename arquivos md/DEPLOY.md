# Colocando a JoinLoja no ar (produção)

Para o **projeto acadêmico/portfólio**, há um caminho gratuito sem cartão em
[DEPLOY-GRATUITO.md](DEPLOY-GRATUITO.md), com Node.js e banco gerenciados pelo alwaysdata.
O plano gratuito desse provedor não permite uso com fins lucrativos.

Caminho recomendado: um servidor (VPS) com **Docker**. Um comando sobe o banco, o sistema e o **HTTPS automático**.

E-mails usam o mesmo SMTP do ambiente local. Ao publicar, ajuste `PUBLIC_URL` para o domínio HTTPS real,
nunca localhost. Veja **CONFIGURAR-EMAIL.md** para configurar e testar sem alterar contas.

## O que você precisa
- Um servidor Linux (Ubuntu 22/24) com **Docker** e **Docker Compose** instalados (ex.: VPS de R$ 25–40/mês).
- Um **domínio** com o DNS (registro tipo A) apontando para o IP do servidor. Ex.: `loja.meusite.com.br`.
- As portas **80** e **443** liberadas no firewall do servidor.

## Passo a passo
1. Copie a pasta do projeto para o servidor (`scp`, Git ou FileZilla).
2. Dentro da pasta, crie o arquivo de configuração:
   ```
   cp .env.example .env
   nano .env
   ```
   Preencha: `DOMINIO`, `PUBLIC_URL=https://SEU-DOMINIO`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`
   (senhas fortes e diferentes), `JWT_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
   `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM` (remetente autorizado pelo seu provedor de e-mail).
   Porta SMTP 587 usa `SMTP_SECURE=false` com STARTTLS; porta 465 usa `SMTP_SECURE=true`.
   Em produção o envio exige conexão criptografada e valida o certificado.
   Para gerar o `JWT_SECRET`:
   ```
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
   (sem Node no servidor: `openssl rand -hex 48`)
3. Suba tudo:
   ```
   docker compose up -d --build
   ```
4. Acesse `https://SEU-DOMINIO/admin.html` → aba **Criar minha loja**, confirme o e-mail com o código de 8 números recebido
   e entre. Sua loja já está no ar em
   `https://SEU-DOMINIO/loja.html?loja=<endereço-da-sua-loja>`.
5. Se o site for de **uma loja só**: no `.env` coloque `LOJA_PADRAO=<endereço-da-sua-loja>` e
   `PERMITIR_CADASTRO_LOJA=false`, depois rode `docker compose up -d` de novo. O domínio passa a abrir direto a
   sua vitrine e ninguém mais consegue criar lojas.

O servidor **recusa ligar** se o `JWT_SECRET` for fraco/de exemplo, se a senha do banco estiver vazia,
ou se faltarem `PUBLIC_URL` HTTPS, `SMTP_HOST` ou `MAIL_FROM`.
Confira o envio real de confirmação e recuperação antes de divulgar. Em uma atualização, os usuários
precisam entrar novamente, pois as credenciais de acesso antigas são invalidadas.
`npm run setup` é bloqueado em produção. Se você importar um banco de desenvolvimento, as contas de
demonstração existentes também serão importadas; revise-as antes de publicar. A mudança de ambiente
não remove nem desativa automaticamente contas do banco.

## Dia a dia
| Tarefa | Comando |
|---|---|
| Ver o que está acontecendo (erros, pedidos) | `docker compose logs -f app` |
| Atualizar o sistema (arquivos novos) | `docker compose up -d --build` (o banco se atualiza sozinho) |
| Reiniciar | `docker compose restart app` |
| Parar tudo | `docker compose down` (os dados ficam guardados nos volumes) |

## Backup (faça toda semana — e antes de atualizar)
Banco de dados:
```
docker compose exec db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases joinloja' > backup-$(date +%F).sql
```
Fotos enviadas (volume `uploads`):
```
docker run --rm -v joinloja_uploads:/dados -v $(pwd):/backup alpine tar czf /backup/uploads-$(date +%F).tar.gz -C /dados .
```
> O nome do volume é `<nome-da-pasta>_uploads`; confira com `docker volume ls`. Guarde os backups **fora** do servidor.

Restaurar o banco: `docker compose exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < backup-AAAA-MM-DD.sql`

## Checklist antes de divulgar
- [ ] `https://SEU-DOMINIO/api/health` responde `{"status":"ok"}`
- [ ] Criou a sua loja, cadastrou categorias e produtos (com foto) e fez um pedido de teste como cliente
- [ ] Preencheu em **Minha loja**: WhatsApp, chave PIX, "Sobre", "Entrega e trocas", banners e favicon
- [ ] Desativou o cadastro de novas lojas se for loja única (`PERMITIR_CADASTRO_LOJA=false`)
- [ ] Tem rotina de backup (acima)

## Sem Docker (alternativa)
Precisa de Node 20+ (recomendado 22+) e MySQL 8 no servidor. Em `backend/`: `npm ci --omit=dev`, defina as variáveis do
`backend/.env.example` (com `NODE_ENV=production`, `JWT_SECRET` forte e `DB_PASSWORD`), e rode com um gerenciador
de processos (`npm i -g pm2 && pm2 start src/server.js --name joinloja`). Coloque Nginx ou Caddy na frente para
o HTTPS e use `TRUST_PROXY=1`. A pasta `uploads/` precisa ficar num disco que não seja apagado nas atualizações
(ou aponte `UPLOAD_DIR` para outro lugar).

## Limites atuais (bom saber)
- Os pedidos exibidos no admin são os 200 mais recentes.
- Fotos são guardadas no disco do servidor (não em nuvem). Faça backup da pasta/volume.
- O e-mail depende de um provedor SMTP configurado; o modo que exibe códigos no terminal é exclusivo de desenvolvimento.
- `RESERVA_HORAS` define o prazo de reserva de estoque (padrão: 72 horas, entre 1 e 720).
  Os pedidos antigos ainda novos recebem esse prazo contado da primeira atualização.
- Cancelar no painel não cancela nem estorna a cobrança no gateway. Pagamentos tardios, duplicados,
  estornos parciais e contestações ficam sinalizados para conferência no Mercado Pago.
- Veja **ATUALIZACAO-E-TESTES.md** para os testes de atualização, segurança e estoque.
# Administração da plataforma

Consulte `PAINEL-SUPREMO.md` para configurar a primeira conta administrativa no servidor.
As variáveis privadas `SUPREMO_EMAIL` e `SUPREMO_SENHA_HASH` são encaminhadas pelo Docker Compose.
Use um hash bcrypt entre aspas simples no `.env`; não coloque a senha em texto no frontend.

