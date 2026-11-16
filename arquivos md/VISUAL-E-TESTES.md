# Acabamento visual da JoinLoja — 06/11/2026

A atualização já está aplicada na pasta do projeto. O ZIP é uma cópia para guardar ou transportar;
não precisa extraí-lo por cima da instalação atual. As contas, produtos, pedidos, configurações
do banco e o `.env` não foram alterados nesta atualização visual.

## O que mudou

- **Entrada:** foto noturna de Joinville, caminhos separados para comprar e vender, busca por nome de loja,
  vitrines reais, identificação das demonstrações e acesso rápido ao painel.
- **Painel:** cabeçalho de marca, navegação lateral por links acessíveis pelo teclado, boas-vindas com
  atalhos, cards, indicadores, tabelas e formulários com novos espaçamentos, cores e estados de foco.
- **Acesso:** login, cadastro e recuperação com o mesmo acabamento, foto de Joinville e formulários mais claros.
- **Vitrines:** cabeçalho, navegação, categorias, cards e preços, página do produto, carrinho, checkout,
  conta e rodapé. O banner padrão usa um produto real quando há imagem; banners cadastrados continuam funcionando.
- **Tema:** entrada e vitrines passam a compartilhar com o painel a preferência de tema claro/escuro.
  A apresentação também acompanha alterações feitas em outra aba. No acesso à conta, os formulários
  permanecem claros para manter a leitura consistente.
- **Identidade:** azul, verde e marinho; removidos os restos de roxo em botões, indicadores e gráfico.
  A cor escolhida por cada lojista continua sendo respeitada nos destaques da própria vitrine.
- **Detalhes funcionais:** nome do cliente corrigido no cabeçalho e descrição de pagamentos do rodapé
  adaptada ao estado da conexão Mercado Pago. Links de pular para o conteúdo preservam a navegação da loja.

Não há dependência nova. A lógica de pagamentos, as regras de estoque e as rotas do backend foram preservadas.

## Onde editar

| Arquivo | Papel |
|---|---|
| `frontend/assets/comum/experiencia.css` | Acabamento do painel, vitrines e telas de acesso, carregado depois dos estilos existentes |
| `frontend/assets/comum/experiencia.js` | Preferência de aparência e acessibilidade dos atalhos de conteúdo |
| `frontend/assets/entrada/entrada.css` | Layout da página de entrada |
| `frontend/assets/entrada/entrada.js` | Lojas reais e filtro de busca, com validação dos dados da API |
| `frontend/index.html` | Conteúdo e estrutura da entrada |
| `frontend/admin.html` | Estrutura e links de navegação do painel |
| `frontend/assets/admin/admin.js` | Boas-vindas, atalhos e rótulos do painel |
| `frontend/assets/loja/js/layout.js` | Cabeçalho, botão de tema, identificação do cliente e rodapé |
| `frontend/assets/loja/js/pages/home.js` | Banner padrão da loja, sem substituir os banners cadastrados |
| `frontend/assets/plataforma/` | Página de apresentação para novos lojistas |

## Abrir e conferir

Com o MySQL e o backend ligados, abra:

- Entrada: `http://localhost:3000/`
- Apresentação: `http://localhost:3000/plataforma.html`
- Painel: `http://localhost:3000/admin.html`
- Zella Informática: `http://localhost:3000/loja.html?loja=zella-informatica`

Use Ctrl+F5 para carregar os estilos novos. Se o servidor não estiver rodando, na pasta `backend`
execute `npm.cmd run dev`. Não execute `reset` nem `setup` para atualizar a aparência.

### Roteiro de conferência

1. Na entrada, busque por “Zella” e depois limpe a busca. Verifique os acessos ao painel e à apresentação.
2. Ative o tema escuro e navegue entre as páginas. A preferência deve ser mantida. O login permanece claro.
3. Entre no painel com sua conta e navegue pelos atalhos, produtos, categorias, pedidos e configurações.
4. Abra a vitrine, pesquise produtos, troque categorias e abra uma página de produto.
5. Adicione um produto ao carrinho, altere a quantidade e avance para o checkout. Não precisa concluir
   uma compra real para conferir os formulários.
6. Reduza a largura da janela ou use o celular. Confira menus, tabelas com rolagem e campos de formulário.
7. Use Tab para navegar e o primeiro link “Pular para…” para ir direto ao conteúdo.

## Verificações executadas

- Testes unitários existentes passaram, incluindo sintaxe dos scripts e datas/links.
- IDs e recursos locais das quatro páginas foram conferidos; o servidor respondeu HTTP 200 para elas e os arquivos novos.
- As funções que geram as telas foram executadas com o catálogo público real da Zella Informática:
  home, categoria, produto, carrinho, checkout, login, cadastro, recuperação, conta, favoritos, sobre e políticas.
- Nome do cliente e cálculo do subtotal do carrinho foram conferidos em memória; nenhum pedido foi enviado.
- A ferramenta de navegador não está disponível neste ambiente, então não houve inspeção visual automatizada.

Os ZIPs excluem `.env`, credenciais e `node_modules`. O banco MySQL não está dentro do ZIP.
