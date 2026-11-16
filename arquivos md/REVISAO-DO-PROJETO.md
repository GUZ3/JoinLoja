# Revisão da JoinLoja — 16/11/2026

O projeto tem uma base boa para uma plataforma de lojas de pequeno porte. Há separação de papéis,
consultas delimitadas por loja, senhas com bcrypt, revogação de sessões, códigos de confirmação com
limite de tentativas, criptografia dos tokens do Mercado Pago e transações para controlar o estoque.
Os testes existentes já cobriam cenários importantes de concorrência, migração e cancelamento.

A revisão encontrou falhas reais além das verificações existentes. Foram corrigidas nos arquivos
locais e acrescentados testes de regressão. Isso melhora a segurança e a consistência, mas não
equivale a uma certificação de segurança nem substitui a homologação do ambiente de produção.

Foram examinados o backend, autenticação, contas, autorização multiloja, painel Supremo, catálogo,
produtos e variações, checkout, pedidos, pagamentos, reservas, uploads, scripts das interfaces,
dependências, configuração de implantação e documentação. Backups de bancos e o artigo acadêmico
não foram tratados como código da aplicação.

**Correções realizadas e seus efeitos:**

| Prioridade | Problema encontrado | Correção aplicada |
|---|---|---|
| Alta | A auditoria npm apontava 5 alertas em pacotes: 2 altos e 3 moderados. | Atualizados `body-parser`, `multer`, `qs` e `minimatch`; atualizado o lockfile. Auditoria final: zero alertas conhecidos. |
| Alta | Se o gateway criasse uma cobrança e a resposta falhasse, a confirmação podia orientar outro Pix manual. | A tela passa a pedir conferência da cobrança, sem apresentar a chave manual nesse caso, e continua consultando o status. |
| Alta | A confirmação de pagamento aceitava um valor ausente ou não numérico na resposta simulada do provedor. | Pagamentos aprovados sem valor numérico positivo são recusados, preservando o pedido como pendente. A consulta autenticada ao provedor continua obrigatória. |
| Alta | O painel permitia voltar um pedido pago para “novo”, tornando-o novamente elegível à expiração e devolução de estoque. | API e interface bloqueiam regressões de etapa. É possível avançar e cancelar, mantendo as outras validações. |
| Média | O cadastro mantinha uma conexão do banco ocupada enquanto o envio do código solicitava outra; cadastros simultâneos podiam esgotar o pool. | A conexão da transação é liberada antes do envio. Acrescentado cenário com 12 cadastros concorrentes para um pool de 10 conexões. |
| Média | O painel ocultava ações em pedidos com ocorrência de pagamento sem mostrar claramente o motivo. | O alerta aparece com texto escapado, e o cancelamento continua disponível; avanço permanece bloqueado enquanto houver ocorrência. |
| Média | Desabilitar apenas o botão não bloqueava outra submissão por Enter ou chamada concorrente. | Bloqueio de envio simultâneo no checkout, no estado do carrinho e nos formulários de gravação do painel. A trava é liberada após falha. |
| Média | Mudanças no frete podiam ser aceitas sem nova conferência do cliente. | A tela compara o frete ao atualizar o catálogo e envia o valor conferido; a API recusa divergência com HTTP 409, sem manter a baixa de estoque. |
| Média | Ao remover uma foto de um cadastro, o arquivo era apagado mesmo quando outro cadastro usava a mesma URL. | A limpeza consulta produtos, galeria, variações, categorias, banners, logo e favicon antes de apagar. Se a consulta falhar, conserva o arquivo. |
| Média | JSON ausente, listas com itens nulos e IDs inválidos podiam causar erro 500. | Validação do corpo JSON, dos itens de pedidos/banners e dos IDs das rotas do painel, com respostas de erro de entrada. |
| Média | Frete infinito/fora do limite e preços com frações de centavo chegavam ao banco; e-mails longos eram truncados. | Valores monetários validados antes da gravação; endereços de e-mail acima de 160 caracteres são recusados. UFs de entrega precisam existir. |
| Média | Respostas privadas não tinham uma política uniforme contra cache; URLs de consulta com e-mail eram registradas no log HTTP. | `Cache-Control: no-store` na API; logs HTTP usam o caminho sem parâmetros de consulta. Erros internos em produção não imprimem detalhes SQL. |
| Média | A proteção do modo Supremo para `/conta` e `/senha` não cobria maiúsculas e barra final, aceitas pelo Express. | A autorização reconhece as mesmas variantes de caminho. A troca de senha do lojista também recebe limite de tentativas. |
| Média | O upload limitava arquivos, mas não a quantidade de campos de formulário. | Rejeição de campos extras e limite de partes multipart, mantendo o limite de tamanho e a verificação da assinatura do arquivo. |
| Média | `.dockerignore` não excluía o `.env` da raiz nem os backups locais do contexto de build. | Excluídos arquivos de ambiente privados, backups, documentos e cache de trabalho. Isso reduz exposição ao enviar contexto a um construtor Docker; não foi constatado vazamento de imagem publicada. |
| Baixa | A tela de senha contava caracteres, enquanto bcrypt é limitado por bytes UTF-8. | Frontend e backend concordam com o limite de 72 bytes e explicam o efeito de acentos e emojis. |
| Baixa | Favoritos/sessões com formato inválido no navegador podiam derrubar partes da vitrine; o último pedido dependia do slug na URL. | Validação do armazenamento local e separação do pedido recente pelo slug efetivamente carregado. |
| Baixa | Salvar a loja em modo Supremo gravava a preferência no armazenamento errado. | A gravação usa o armazenamento da sessão de gestão, como a leitura já fazia. |
| Baixa | A documentação ainda falava em confirmação por link e afirmava que contas demo não existiriam em produção. | Instruções ajustadas para códigos de 8 números e alerta preciso sobre contas demo importadas de um banco local. |

As versões verificadas após a atualização são `body-parser 2.4.0`, `multer 2.5.0`, `qs 6.17.1` e
`minimatch 11.0.8`. Como o Nodemon 3.1.14 ainda declarava a série 10 do minimatch, foi incluído um
`override` limitado a essa dependência. A filtragem de arquivos do Nodemon foi verificada com a
versão substituída. Esse override deve ser reavaliado quando o Nodemon atualizar sua própria dependência.

Os avisos de alta gravidade são documentados pelos mantenedores do
[body-parser](https://github.com/expressjs/body-parser/security/advisories/GHSA-27r3-jxmh-p828) e do
[Multer](https://github.com/expressjs/multer/security/advisories/GHSA-q7qp-rjg7-q26m).
O alerta do Multer envolve um filtro assíncrono que esta implementação não configura; a atualização
remove a versão afetada, sem afirmar que esse cenário era explorável nesta aplicação.
Não foram executados ataques de negação de serviço contra o servidor usado pela loja.

**Verificações concluídas:**

- Antes das mudanças: 28 testes de unidade/interface e 28 resultados na suíte de integração, todos aprovados.
- Seis cenários adicionais reproduziram falhas antes da correção: corpos inválidos, valores monetários,
  mudança de frete, cache, remoção de imagem compartilhada e valor inválido de pagamento.
- Depois das mudanças: 37 testes de unidade/interface e 38 resultados na suíte de integração, todos aprovados.
  A contagem da integração inclui o teste principal que agrupa os cenários, conforme o relatório do Node.
- As integrações exercitam HTTP e MySQL reais em banco exclusivo `joinloja_test_<identificador aleatório>`.
  Cobrem também isolamento entre lojas, uploads, variações, concorrência de estoque, recuperação de conta,
  sessões revogadas, notificações repetidas, expiração, estorno e administração da plataforma.
- `npm audit`: zero vulnerabilidades conhecidas na árvore instalada ao concluir a revisão;
  resultado registrado em [backend/revisao-auditoria.json](backend/revisao-auditoria.json).
- Sintaxe dos scripts JavaScript e dos scripts embutidos nos HTMLs validada.
- `index.html`, `plataforma.html`, `admin.html`, `supremo.html` e `loja.html`: HTTP 200,
  com 82 referências locais encontradas nos HTMLs respondendo sem erros. Essa contagem inclui links
  repetidos entre páginas e não representa uma varredura de todos os recursos declarados dentro dos CSSs.
- Testes executados com Node.js 24.14.0 e o servidor MySQL/MariaDB local do XAMPP.

E-mails foram capturados em memória nos testes, e pagamentos foram simulados. Nenhuma cobrança real
nem envio de mensagem a terceiros foi realizado. Os dados e as credenciais do ambiente da loja foram preservados.

**Limitações da verificação:** a tentativa de conferir as telas visualmente foi bloqueada pelo mecanismo
de controle de navegador, que não conseguiu identificar a URL atual com segurança. Portanto, não foi
concluída uma validação visual em desktop/celular. Também não foram executados build/deploy Docker,
testes de carga, entrega real por SMTP ou homologação junto ao Mercado Pago. Esses pontos não devem
ser interpretados como aprovados pelos testes locais.

**Pendências recomendadas, em ordem de impacto:**

1. **Repetição de pedidos após falha de conexão.** A trava adicionada evita envios simultâneos na mesma
   tela. A API ainda precisa de uma chave de idempotência persistida: se o servidor concluir o pedido e
   a resposta se perder, uma nova tentativa posterior pode gerar outro pedido. A evolução deve guardar
   a chave, o conteúdo da solicitação e a resposta, com teste de concorrência e de recuperação após falha.
2. **Proteção do navegador.** A CSP ainda permite scripts inline porque há muitos `onclick` e scripts
   embutidos. Tokens de lojista/cliente continuam no `localStorage`. Não foi confirmado um caminho de
   XSS nesta revisão, mas uma futura falha de injeção poderia acessar esses tokens. Recomenda-se migrar
   os eventos para scripts externos, restringir a CSP e projetar sessões com cookies HttpOnly e proteção
   CSRF em conjunto. A simples troca do armazenamento não resolve toda essa classe de problema.
3. **Reconciliação de pagamentos.** Além de consultar a API autenticada, considerar assinatura de webhook
   por loja e uma fila durável para consultas/reprocessamentos. Atualmente depende do webhook, da tela
   de confirmação ou da expiração das reservas; não há acompanhamento periódico completo de todos os
   pedidos já pagos. Alertas também não têm um fluxo próprio de resolução documentada no painel.
4. **Cancelamento após envio.** O cancelamento manual devolve estoque e não estorna dinheiro. Antes de
   cancelar um pedido enviado/entregue, o lojista precisa conferir a devolução física. Recomenda-se um
   fluxo separado de devolução, com confirmação de recebimento da mercadoria e histórico.
5. **Escala e manutenção.** Catálogo, clientes e produtos carregam listas completas; pedidos do painel
   ficam limitados aos 200 mais recentes. Rate limiting e controle de consultas são locais ao processo.
   Para múltiplas instâncias e catálogos grandes, serão necessários paginação, índices medidos com dados
   representativos, armazenamento compartilhado dos limites e rotina para uploads abandonados.
6. **Organização do código e histórico.** `admin.js` concentra muitas responsabilidades; rotas e páginas
   comprimidas em linhas extensas dificultam revisão. Recomenda-se separar por funcionalidade e adotar
   lint/formatação. A pasta fornecida não é um repositório Git inicializado, então não há histórico de
   commits para comparar ou restaurar mudanças. Foi criada uma cópia anterior dos arquivos modificáveis.
7. **Homologação antes de publicar.** Conferir responsividade, teclado/acessibilidade, envio SMTP,
   credenciais de teste do Mercado Pago, restauração de backup e a imagem Docker real. Ao importar um
   banco de desenvolvimento, revisar contas demo e acessos administrativos; `NODE_ENV=production`
   não remove automaticamente essas contas.

As correções estão no workspace. Uma cópia anterior do código e dos documentos usados na revisão está
em `backups/revisao-20261116/`, sem `.env` nem cópia nova do banco. Ela serve para comparação dos arquivos;
não é um backup completo dos dados da plataforma.

Para carregar as alterações em um servidor já aberto, reinicie o backend e recarregue o navegador com
Ctrl+F5. Em outra instalação, atualize os arquivos e execute `npm.cmd ci` dentro de `backend` antes de
reiniciar. Os comandos de verificação continuam sendo:

```powershell
npm.cmd test
npm.cmd run test:integracao
npm.cmd audit
```

Não use `setup` ou `reset` para aplicar esta revisão.
