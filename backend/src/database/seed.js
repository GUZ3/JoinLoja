// Dados de demonstração: 2 lojas completas para você ver o multiloja funcionando.
//   Painel:  demo@joinloja.com / Demo@123   (Loja Modelo)
//            germanico@joinloja.com / Demo@123 (Empório Germânico)
//   Cliente: cliente@teste.com / Demo@123 (nas duas vitrines)
// (a senha segue as mesmas regras exigidas no cadastro: maiúscula, número e caractere especial)
const bcrypt = require('bcryptjs');

const off = (preco, pct) => ({ preco, antigo: pct ? +(preco / (1 - pct / 100)).toFixed(2) : null });

const LOJAS = [
  {
    lojista: { nome: 'Loja Modelo', email: 'demo@joinloja.com' },
    loja: { nome: 'Loja Modelo', slug: 'loja-modelo', cor: '#5B5FDE', whatsapp: '(47) 99999-0000',
      descricao: 'Tecnologia, moda e casa com entrega rápida em Joinville e região.' },
    categorias: [
      { nome: 'Tecnologia', icone: 'fa-mobile-screen-button', cor: '#5B5FDE', subs: ['Smartphones', 'Notebooks', 'Tablets'] },
      { nome: 'Informática', icone: 'fa-computer', cor: '#0EA5E9', subs: ['Mouse', 'Teclado', 'Monitor'] },
      { nome: 'Eletrodomésticos', icone: 'fa-blender', cor: '#F59E0B', subs: ['Geladeira', 'Fogão'] },
      { nome: 'Beleza', icone: 'fa-spray-can-sparkles', cor: '#EC4899', subs: ['Perfumes', 'Maquiagem'] },
      { nome: 'Moda', icone: 'fa-shirt', cor: '#22C55E', subs: ['Masculino', 'Feminino', 'Kids'] },
    ],
    fornecedores: [
      ['Distribuidora Tech Sul', '12.345.678/0001-90', 'Joinville', 'SC', 'Marcos Silva', '(47) 3422-1000', 'vendas@techsul.com.br', 'Eletrônicos'],
      ['Moda Norte Atacado', '98.765.432/0001-10', 'Jaraguá do Sul', 'SC', 'Ana Paula', '(47) 3371-2000', 'contato@modanorte.com.br', 'Roupas'],
    ],
    produtos: [
      ['Smartphone Nova X200', 'Smartphones', 1299.9, 35, 14, 'fa-mobile-screen-button', '128GB Preto,128GB Azul,256GB Preto', 'Tela AMOLED de 6.5", câmera tripla de 50MP e bateria de 5000mAh para o dia inteiro.'],
      ['Notebook UltraSlim 14"', 'Notebooks', 3199, 20, 6, 'fa-laptop', '8GB/256GB,16GB/512GB', 'Leve, rápido e silencioso — ideal para trabalho e estudo, com 10h de bateria.'],
      ['Tablet Air 10.9"', 'Tablets', 1899, 15, 20, 'fa-tablet-screen-button', '64GB Wi-Fi,64GB Wi-Fi + 4G', 'Perfeito para estudo, leitura e streaming, com tela nítida e suporte a caneta.'],
      ['Mouse Gamer Precision', 'Mouse', 89.9, 40, 52, 'fa-computer-mouse', 'Preto,Branco', 'Sensor óptico de alta precisão, 6 botões programáveis e iluminação RGB.'],
      ['Teclado Mecânico Compact', 'Teclado', 219.9, 25, 31, 'fa-keyboard', 'Switch Red,Switch Blue', 'Layout ABNT2, switches mecânicos duráveis e iluminação por tecla.'],
      ['Monitor LED 27" Full HD', 'Monitor', 899, 18, 11, 'fa-tv', '27" 75Hz,27" 165Hz', 'Cores vivas e bordas finas, ótimo para produtividade e jogos casuais.'],
      ['Geladeira Frost Free 400L', 'Geladeira', 2699, 12, 5, 'fa-kitchen-set', 'Inox,Branca', 'Sistema Frost Free, gavetão de frutas e economia de energia classe A.'],
      ['Fogão 5 Bocas Inox', 'Fogão', 1199, 22, 8, 'fa-fire-burner', '5 Bocas', 'Mesa em aço inox, acendimento automático e grades esmaltadas.'],
      ['Perfume Essência Noir 100ml', 'Perfumes', 159.9, 0, 60, 'fa-spray-can-sparkles', '100ml', 'Fragrância amadeirada marcante, com boa fixação durante todo o dia.'],
      ['Paleta de Maquiagem Glow', 'Maquiagem', 79.9, 45, 38, 'fa-palette', '12 cores,18 cores', 'Pigmentação intensa e alta durabilidade, acabamento matte e cintilante.'],
      ['Camiseta Essential Masculina', 'Masculino', 49.9, 50, 90, 'fa-shirt', 'P,M,G,GG', '100% algodão, corte confortável e caimento perfeito para o dia a dia.'],
      ['Vestido Midi Feminino', 'Feminino', 129.9, 35, 22, 'fa-shirt', 'P,M,G', 'Tecido leve e fluido, ideal para o trabalho ou um encontro casual.'],
      ['Conjunto Infantil Aventura', 'Kids', 69.9, 40, 33, 'fa-child-reaching', '2 anos,4 anos,6 anos', 'Conjunto confortável e resistente para brincar sem limites.'],
      ['Smartwatch Fit Band 5', 'Tecnologia', 249.9, 55, 44, 'fa-clock', 'Preto,Rosa', 'Monitor de frequência cardíaca, sono e mais de 20 modos de exercício.'],
    ],
  },
  {
    lojista: { nome: 'Empório Germânico', email: 'germanico@joinloja.com' },
    loja: { nome: 'Empório Germânico', slug: 'emporio-germanico', cor: '#C8102E', whatsapp: '(47) 98888-1111',
      descricao: 'Cucas, chopes artesanais e cafés coloniais — o sabor da Cidade das Flores.' },
    categorias: [
      { nome: 'Padaria', icone: 'fa-bread-slice', cor: '#D97706', subs: ['Cucas', 'Pães'] },
      { nome: 'Bebidas', icone: 'fa-beer-mug-empty', cor: '#C8102E', subs: ['Chopes', 'Cafés'] },
      { nome: 'Mercearia', icone: 'fa-jar', cor: '#15803D', subs: ['Geleias', 'Embutidos'] },
    ],
    fornecedores: [
      ['Padaria Colonial Schmidt', '11.222.333/0001-44', 'Joinville', 'SC', 'Hans Schmidt', '(47) 3433-5000', 'pedidos@schmidt.com.br', 'Cucas e pães'],
      ['Cervejaria Artesanal Vila', '55.666.777/0001-88', 'Joinville', 'SC', 'Carlos Vila', '(47) 3422-9000', 'vendas@cervejariavila.com.br', 'Chopes'],
    ],
    produtos: [
      ['Cuca de Banana com Farofa', 'Cucas', 38.9, 0, 12, 'fa-cake-candles', 'Pequena,Grande', 'Receita alemã tradicional, massa macia e farofa crocante de açúcar e canela.'],
      ['Cuca de Uva', 'Cucas', 42.9, 10, 9, 'fa-cake-candles', 'Pequena,Grande', 'Uvas selecionadas sobre massa amanteigada e farofa dourada.'],
      ['Pão Caseiro de Centeio', 'Pães', 18.5, 0, 25, 'fa-bread-slice', 'Inteiro,Fatiado', 'Assado todas as manhãs, casca firme e miolo úmido.'],
      ['Chope Artesanal Pilsen 1L', 'Chopes', 32, 0, 40, 'fa-beer-mug-empty', 'Growler 1L', 'Leve e refrescante, produzido em pequenos lotes aqui em Joinville.'],
      ['Chope Artesanal IPA 1L', 'Chopes', 39, 15, 28, 'fa-beer-mug-empty', 'Growler 1L', 'Aroma cítrico intenso e amargor equilibrado.'],
      ['Café Colonial Moído 500g', 'Cafés', 34.9, 0, 50, 'fa-mug-hot', 'Torra média,Torra escura', 'Grãos de altitude, torrados em Santa Catarina.'],
      ['Geleia de Morango Caseira', 'Geleias', 21.9, 0, 30, 'fa-jar', '320g', 'Feita em tacho de cobre, só fruta e açúcar.'],
      ['Salame Colonial Defumado', 'Embutidos', 54.9, 20, 15, 'fa-bacon', '400g,800g', 'Defumação lenta em lenha de macieira, tempero tradicional.'],
    ],
  },
];

// Textos das páginas "Sobre" e "Entrega e trocas" de cada loja de demonstração
const TEXTOS = {
  'loja-modelo': {
    sobre: 'A Loja Modelo nasceu em Joinville para facilitar a vida de quem busca tecnologia e moda com atendimento de verdade. Selecionamos cada produto e cuidamos do pedido do início ao fim.',
    politica: 'Entrega em Joinville e região em até 3 dias úteis após a confirmação do pagamento. Trocas e devoluções em até 7 dias após o recebimento, com o produto na embalagem original. Fale com a gente pelo WhatsApp.',
    pix: 'pix@lojamodelo.com.br',
  },
  'emporio-germanico': {
    sobre: 'O Empório Germânico reúne o que há de melhor da tradição alemã de Joinville: cucas assadas no dia, chopes artesanais de pequenos produtores e cafés coloniais.',
    politica: 'Produtos perecíveis são entregues em Joinville no mesmo dia ou no dia seguinte, conforme o horário do pedido. Em caso de problema com o produto, avise pelo WhatsApp em até 24 horas para trocarmos ou devolvermos o valor.',
    pix: '47988881111',
  },
};

async function seed(pool) {
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM lojistas');
  if (n > 0) { console.log('ℹ️  Banco já tem dados — seed ignorado.'); return; }

  const hash = await bcrypt.hash('Demo@123', 10);

  for (const d of LOJAS) {
    const [l] = await pool.query('INSERT INTO lojistas (nome, email, senha_hash) VALUES (?,?,?)', [d.lojista.nome, d.lojista.email, hash]);
    const [s] = await pool.query(
      'INSERT INTO lojas (lojista_id, nome, slug, descricao, cor, whatsapp) VALUES (?,?,?,?,?,?)',
      [l.insertId, d.loja.nome, d.loja.slug, d.loja.descricao, d.loja.cor, d.loja.whatsapp]);
    const lojaId = s.insertId;
    const t = TEXTOS[d.loja.slug];
    if (t) await pool.query('UPDATE lojas SET sobre=?, politica_trocas=?, chave_pix=? WHERE id=?', [t.sobre, t.politica, t.pix, lojaId]);
    const slugDe = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    const idPorNome = {};
    for (const c of d.categorias) {
      const [r] = await pool.query('INSERT INTO categorias (loja_id, nome, slug, icone, cor) VALUES (?,?,?,?,?)', [lojaId, c.nome, slugDe(c.nome), c.icone, c.cor]);
      idPorNome[c.nome] = r.insertId;
      for (const sub of c.subs) {
        const [rs] = await pool.query('INSERT INTO categorias (loja_id, parent_id, nome, slug, icone, cor) VALUES (?,?,?,?,?,?)', [lojaId, r.insertId, sub, slugDe(sub), c.icone, c.cor]);
        idPorNome[sub] = rs.insertId;
      }
    }

    for (const [nome, cat, preco, pct, estoque, icone, modelos, descricao] of d.produtos) {
      const { antigo } = off(preco, pct);
      await pool.query(
        'INSERT INTO produtos (loja_id, categoria_id, nome, descricao, preco, preco_antigo, estoque, icone, modelos) VALUES (?,?,?,?,?,?,?,?,?)',
        [lojaId, idPorNome[cat], nome, descricao, preco, antigo, estoque, icone, modelos]);
    }

    for (const [nome, doc, cidade, uf, contato, tel, email, produto] of d.fornecedores) {
      await pool.query('INSERT INTO fornecedores (loja_id, nome, documento, cidade, estado, contato, telefone, email, produto) VALUES (?,?,?,?,?,?,?,?,?)', [lojaId, nome, doc, cidade, uf, contato, tel, email, produto]);
    }

    await pool.query('INSERT INTO clientes (loja_id, nome, email, senha_hash) VALUES (?,?,?,?)', [lojaId, 'Cliente Teste', 'cliente@teste.com', hash]);
    console.log(`✅ Loja "${d.loja.nome}" criada → loja.html?loja=${d.loja.slug}`);
  }
}

module.exports = seed;
