// "npm run reset": APAGA o banco inteiro e recria com dados de demonstração. Só desenvolvimento.
const mysql = require('mysql2/promise');
const { db, isProd } = require('../config/env');

(async () => {
  if (isProd) { console.error('❌ reset é bloqueado em produção.'); process.exit(1); }
  try {
    const admin = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password });
    await admin.query(`DROP DATABASE IF EXISTS \`${db.database}\``);
    await admin.end();
    console.log(`🗑️  Banco "${db.database}" apagado.`);
    require('./setup');
  } catch (e) {
    console.error('❌ Erro no reset:', e.code || '', e.message);
    process.exit(1);
  }
})();
