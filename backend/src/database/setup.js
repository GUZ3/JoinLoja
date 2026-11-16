// "npm run setup": prepara o banco E põe dados de demonstração (só para desenvolvimento).
// Em produção NÃO use: o servidor já cria/atualiza as tabelas sozinho ao ligar.
const mysql = require('mysql2/promise');
const { db, isProd } = require('../config/env');
const migrar = require('./migrate');
const seed = require('./seed');

(async () => {
  if (isProd) {
    console.error('❌ O setup com dados de demonstração é bloqueado em produção (contas de teste com senha conhecida).');
    process.exit(1);
  }
  try {
    await migrar();
    console.log(`✅ Tabelas prontas no banco "${db.database}"`);
    const conn = await mysql.createConnection({ ...db, decimalNumbers: true });
    await seed(conn);
    await conn.end();
    console.log('\n🎉 Pronto! Agora rode: npm run dev');
  } catch (e) {
    console.error('\n❌ Erro no setup:', e.code || '', e.message);
    console.error('   → Confira se o MySQL está "Running" no XAMPP e se o backend/.env está certo.');
    process.exit(1);
  }
})();
