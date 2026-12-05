# TOP-LORDS — Central Estratégica MR BILLS

Painel: https://wermeson-campos.github.io/TOP-LORDS/

O HTML conserva a referência estratégica histórica e as calculadoras. Novas movimentações e anotações usam uma API privada Cloudflare Workers + D1. O histórico que já estava no HTML/repositório permanece público. Nenhuma credencial deve entrar no Git.

## Uso

Entre com o código privado em cada navegador. A migração lê `tl-v5-20261204` (version 5, moves/notes), mantém a chave original intacta e incorpora registros automaticamente. IDs determinísticos evitam duplicar o mesmo backup em dois dispositivos. A sessão dura 30 dias. Sair mantém a cópia local: use aparelhos pessoais.

Os registros são enviados ao salvar, ao voltar à janela, ao recuperar a rede e a cada 30 segundos com o painel visível. A fila offline persiste em `tl-v6-central`. Sem espaço no navegador, a interface informa a falha. Não há integração com a conta do jogo.

Importações v5/v6 são aditivas, preservando os registros existentes. Entradas idênticas de backups antigos são deduplicadas pelo conteúdo e ocorrência: ações realmente distintas com exatamente os mesmos campos não podem ser distinguidas retrospectivamente. Movimentações simultâneas são preservadas, mesmo se o saldo consolidado se tornar negativo; o saldo é uma referência histórica, não o saldo confirmado do jogo.

## Atualizações pela conversa

O agente usa `server/chat-update.mjs` com um arquivo de operações e credenciais privadas externas ao repositório. O endpoint exige `CHAT_KEY`; não é uma automação que lê conversas sozinho. Cada atualização solicitada no chat é enviada pelo agente, com ID estável para repetição segura. Novos fatos estratégicos podem ser registrados como notas privadas; alterações do resumo histórico exigem edição explícita do HTML público.

## Segurança e operação

- `ACCESS_KEY`, `CHAT_KEY` e `SESSION_KEY`: apenas Cloudflare Secrets e cópia privada do proprietário. Código de acesso aleatório de alta entropia; sessões assinadas; limite de tentativas de login por IP/minuto. Uma identidade de proprietário, sem cadastro público.
- API aceita o Origin do GitHub Pages e exige autenticação para dados e backups. CORS não substitui autenticação.
- Registros imutáveis com ID único; conflito de conteúdo aborta o lote inteiro. SQL parametrizado. Renderização de notas com textContent.
- Backups atômicos antes/depois de cada lote e diário às 06:00 UTC (03:00 Brasília). Retém pelo menos 30 dias e as 500 cópias mais recentes; não há cópia externa automática em outro provedor.
- A seção Backup lista e baixa cópias centrais privadas. Importá-las recupera registros ausentes, sem desfazer registros posteriores. Para recuperação integral a um ponto anterior, o administrador deve exportar a base atual e restaurar via D1 Time Travel, com autorização explícita do proprietário; limpar/reconciliar os caches dos dispositivos antes de reconectar, para impedir reenvio de operações posteriores.
- Para revogar todas as sessões, trocar `SESSION_KEY`; para revogar o agente, trocar `CHAT_KEY`; para trocar o código, trocar `ACCESS_KEY` e `SESSION_KEY`.

## Desenvolvimento

`npm test` executa testes de migração, validação e união de registros. Use Wrangler compatível com a data configurada. Crie `.dev.vars` privado com as três chaves para desenvolvimento. Não use dados reais nos testes.

```sh
wrangler d1 execute mr-bills-central --local --file server/schema.sql
wrangler dev
wrangler deploy
```

O banco de produção e a migração inicial já foram criados. Não recrie nem limpe o banco ao publicar atualizações. O arquivo `wrangler.jsonc` contém somente identificadores públicos; as credenciais são fornecidas por secrets.
