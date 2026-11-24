const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// A publicação por link é atômica, mesmo quando dois processos iniciam juntos.
module.exports = function segredoLocal(pasta) {
  const destino = path.join(pasta, '.env.chave-local');
  if (!fs.existsSync(destino)) {
    const temporario = destino + '.' + crypto.randomUUID();
    fs.writeFileSync(temporario, crypto.randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 });
    try {
      fs.linkSync(temporario, destino);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    } finally {
      fs.unlinkSync(temporario);
    }
  }
  const chave = fs.readFileSync(destino, 'utf8');
  if (!/^[a-f0-9]{96}$/.test(chave)) throw new Error('A chave de desenvolvimento em backend/.env.chave-local está inválida.');
  return chave;
};
