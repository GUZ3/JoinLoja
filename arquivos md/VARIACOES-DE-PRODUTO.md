# Características e opções dos produtos

A atualização já está aplicada no projeto. Ela permite escolher uma opção de cada grupo, por exemplo:

- Tamanho: P, M ou G.
- Cor: Preto ou Branco.
- Material: Algodão ou Poliéster.

O cliente pode selecionar **Tamanho: M + Cor: Preto** na mesma compra. A combinação completa aparece
no carrinho e fica gravada no pedido. Os produtos antigos com apenas uma lista de opções continuam funcionando.

## Cadastrar pelo painel

1. Acesse `http://localhost:3000/admin.html` e entre na sua conta.
2. Abra **Produtos**, escolha um produto para editar ou cadastre outro.
3. Na seção **Características e opções**, clique em **Adicionar característica**.
4. Digite `Tamanho` em Nome e `P, M, G` em Opções.
5. Adicione outra característica: Nome `Cor`, Opções `Preto, Branco`.
6. Salve o produto e abra sua página na vitrine. Atualize com Ctrl+F5 caso ainda apareça o formulário antigo.

São permitidas até 3 características, até 20 valores em cada uma e até 120 combinações por produto.
O formulário preserva as opções simples dos produtos antigos. Para usar grupos, adicione as características;
para voltar a uma única opção, remova os grupos e preencha `Único` no campo de opções simples.

## Mostrar a foto da cor escolhida

1. No cadastro do produto, envie as fotos pela galeria, por exemplo uma camiseta azul e outra branca.
2. Adicione a característica **Cor**, com as opções `Azul, Branco`.
3. Abaixo das opções, escolha a foto correspondente a **Azul** e a **Branco**. O painel mostra uma miniatura da foto selecionada.
4. Salve e abra o produto na vitrine. Ao escolher Azul, aparece a foto azul; ao escolher Branco, aparece a branca.
5. Se também houver Tamanho, deixe seus campos de foto em **Sem foto específica**. Assim, trocar P por M mantém a foto da cor escolhida.

A associação é feita pelo lojista; o sistema não identifica a cor automaticamente na imagem.
Ela funciona para qualquer característica, como Material ou Estampa. Com variações configuradas, a foto
da combinação tem prioridade; depois vem a foto da característica; sem ambas, aparece a foto principal.
A galeria continua permitindo navegar entre todas as fotos.

Reordenar as fotos da galeria mantém as associações. Ao remover uma foto, o painel limpa suas associações;
se quiser continuar mostrando aquela opção com uma foto específica, escolha outra antes de salvar.
Só são aceitas fotos da galeria do próprio produto e da própria loja. Os produtos existentes não são alterados.

## Estoque e preço

Os produtos existentes mantêm preço e estoque compartilhados até você marcar **Configurar preço e estoque
por combinação** no cadastro. Isso também funciona nas listas antigas de modelos, como `Preto, transparente`.

Ao ativar, aparece uma linha por combinação, com preço, preço antigo (opcional), estoque,
SKU (código interno do item), foto da galeria (opcional) e visibilidade. O preço antigo precisa ser
maior que o atual. Deixe-o vazio quando não houver promoção. Uma combinação oculta não pode ser comprada.

**Distribua o estoque real entre as combinações.** Novas combinações começam com zero; o sistema não copia
o estoque total para cada linha. Se você tem 10 camisetas, por exemplo, preencha P/Azul = 3,
M/Azul = 2 e M/Branco = 5. A soma será 10. Preencher 10 em todas criaria um estoque que você não tem.

Na página do produto, preço, desconto, código, foto, estoque e botão de compra acompanham a seleção.
Combinações ocultas ou esgotadas ficam indisponíveis para compra. A página começa por uma combinação
disponível, quando existe. O estoque na listagem é a soma das combinações visíveis.
A listagem usa o menor preço disponível e mostra **A partir de** quando há preços diferentes em estoque.

O carrinho, a lateral do carrinho e o checkout usam o preço e a foto da combinação. O servidor calcula
o pedido novamente; o comprador não pode impor outro preço. Se um preço mudou, o cliente precisa
conferir o novo valor antes de tentar novamente. Seus dados de entrega são preservados nessa atualização.

Pedidos manuais sugerem o preço da combinação, mas continuam permitindo um preço negociado pelo lojista.
A opção **Baixar do estoque** respeita o saldo da combinação escolhida. No painel, **Exportar variações**
gera um CSV com preço, estoque, foto, SKU e visibilidade de cada combinação.

Cancelar, expirar a reserva ou estornar um pedido antes do envio devolve o saldo à combinação original,
uma única vez. As regras anteriores do gateway para pedidos enviados continuam valendo. Mudar o preço
do cadastro não altera o preço gravado nos pedidos. Trocar entre estoque compartilhado e separado
ajusta as referências de devolução, sem reescrever os valores dos pedidos anteriores.

Uma variação removida permanece arquivada para receber devoluções antigas. O painel avisa quando essas
combinações têm saldo; esse saldo não entra na vitrine. Ao recriar a mesma combinação, o editor recupera
os dados arquivados para você conferir. Revise a distribuição antes de salvar.
Ao voltar ao estoque compartilhado, confira o campo de quantidade total antes de salvar.

Se uma venda ou outra edição alterar o produto enquanto o formulário estiver aberto, o painel impede
salvar por cima do saldo atualizado. Reabra o cadastro para trabalhar com os números atuais.

Também foram retiradas promessas fixas de "10x sem juros" e de vencimento do boleto: essas condições
precisam ser confirmadas no pagamento ou com a loja, conforme a configuração do gateway.

Na lista da loja, produtos com várias combinações mostram **Escolher opções** antes de adicionar ao carrinho.
Em pedidos lançados manualmente, o painel lista as combinações completas para o lojista selecionar.

Alterar as características de um produto não reescreve opções de pedidos que já foram feitos.
Um carrinho antigo com uma opção removida precisará ser atualizado; o servidor recusa opções inexistentes.

## Bordas da página do produto

O painel de informações, foto principal, miniaturas, seletor de quantidade e botões das opções agora
têm bordas definidas. Tamanho e cor aparecem em grupos separados, com seleção visível e botões que
podem ser usados pelo teclado. O comportamento também foi ajustado para tema escuro e telas pequenas.

## Banco e arquivos

O servidor adiciona automaticamente `produtos.opcoes_json`, `variacoes_ativas` e `versao`, a tabela
`produto_variacoes`, as referências `pedido_itens.variacao_id` e `sku`, e amplia `pedido_itens.modelo`
para 255 caracteres ao iniciar. Os registros existentes são preservados. Não execute `setup` ou `reset`.
Faça backup do banco antes de aplicar qualquer atualização em produção.

- `backend/src/variacoes.js`: validação das características e montagem das combinações.
- `backend/src/variantes.js` e `estoque.js`: preços, reservas, baixa e devolução por combinação.
- `backend/src/database/schema.sql` e `migrate.js`: atualização compatível do banco.
- Rotas de produtos e pedidos: validação da combinação escolhida e gravação no pedido.
- `frontend/assets/admin/admin.js`: cadastro das características, resumo e pedidos manuais.
- `frontend/assets/loja/js/pages/produto.js`: escolha separada por característica.
- `frontend/assets/comum/opcoes.css`: bordas e estilos dos seletores.

## Testar

As alterações estão nos arquivos locais. Reinicie o backend caso esteja usando `npm start`;
com `npm run dev`, o nodemon reinicia quando os arquivos mudam. Atualize o painel e a vitrine com Ctrl+F5.
O banco é atualizado na inicialização. Não é necessário extrair ZIP.

Na pasta `backend`, execute:

```powershell
npm.cmd test
npm.cmd run test:integracao
```

Os testes usam um banco temporário, e-mails simulados e nenhuma cobrança real. Conferem cadastro,
persistência, escolha de tamanho e cor, combinações inválidas, carrinho com combinações diferentes,
estoque total, pedidos manuais, cancelamento e compatibilidade com produtos e pedidos antigos.
Também verificam a troca de foto pela cor, a preservação da foto ao trocar tamanho, a gravação das
associações, a reordenação da galeria e a rejeição de imagens externas ou de outras lojas.

Para conferir pela interface, cadastre uma camiseta de teste com os grupos acima. Escolha uma combinação,
adicione ao carrinho, volte ao produto e escolha outra combinação. O carrinho deve mostrar duas linhas
com tamanho e cor completos. Não precisa concluir uma compra real para conferir a escolha.

Para conferir preço e estoque separados, use um produto de teste e ative **Configurar preço e estoque por combinação**:

| Combinação | Preço | Estoque |
| --- | --- | --- |
| Tamanho: P / Cor: Azul | R$ 50,00 | 2 |
| Tamanho: P / Cor: Branco | R$ 55,00 | 0 |
| Tamanho: M / Cor: Azul | R$ 60,00 | 1 |
| Tamanho: M / Cor: Branco | R$ 65,00 | 3 |

1. Associe as fotos azul e branca na característica Cor. Se quiser, escolha uma foto específica em uma linha da tabela.
2. Coloque preço antigo R$ 80,00 na linha M/Branco e salve.
3. Na vitrine, escolha M/Branco: o preço deve ser R$ 65,00, com o preço antigo e o desconto dessa opção.
4. Escolha P/Branco: deve aparecer fora de estoque e o botão de compra ficar desabilitado.
5. Adicione uma P/Azul e uma M/Branco: o subtotal será R$ 115,00, com cada foto e combinação identificada.
6. Confira a sugestão de preço ao selecionar uma combinação em **Novo pedido**, no painel.
7. Confira **Exportar variações** na lista de produtos.

Os testes automatizados também cobrem compras simultâneas da última unidade, linhas repetidas da mesma
combinação, preço adulterado, opção oculta, preço alterado após abrir o checkout, edição desatualizada,
cancelamento repetido, expiração, estorno, pedidos sem baixa, arquivamento e conversão de produtos antigos.
Os testes da interface executam os scripts com uma representação simplificada dos elementos da página;
a aparência e a interação no navegador precisam de conferência visual.

Esta atualização trata da lógica de variações. O frete continua seguindo as regras por loja já existentes;
não foram adicionados peso e dimensões por variação, integração com transportadora ou novas formas de pagamento.

Referência: [cadastro de variações da Nuvemshop](https://atendimento.nuvemshop.com.br/pt_BR/organizar-produtos/como-cadastrar-variacoes-em-meus-produtos).
