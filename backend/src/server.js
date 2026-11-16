const app = require('./app');
const pool = require('./db');
const env = require('./config/env');
const migrar = require('./database/migrate');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Espera o MySQL ficar disponível (útil: no XAMPP você pode ligar o servidor antes do MySQL;
// no Docker o banco leva alguns segundos para subir).
async function prepararBanco() {
  for (let tentativa = 1; ; tentativa++) {
    try {
      await migrar();
      return;
    } catch (e) {
      const semConexao = ['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST', 'ENOTFOUND'].includes(e.code);
      if (!semConexao || tentativa >= 30) throw e;
      console.log(`⏳ Aguardando o MySQL em ${env.db.host}:${env.db.port}... (ligue o "MySQL" no XAMPP) [${tentativa}/30]`);
      await espera(2000);
    }
  }
}

(async () => {
  env.validarProducao();
  await prepararBanco();
  const pararReservas = require('./reservas').iniciar();

  const server = app.listen({ port: env.port, host: env.host }, () => {
    console.log(`✅ JoinLoja rodando em http://localhost:${env.port}  (${env.isProd ? 'produção' : 'desenvolvimento'})`);
    console.log('✅ Banco de dados pronto');
  });

  // Desligamento educado (Docker/PM2 mandam SIGTERM): termina o que está em andamento e fecha o banco.
  const encerrar = (sinal) => {
    pararReservas();
    console.log(`\n${sinal} recebido — encerrando...`);
    server.close(async () => { await pool.end().catch(() => {}); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => encerrar('SIGTERM'));
  process.on('SIGINT', () => encerrar('SIGINT'));
})().catch((e) => {
  console.error('\n❌ Não foi possível iniciar:', e.code || '', e.sqlMessage || e.message);
  if (e.code === 'ER_ACCESS_DENIED_ERROR') console.error('   → Usuário/senha do MySQL incorretos. Confira DB_USER e DB_PASSWORD no backend/.env');
  process.exit(1);
});
