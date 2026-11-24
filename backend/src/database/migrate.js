// Cria o banco (se não existir) e deixa as tabelas SEMPRE na versão atual.
// Roda sozinho toda vez que o servidor liga — por isso atualizar o sistema nunca exige
// lembrar de rodar um comando de banco. Tudo aqui é seguro de repetir.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { db, dbAutoCreate } = require('../config/env');

// Colunas adicionadas depois da primeira versão (bancos antigos não as têm)
const COLUNAS_NOVAS = [
  ['lojistas', 'ativo', 'TINYINT(1) NOT NULL DEFAULT 1'],
  ['auditoria_plataforma', 'loja_referencia', 'VARCHAR(255) NULL'],
  ['lojas', 'ativa', 'TINYINT(1) NOT NULL DEFAULT 1'],
  ['lojas', 'motivo_suspensao', 'VARCHAR(255) NULL'],
  ['produtos', 'variacoes_ativas', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['produtos', 'versao', 'INT NOT NULL DEFAULT 1'],
  ['pedido_itens', 'variacao_id', 'INT NULL'],
  ['pedido_itens', 'sku', 'VARCHAR(80) NULL'],
  ['produtos', 'opcoes_json', 'TEXT NULL'],
  ['lojistas', 'versao_sessao', 'INT NOT NULL DEFAULT 1'],
  ['lojistas', 'email_confirmado', 'TINYINT(1) NOT NULL DEFAULT 1'],
  ['clientes', 'versao_sessao', 'INT NOT NULL DEFAULT 1'],
  ['clientes', 'email_confirmado', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['pedidos', 'rever_reserva_em', 'DATETIME NULL'],
  ['pedidos', 'expira_em', 'DATETIME NULL'],
  ['pedidos', 'alerta_pagamento', 'VARCHAR(255) NULL'],
  ['lojas', 'sobre', 'TEXT NULL'],
  ['lojas', 'politica_trocas', 'TEXT NULL'],
  ['lojas', 'chave_pix', 'VARCHAR(120) NULL'],
  ['lojas', 'favicon_url', 'VARCHAR(500) NULL'],
  ['lojas', 'mp_access_token', 'TEXT NULL'],
  ['pedidos', 'mp_payment_id', 'VARCHAR(40) NULL'],
  ['pedidos', 'mp_status', 'VARCHAR(30) NULL'],
  ['categorias', 'imagem_url', 'VARCHAR(500) NULL'],
  ['pedidos', 'desconto', 'DECIMAL(10,2) NOT NULL DEFAULT 0'],
  ['pedidos', 'canal', "VARCHAR(30) NOT NULL DEFAULT 'loja_virtual'"],
  ['pedidos', 'metodo_entrega', "VARCHAR(30) NOT NULL DEFAULT 'entrega'"],
  ['pedidos', 'observacoes', 'TEXT NULL'],
  ['pedidos', 'baixou_estoque', 'TINYINT(1) NOT NULL DEFAULT 1'],
];

async function colunaExiste(conn, tabela, coluna) {
  const [r] = await conn.query(
    'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?', [db.database, tabela, coluna]);
  return r.length > 0;
}

async function migrar({ silencioso = false } = {}) {
  const log = (...a) => { if (!silencioso) console.log(...a); };

  // 1) o banco em si; em hospedagem compartilhada ele é criado pelo painel.
  if (dbAutoCreate) {
    const admin = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password });
    try {
      await admin.query(`CREATE DATABASE IF NOT EXISTS ${mysql.escapeId(db.database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    } finally {
      await admin.end();
    }
  }

  const conn = await mysql.createConnection({ ...db, multipleStatements: true });
  try {
    // 2) tabelas que faltam
    await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

    // 3) colunas que faltam em tabelas antigas
    for (const [tabela, coluna, ddl] of COLUNAS_NOVAS) {
      if (!(await colunaExiste(conn, tabela, coluna))) {
        await conn.query(`ALTER TABLE \`${tabela}\` ADD COLUMN \`${coluna}\` ${ddl}`);
        log(`🔧 Banco atualizado: ${tabela}.${coluna}`);
      }
    }
    const [[colunaEmail]] = await conn.query("SELECT COLLATION_NAME AS ordenacao FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='clientes' AND COLUMN_NAME='email'",[db.database]);
    if (colunaEmail.ordenacao !== 'utf8mb4_bin') await conn.query('ALTER TABLE clientes MODIFY email VARCHAR(160) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL');
    // Uma senha copiada de um perfil local não comprova a posse do e-mail.
    // O hash idêntico identifica também as contas importadas pela migração anterior.
    await conn.query(`UPDATE contas_clientes c JOIN clientes p
      ON c.email=LOWER(TRIM(p.email)) COLLATE utf8mb4_bin AND BINARY p.senha_hash=BINARY c.senha_hash
      SET c.senha_hash='!', c.email_confirmado=0, c.versao_sessao=c.versao_sessao+1
      WHERE c.senha_hash <> '!'`);
    await conn.query(`INSERT INTO contas_clientes (email,nome,senha_hash,email_confirmado)
      SELECT LOWER(TRIM(email)) COLLATE utf8mb4_bin, MIN(nome), '!', 0
      FROM clientes GROUP BY LOWER(TRIM(email)) COLLATE utf8mb4_bin
      ON DUPLICATE KEY UPDATE contas_clientes.id=contas_clientes.id`);
    // Somente cria a primeira conta configurada; nunca redefine uma senha já cadastrada.
    const cfg = require('../config/env');
    if (cfg.supremo.email && cfg.supremo.senhaHash) {
      if (!require('../utils').emailValido(cfg.supremo.email) || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(cfg.supremo.senhaHash)) throw new Error('Configuração do administrador da plataforma inválida.');
      await conn.query('INSERT IGNORE INTO administradores_plataforma (nome,email,senha_hash) VALUES (?,?,?)',['Administrador JoinLoja',cfg.supremo.email,cfg.supremo.senhaHash]);
    }

    // Amplia o texto da combinação nos pedidos sem alterar as opções antigas.
    const [[modelo]] = await conn.query("SELECT CHARACTER_MAXIMUM_LENGTH AS tamanho FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'pedido_itens' AND COLUMN_NAME = 'modelo'", [db.database]);
    if (modelo && Number(modelo.tamanho) < 255) await conn.query('ALTER TABLE pedido_itens MODIFY COLUMN modelo VARCHAR(255) NOT NULL');

    // Reservas antigas também vencem; contar da atualização dá tempo ao lojista de conferir.
    await conn.query("UPDATE pedidos SET expira_em = DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE status = 'novo' AND expira_em IS NULL", [require('../config/env').reservaHoras]);

    // 4) produtos antigos tinham uma foto só: ela vira a 1ª foto da galeria
    const [copiadas] = await conn.query(
      `INSERT INTO produto_imagens (produto_id, url, ordem)
       SELECT p.id, p.imagem_url, 0 FROM produtos p
        WHERE p.imagem_url IS NOT NULL AND p.imagem_url <> ''
          AND NOT EXISTS (SELECT 1 FROM produto_imagens i WHERE i.produto_id = p.id)`);
    if (copiadas.affectedRows) log(`🔧 ${copiadas.affectedRows} foto(s) de produto copiadas para a galeria`);

    // 5) acentos: banco criado fora do padrão (ex.: latin1) é convertido para utf8mb4
    const [fora] = await conn.query(
      "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_COLLATION NOT LIKE 'utf8mb4%'", [db.database]);
    for (const { t } of fora) {
      await conn.query(`ALTER TABLE \`${t}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      log(`🔧 Tabela ${t} convertida para utf8mb4 (acentos)`);
    }
  } finally {
    await conn.end();
  }
}

module.exports = migrar;
