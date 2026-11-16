const { httpError } = require('./utils');

function validarOpcoes(valor) {
  if (!Array.isArray(valor) || valor.length > 3) throw httpError(400, 'Use no máximo 3 características, como Tamanho, Cor e Material.');
  const nomes = new Set();
  const opcoes = valor.map(grupo => {
    if (!grupo || typeof grupo.nome !== 'string' || !Array.isArray(grupo.valores)) throw httpError(400, 'Característica de produto inválida.');
    const nome = grupo.nome.trim();
    if (!nome || nome.length > 24 || /[|:\r\n]/.test(nome)) throw httpError(400, 'O nome da característica precisa ter de 1 a 24 caracteres, sem dois-pontos ou barra vertical.');
    const chave = nome.toLocaleLowerCase('pt-BR');
    if (nomes.has(chave)) throw httpError(400, 'Não repita o nome das características.');
    nomes.add(chave);
    if (!grupo.valores.length || grupo.valores.length > 20) throw httpError(400, 'Cada característica precisa ter entre 1 e 20 opções.');
    const valores = grupo.valores.map(v => {
      if (typeof v !== 'string' || !v.trim() || v.trim().length > 40 || /[|\r\n]/.test(v)) throw httpError(400, 'Cada opção precisa ter de 1 a 40 caracteres, sem barra vertical.');
      return v.trim();
    });
    if (new Set(valores.map(v => v.toLocaleLowerCase('pt-BR'))).size !== valores.length) throw httpError(400, 'Não repita valores na mesma característica.');
    let imagens;
    if (grupo.imagens !== undefined) {
      if (!grupo.imagens || typeof grupo.imagens !== 'object' || Array.isArray(grupo.imagens)) throw httpError(400, 'As fotos das opções precisam ser associações da galeria.');
      const entradas = Object.entries(grupo.imagens);
      if (entradas.some(([valor, url]) => !valores.includes(valor) || typeof url !== 'string' || !/^\/uploads\/\d+\/[a-f0-9]{24}\.(jpg|png|webp|gif|ico)$/.test(url))) throw httpError(400, 'Foto de opção inválida. Escolha uma imagem da galeria do produto.');
      if (entradas.length) imagens = Object.fromEntries(entradas);
    }
    return { nome, valores, ...(imagens ? { imagens } : {}) };
  });
  if (opcoes.reduce((total, g) => total * g.valores.length, 1) > 120) throw httpError(400, 'Use no máximo 120 combinações de características por produto.');
  return opcoes;
}

function opcoesDoProduto(produto) {
  if (!produto.opcoes_json) return [];
  const valor = typeof produto.opcoes_json === 'string' ? JSON.parse(produto.opcoes_json) : produto.opcoes_json;
  return validarOpcoes(valor);
}

function modelosDoProduto(produto) {
  const grupos = opcoesDoProduto(produto);
  if (!grupos.length) return String(produto.modelos || 'Único').split(',').map(m => m.trim()).filter(Boolean);
  return grupos.reduce((comb, grupo) => comb.flatMap(anterior => grupo.valores.map(v => [...anterior, `${grupo.nome}: ${v}`])), [[]]).map(comb => comb.join(' | '));
}

module.exports = { validarOpcoes, opcoesDoProduto, modelosDoProduto };
