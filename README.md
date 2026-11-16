# JoinLoja

Páginas, cada uma com um papel:

| Arquivo | Para quem | O que é |
|---|---|---|
| `frontend/index.html` | todo mundo | porta de entrada: Painel Admin ou Loja Virtual |
| `frontend/plataforma.html` | lojista interessado | apresentação da JoinLoja, recursos, prévia pública e acesso ao cadastro |
| `frontend/admin.html` | lojista | painel (o único login do sistema do lojista, dentro do próprio admin) |
| `frontend/supremo.html` | administrador da plataforma | gestão das lojas, lojistas e histórico de ações |
| `frontend/loja.html` | cliente | a vitrine: catálogo, carrinho, checkout, conta do cliente |

> Para colocar no ar (produção), veja **DEPLOY.md**.
> Para hospedar o projeto acadêmico gratuitamente, veja **[DEPLOY-GRATUITO.md](DEPLOY-GRATUITO.md)** (alwaysdata, sem cartão).
> Para administrar a plataforma, veja **PAINEL-SUPREMO.md**.
> Para enviar e-mails no computador ou no servidor, veja **CONFIGURAR-EMAIL.md**.
> Para conhecer a atualização visual e conferir as telas, veja **VISUAL-E-TESTES.md**.
> Para cadastrar tamanho, cor e outras características, fotos, preços, promoções e estoque por combinação, veja **VARIACOES-DE-PRODUTO.md**.
> Para os achados, correções e limites da revisão de 16/11/2026, veja **REVISAO-DO-PROJETO.md**.

## Rodar no seu computador (Windows + XAMPP)

1. XAMPP: **Start** só no **MySQL**.
2. No terminal, dentro de `backend`:
   ```
   copy .env.example .env   # somente se ainda não houver .env; preserve sua configuração
   npm ci
   npm run dev
   ```
3. Abra **http://localhost:3000**

O servidor **cria e atualiza o banco sozinho** toda vez que liga. Se o MySQL ainda estiver desligado, ele espera
e avisa no terminal. Se um dia quiser recomeçar do zero: `npm run reset` (apaga tudo e recria os dados de teste).

Contas de demonstração (só existem depois do `npm run setup`; senha `Demo@123`):
- Lojista: `demo@joinloja.com` ou `germanico@joinloja.com`, em `admin.html`
- Cliente: `cliente@teste.com`, dentro da loja, em "Entrar"

Use Node.js 20 ou superior (recomendado: 22+). Para atualizar uma instalação existente,
veja **ATUALIZACAO-E-TESTES.md**. Não rode `setup` ou `reset` para atualizar seus dados.
Sem SMTP configurado, somente em desenvolvimento os códigos de conta aparecem no terminal.
Novos cadastros precisam confirmar o e-mail; contas anteriores à atualização continuam acessíveis.

## Pastas

```
backend/
  .env                  configurações locais (porta, banco, segredo)
  src/
    server.js           liga o servidor (e atualiza o banco)
    app.js              segurança, rotas e arquivos do site
    routes/             auth (lojista) · painel (admin) · loja (vitrine)
    constantes.js       canais de venda, formas de pagamento e de entrega aceitos
    middlewares/        login, limites de tentativas, upload de imagem, erros
    database/           schema.sql, migrate.js, seed.js (dados de teste)
  uploads/              fotos enviadas pelos lojistas (criada sozinha)
frontend/
  index.html  admin.html  loja.html
  assets/
    comum/              comum.css, comum.js — usados pelo painel E pela vitrine:
                        tela de login padronizada, regras de senha, busca de CEP, máscaras
    admin/              admin.css, admin.js
    loja/               css/ e js/ da vitrine (uma tela por arquivo em js/pages/)
    vendor/fontawesome/ ícones (local, sem depender de CDN)
```

## Regras importantes do sistema

- **Multiloja:** as consultas privadas do lojista são delimitadas pela loja da sessão.
  Clientes também pertencem a uma loja. O papel Supremo permite administrar várias lojas com auditoria.
- **Preço e frete do pedido são calculados no servidor**; o navegador só diz quais produtos e quantos.
  A tela também envia os valores que o cliente conferiu: mudanças de preço ou frete exigem nova conferência.
- **Fotos:** enviadas como arquivo (JPG, PNG, WEBP, GIF até 3 MB; favicon também aceita ICO). O servidor confere o
  conteúdo do arquivo e só aceita imagens guardadas na própria pasta da loja. Cada produto tem até 8 fotos (a 1ª é
  a principal); categorias podem ter foto no lugar do ícone; a home tem um carrossel de até 8 banners.
- **Status do produto:** sai do estoque, sozinho (0 = Esgotado, 1–3 = Estoque baixo, mais = Disponível).
  "Ocultar da loja" é uma escolha separada do lojista.
- **Pedidos manuais:** em Pedidos → "Novo pedido" o lojista lança vendas feitas fora do site (canal, pagamento,
  entrega, preço realmente cobrado, desconto, frete). Opcionalmente baixa do estoque; cancelar devolve só se baixou.
- **Exportar:** toda tabela do painel tem o botão Exportar (CSV para Excel). Se a busca estiver filtrando, exporta
  só o que aparece.
- **CEP:** ao digitar o CEP o endereço é preenchido (ViaCEP, com BrasilAPI de reserva) e há o link "Não sei meu CEP"
  (site dos Correios).
- **Endereços digitados à mão:** rota que não existe volta para a tela anterior; tela que exige login manda para o
  login e depois devolve; produto/categoria inexistente vai para a lista de produtos.
- **Pagamento:** com Mercado Pago conectado, Pix, cartão e boleto têm integração online. Sem a conexão,
  a confirmação é manual. Cancelar no painel não executa estorno no Mercado Pago.
  Se a resposta do gateway falhar, confira a existência de uma cobrança antes de orientar outro pagamento.
  Pedidos pagos, enviados e entregues não podem retornar a etapas anteriores.
- **Estoque:** pedidos novos reservam unidades por até `RESERVA_HORAS` (padrão: 72 horas).
  Uma rotina do servidor verifica as reservas a cada minuto. Se não conseguir consultar o gateway,
  mantém a reserva até conseguir conferir. Pagamentos tardios e contestações ficam sinalizados.
- **Indicadores:** faturamento e mais vendidos contam pedidos pagos, enviados ou entregues,
  excluindo estornos, contestações e ocorrências de pagamento ainda em conferência.
- **Contas:** confirmação e recuperação com código de 8 números, válido por 10 minutos e de uso único.
  São permitidos 5 erros por código e um novo envio por minuto. Trocar ou recuperar a senha encerra
  os acessos anteriores. Veja [CODIGOS-DE-EMAIL.md](CODIGOS-DE-EMAIL.md).
- **Senhas:** mínimo de 8 caracteres com letra maiúscula, número e caractere especial (conferido na tela e no
  servidor), guardadas com hash (bcrypt). Login e cadastro têm limite de tentativas por IP. Contas antigas com
  senha fraca continuam entrando; a regra vale para novas senhas.

## O que NÃO está incluído

Cálculo de frete por CEP (o CEP hoje só preenche o endereço) e domínio próprio por loja.
O estorno financeiro é feito na conta do Mercado Pago.

## Página de apresentação

Abra **http://localhost:3000/plataforma.html** com o backend rodando. A página usa as imagens e a
identidade visual da JoinLoja e carrega as vitrines de `/api/lojas`. A Zella Informática aparece
em destaque quando cadastrada. Lojas de demonstração são identificadas; a página não inventa
depoimentos, preços ou resultados de vendas.

Os botões de cadastro abrem `admin.html?cadastro=1`, diretamente no formulário de criação de loja.
Se o cadastro estiver desativado no servidor, os botões passam a levar ao acesso do painel.
O tema claro/escuro compartilha a preferência do admin. A prévia mostra apenas uma vitrine pública,
sem acessar informações privadas do lojista. O link “Abrir a vitrine” permite navegar na loja real.

Arquivos da apresentação: `frontend/plataforma.html`, `frontend/assets/plataforma/plataforma.css`
e `frontend/assets/plataforma/plataforma.js`. As imagens enviadas foram copiadas para
`frontend/assets/marca/`; a página funciona sem depender da antiga pasta do XAMPP.

## Pagamento online (Mercado Pago)

Cada lojista conecta a **própria** conta: Painel → Minha loja → *Pagamento online — Mercado Pago* → cola o
**Access Token de produção** (mercadopago.com.br/developers → Suas integrações → Credenciais de produção).

- **Pix:** QR Code + "copia e cola" na própria loja; o pedido vira *Pago* sozinho. Pix vencido cancela o pedido e devolve o estoque.
- **Cartão e boleto:** o cliente paga na página do Mercado Pago e volta para a loja.
- O token é guardado **criptografado** (chave: `MP_CRYPTO_KEY` ou `JWT_SECRET` — se mudar a chave, os lojistas reconectam).
- Funciona em `localhost` (a tela de confirmação consulta o pagamento a cada 5 s). Em produção, defina
  `PUBLIC_URL=https://seusite.com.br` no `.env` para o Mercado Pago avisar por webhook na hora.
- Sem Mercado Pago conectado, a loja segue no modo manual de antes (chave Pix + você marca como pago).
- O banco atualiza sozinho ao ligar o servidor (novas colunas em `lojas` e `pedidos`).
