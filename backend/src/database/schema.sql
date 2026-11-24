-- JoinLoja — estrutura do banco (MySQL / MariaDB)
-- Aplicado AUTOMATICAMENTE sempre que o servidor liga (CREATE TABLE IF NOT EXISTS: seguro rodar de novo).
-- Colunas novas em bancos antigos são adicionadas por src/database/migrate.js.
--
-- Multiloja: quase toda tabela tem "loja_id". É isso que separa os dados de
-- cada loja dentro do mesmo banco.

CREATE TABLE IF NOT EXISTS lojistas (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  nome        VARCHAR(120) NOT NULL,
  email       VARCHAR(160) NOT NULL UNIQUE,
  senha_hash  VARCHAR(100) NOT NULL,
  versao_sessao INT NOT NULL DEFAULT 1,
  ativo TINYINT(1) NOT NULL DEFAULT 1,
  email_confirmado TINYINT(1) NOT NULL DEFAULT 1,
  criado_em   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lojas (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  lojista_id         INT NOT NULL,
  nome               VARCHAR(120) NOT NULL,
  slug               VARCHAR(80)  NOT NULL UNIQUE,
  descricao          VARCHAR(255) NULL,
  cor                VARCHAR(7)   NOT NULL DEFAULT '#00A8E8',
  logo_url           VARCHAR(500) NULL,
  whatsapp           VARCHAR(30)  NULL,
  cidade             VARCHAR(80)  NOT NULL DEFAULT 'Joinville',
  frete_padrao       DECIMAL(10,2) NOT NULL DEFAULT 19.90,
  frete_gratis_acima DECIMAL(10,2) NOT NULL DEFAULT 99.00,
  sobre              TEXT NULL,           -- página "Sobre nós"
  politica_trocas    TEXT NULL,           -- página "Entrega e trocas"
  chave_pix          VARCHAR(120) NULL,   -- mostrada ao cliente que escolhe PIX
  favicon_url        VARCHAR(500) NULL,   -- ícone da aba do navegador (vazio = o da JoinLoja)
  mp_access_token    TEXT NULL,           -- token do Mercado Pago do lojista, CRIPTOGRAFADO (nunca sai pela API)
  ativa              TINYINT(1) NOT NULL DEFAULT 1,
  motivo_suspensao    VARCHAR(255) NULL,
  criado_em          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (lojista_id) REFERENCES lojistas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS categorias (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  loja_id    INT NOT NULL,
  parent_id  INT NULL,                       -- preenchido = é subcategoria
  nome       VARCHAR(80) NOT NULL,
  slug       VARCHAR(80) NOT NULL,
  icone      VARCHAR(60) NOT NULL DEFAULT 'fa-tag',
  cor        VARCHAR(7)  NOT NULL DEFAULT '#00A8E8',
  imagem_url VARCHAR(500) NULL,               -- foto no lugar do ícone (opcional)
  UNIQUE KEY uq_cat_loja_slug (loja_id, slug),
  FOREIGN KEY (loja_id)   REFERENCES lojas(id) ON DELETE CASCADE,
  FOREIGN KEY (parent_id) REFERENCES categorias(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS produtos (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  loja_id       INT NOT NULL,
  categoria_id  INT NULL,
  nome          VARCHAR(160) NOT NULL,
  descricao     TEXT NULL,
  preco         DECIMAL(10,2) NOT NULL,
  preco_antigo  DECIMAL(10,2) NULL,
  estoque       INT NOT NULL DEFAULT 0,
  versao        INT NOT NULL DEFAULT 1,
  variacoes_ativas TINYINT(1) NOT NULL DEFAULT 0,
  icone         VARCHAR(60) NOT NULL DEFAULT 'fa-box',
  imagem_url    VARCHAR(500) NULL,                       -- foto principal (= 1ª de produto_imagens)
  modelos       VARCHAR(255) NOT NULL DEFAULT 'Único',   -- separados por vírgula
  opcoes_json   TEXT NULL,                               -- grupos como Tamanho e Cor
  ativo         TINYINT(1) NOT NULL DEFAULT 1,
  criado_em     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_produtos_loja (loja_id, ativo),
  FOREIGN KEY (loja_id)      REFERENCES lojas(id) ON DELETE CASCADE,
  FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Todas as fotos do produto, na ordem da galeria. A primeira também fica em produtos.imagem_url.
CREATE TABLE IF NOT EXISTS produto_imagens (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  produto_id  INT NOT NULL,
  url         VARCHAR(500) NOT NULL,
  ordem       INT NOT NULL DEFAULT 0,
  INDEX idx_img_produto (produto_id, ordem),
  FOREIGN KEY (produto_id) REFERENCES produtos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Carrossel da página inicial da vitrine
CREATE TABLE IF NOT EXISTS banners (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  loja_id     INT NOT NULL,
  imagem_url  VARCHAR(500) NOT NULL,
  titulo      VARCHAR(120) NULL,          -- texto opcional sobre a imagem
  link        VARCHAR(255) NULL,          -- só endereços internos da loja (#/...)
  ordem       INT NOT NULL DEFAULT 0,
  INDEX idx_banner_loja (loja_id, ordem),
  FOREIGN KEY (loja_id) REFERENCES lojas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contas_clientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  email VARCHAR(160) COLLATE utf8mb4_bin NOT NULL UNIQUE,
  senha_hash VARCHAR(100) NOT NULL,
  versao_sessao INT NOT NULL DEFAULT 1,
  email_confirmado TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS clientes (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  loja_id     INT NOT NULL,
  nome        VARCHAR(120) NOT NULL,
  email       VARCHAR(160) NOT NULL,
  senha_hash  VARCHAR(100) NOT NULL,
  versao_sessao INT NOT NULL DEFAULT 1,
  email_confirmado TINYINT(1) NOT NULL DEFAULT 0,
  criado_em   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cliente_loja_email (loja_id, email),   -- cada loja tem seus clientes
  FOREIGN KEY (loja_id) REFERENCES lojas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pedidos (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  loja_id          INT NOT NULL,
  cliente_id       INT NULL,
  codigo           VARCHAR(20) NOT NULL UNIQUE,
  subtotal         DECIMAL(10,2) NOT NULL,
  frete            DECIMAL(10,2) NOT NULL DEFAULT 0,
  desconto         DECIMAL(10,2) NOT NULL DEFAULT 0,
  total            DECIMAL(10,2) NOT NULL,
  status           ENUM('novo','pago','enviado','entregue','cancelado') NOT NULL DEFAULT 'novo',
  forma_pagamento  VARCHAR(30) NOT NULL,
  nome_cliente     VARCHAR(120) NOT NULL,
  email_cliente    VARCHAR(160) NOT NULL,
  telefone         VARCHAR(30) NOT NULL,
  endereco         VARCHAR(255) NOT NULL,
  cidade           VARCHAR(80) NOT NULL,
  estado           VARCHAR(2)  NOT NULL,
  cep              VARCHAR(12) NOT NULL,
  canal            VARCHAR(30) NOT NULL DEFAULT 'loja_virtual',  -- onde a venda aconteceu
  metodo_entrega   VARCHAR(30) NOT NULL DEFAULT 'entrega',
  observacoes      TEXT NULL,
  mp_payment_id    VARCHAR(40) NULL,    -- pagamento no Mercado Pago (Pix)
  mp_status        VARCHAR(30) NULL,    -- último status informado pelo Mercado Pago
  alerta_pagamento VARCHAR(255) NULL,
  expira_em        DATETIME NULL,
  rever_reserva_em DATETIME NULL,
  baixou_estoque   TINYINT(1) NOT NULL DEFAULT 1,   -- se descontou do estoque (cancelar devolve só nesse caso)
  criado_em        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pedidos_loja_data (loja_id, criado_em),
  FOREIGN KEY (loja_id)    REFERENCES lojas(id) ON DELETE CASCADE,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tentativas_checkout (
  loja_id INT NOT NULL,
  chave CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  resumo CHAR(64) CHARACTER SET ascii NOT NULL,
  pedido_id INT NULL,
  resposta MEDIUMTEXT NULL,
  cobranca_pendente_em DATETIME NULL,
  PRIMARY KEY (loja_id, chave),
  FOREIGN KEY (loja_id) REFERENCES lojas(id) ON DELETE CASCADE,
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pedido_itens (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  pedido_id   INT NOT NULL,
  produto_id  INT NULL,
  nome        VARCHAR(160) NOT NULL,     -- copiado no momento da compra
  modelo      VARCHAR(255) NOT NULL,
  preco       DECIMAL(10,2) NOT NULL,    -- preço pago (não muda se o produto mudar depois)
  quantidade  INT NOT NULL,
  variacao_id INT NULL,
  sku VARCHAR(80) NULL,
  FOREIGN KEY (pedido_id)  REFERENCES pedidos(id)  ON DELETE CASCADE,
  FOREIGN KEY (produto_id) REFERENCES produtos(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fornecedores (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  loja_id      INT NOT NULL,
  codigo       VARCHAR(30)  NULL,
  nome         VARCHAR(120) NOT NULL,
  documento    VARCHAR(20)  NULL,           -- CNPJ ou CPF
  cep          VARCHAR(12)  NULL,
  endereco     VARCHAR(255) NULL,
  complemento  VARCHAR(120) NULL,
  estado       VARCHAR(2)   NULL,
  cidade       VARCHAR(80)  NULL,
  bairro       VARCHAR(80)  NULL,
  contato      VARCHAR(120) NULL,           -- nome do representante
  telefone     VARCHAR(30)  NULL,
  email        VARCHAR(160) NULL,
  produto      VARCHAR(160) NULL,           -- o que ele fornece
  observacoes  TEXT NULL,
  criado_em    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (loja_id) REFERENCES lojas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tokens_conta (
  token_hash CHAR(64) PRIMARY KEY,
  tipo VARCHAR(10) NOT NULL,
  usuario_id INT NOT NULL,
  finalidade VARCHAR(15) NOT NULL,
  expira_em DATETIME NOT NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_token_conta (tipo, usuario_id, finalidade)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS produto_variacoes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  produto_id INT NOT NULL,
  modelo VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
  preco DECIMAL(10,2) NOT NULL,
  preco_antigo DECIMAL(10,2) NULL,
  estoque INT NOT NULL DEFAULT 0,
  sku VARCHAR(80) NULL,
  imagem_url VARCHAR(500) NULL,
  ativo TINYINT(1) NOT NULL DEFAULT 1,
  arquivada TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_produto_modelo (produto_id, modelo),
  FOREIGN KEY (produto_id) REFERENCES produtos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS codigos_conta (
  tipo VARCHAR(10) NOT NULL,
  usuario_id INT NOT NULL,
  finalidade VARCHAR(15) NOT NULL,
  codigo_hash CHAR(64) NOT NULL,
  tentativas TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expira_em DATETIME NOT NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tipo,usuario_id,finalidade),
  INDEX idx_codigo_expira (expira_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS administradores_plataforma (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  senha_hash VARCHAR(100) NOT NULL,
  versao_sessao INT NOT NULL DEFAULT 1,
  ativo TINYINT(1) NOT NULL DEFAULT 1,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auditoria_plataforma (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  administrador_id INT NULL,
  loja_id INT NULL,
  acao VARCHAR(120) NOT NULL,
  detalhes VARCHAR(500) NULL,
  loja_referencia VARCHAR(255) NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auditoria_data (criado_em),
  FOREIGN KEY (administrador_id) REFERENCES administradores_plataforma(id) ON DELETE SET NULL,
  FOREIGN KEY (loja_id) REFERENCES lojas(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
