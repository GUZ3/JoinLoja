// Upload de imagens (fotos de produto, categoria, banner, logo e favicon). Só aceita JPG, PNG, WEBP, GIF e ICO — conferindo o
// CONTEÚDO do arquivo (os primeiros bytes), não só o nome/tipo que o navegador diz.
// SVG e HTML são recusados de propósito: poderiam executar código no navegador de quem visitar a loja.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { uploadDir, maxUploadMb } = require('../config/env');
const { httpError } = require('../utils');

const leitor = multer({
  storage: multer.memoryStorage(),            // fica na memória até validarmos
  limits: { fileSize: maxUploadMb * 1024 * 1024, files: 1, fields: 0, parts: 2 },
}).single('arquivo');

// Descobre o tipo real pela "assinatura" dos primeiros bytes
function detectarExtensao(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  const topo = buf.subarray(0, 6).toString('latin1');
  if (topo === 'GIF87a' || topo === 'GIF89a') return 'gif';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return 'ico'; // favicon .ico
  return null;
}

// Middleware: recebe o arquivo do campo "arquivo" e devolve o endereço salvo em req.imagemUrl
function receberImagem(req, res, next) {
  leitor(req, res, async (err) => {
    try {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') throw httpError(413, `A imagem passa de ${maxUploadMb} MB. Use uma foto menor.`);
        throw httpError(400, 'Não foi possível receber o arquivo.');
      }
      if (!req.file) throw httpError(400, 'Escolha uma imagem para enviar.');
      const ext = detectarExtensao(req.file.buffer);
      if (!ext) throw httpError(400, 'Formato não aceito. Envie uma imagem JPG, PNG, WEBP, GIF ou ICO.');

      const pasta = path.join(uploadDir, String(req.loja.id));
      await fs.promises.mkdir(pasta, { recursive: true });
      const nome = `${crypto.randomBytes(12).toString('hex')}.${ext}`;   // nome aleatório: ninguém adivinha nem sobrescreve
      await fs.promises.writeFile(path.join(pasta, nome), req.file.buffer);
      req.imagemUrl = `/uploads/${req.loja.id}/${nome}`;
      next();
    } catch (e) { next(e); }
  });
}

const PADRAO_URL = /^\/uploads\/(\d+)\/([a-f0-9]{24}\.(?:jpg|png|gif|webp|ico))$/;

// O endereço de imagem aceito pelo sistema é SÓ o de um upload da própria loja (ou vazio).
function validarUrlImagem(url, lojaId) {
  const v = String(url || '').trim();
  if (!v) return null;
  const m = PADRAO_URL.exec(v);
  if (!m || Number(m[1]) !== lojaId) throw httpError(400, 'Imagem inválida. Envie o arquivo pelo botão "Escolher imagem".');
  return v;
}

// Uma URL pode ser reutilizada em outro produto, banner ou na identidade da loja.
// Na dúvida (inclusive se o banco falhar), conserva o arquivo.
async function apagarImagem(url, lojaId) {
  const m = PADRAO_URL.exec(String(url || ''));
  if (!m || Number(m[1]) !== lojaId) return;
  try {
    const [usos] = await require('../db').query(`
      SELECT id FROM lojas WHERE logo_url=? OR favicon_url=?
      UNION ALL SELECT id FROM produtos WHERE imagem_url=?
      UNION ALL SELECT id FROM produto_imagens WHERE url=?
      UNION ALL SELECT id FROM categorias WHERE imagem_url=?
      UNION ALL SELECT id FROM banners WHERE imagem_url=?
      UNION ALL SELECT id FROM produto_variacoes WHERE imagem_url=? LIMIT 1`, Array(7).fill(url));
    if (usos.length) return;
    await fs.promises.unlink(path.join(uploadDir, m[1], m[2]));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('[uploads] Não foi possível limpar imagem:', e.code || 'falha interna');
  }
}

// Lista de fotos (galeria do produto): valida cada uma, tira repetidas e limita a quantidade
function validarListaImagens(lista, lojaId, max = 8) {
  if (!Array.isArray(lista)) return [];
  const urls = [...new Set(lista.map((u) => validarUrlImagem(u, lojaId)).filter(Boolean))];
  if (urls.length > max) throw httpError(400, `No máximo ${max} fotos.`);
  return urls;
}

// Apaga as fotos que estavam em "antes" e não estão mais em "depois"
function apagarRemovidas(antes, depois, lojaId) {
  const ficam = new Set(depois.filter(Boolean));
  antes.filter((u) => u && !ficam.has(u)).forEach((u) => apagarImagem(u, lojaId));
}

module.exports = { receberImagem, validarUrlImagem, validarListaImagens, apagarImagem, apagarRemovidas };
