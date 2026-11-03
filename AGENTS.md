# AGENTS.md

## Project

Nuxt 4 PWA (Vue 3 + TypeScript) offline-first, **SPA puro** (`ssr: false`). Cada
utilizador tem a sua própria base de dados **SQLite WASM** (sql.js) no dispositivo,
guardada no **OPFS** num Web Worker e **encriptada whole-file** (AES-GCM + PBKDF2)
derivada da password. Não há base de dados partilhada no servidor: o Nitro serve os
assets e apenas uma API de emparelhamento/sincronização **zero-knowledge** (guarda
só blocos cifrados, nunca os dados).

Package manager: **npm**. Convenções: Conventional Commits; feature branches -> PR
into `main`.

## Layout (Nuxt 4 `app/` structure)

- `app/` - cliente.
  - `app/pages/` - rotas: `index` (painel), `seguranca`, `entrar`, `backup` e, para
    as secções com abas Ver/Inserir, um pai (`planos.vue`, `contas.vue`, `gastos.vue`,
    `rendimentos.vue`, `desafios.vue`) com `<NuxtPage />` + filhos `index.vue` (Ver) e
    `inserir.vue` (Inserir/Editar, aceita `?id=`).
  - `app/layouts/default.vue` + `app/components/NavApp.vue` - casca e menu.
  - `app/components/SubNav.vue` - abas Ver/Inserir de cada secção.
  - `app/pages/contas/movimentar.vue` - depósito e transferência entre contas.
  - `app/utils/` - `formato.ts` (dinheiro/%/mês), `dominio.ts` (listas permitidas +
    `ehContaInvestimento`), `valor-base.ts`, `moedas.ts`, `relatorio.ts` (PDF),
    `download.ts`, `desbloqueio.ts` (estado de sessão).
  - `app/composables/` - `useRecursos.ts` (CRUD genérico), `useDados.ts` (leitura
    reativa), `useMoedas.ts`, `useValorBase.ts`.
  - `app/types/dominio.ts` - tipos das linhas da BD.
  - `app/i18n/` - traduções: um ficheiro por língua (`pt.ts` é a fonte de
    verdade das chaves; `en.ts`, `fr.ts`, `de.ts`), `erros.ts` (mensagens de erro
    PT -> chave) e `index.ts` (línguas + `mensagens`).
  - `app/components/ConexaoChaveSync.vue` / `ConexaoPares.vue` - cartão da chave
    de sincronização e lista de dispositivos da página `/conexao`.
  - `app/db/` - **camada de dados local**:
    - `schema.ts` - embute `db/schema.sql` via `?raw`.
    - `db.worker.ts` - Web Worker com o sql.js: CRUD, operações, backup, segurança e
      persistência no OPFS (encriptada quando há password).
    - `cliente.ts` - cliente RPC do worker (`listar/criar/atualizar/remover`,
      `investir/resgatar/transferencia`, `exportar/restaurar/apagar`,
      `desbloquear/definirPassword/...`, `sincronizar` e gestão da chave de sincronização).
    - `repositorio.ts` - CRUD genérico (whitelist de recursos/colunas), desacoplado da
      BD via `ContextoBD` (testável em Node com sql.js).
    - `operacoes.ts` - investir/resgatar/transferência (regras nos triggers).
    - `cifra.ts` - PBKDF2-SHA256 + AES-GCM (whole-file, chave-mestre + chave de recuperação).
    - `chave-sync.ts` - chave de sincronização (AES-256) + cifra ponta-a-ponta dos eventos.
    - `chave-dispositivo.ts` - par de chaves RSA-OAEP do dispositivo (partilha automática da chave de sincronização durante o emparelhamento).
    - `sincronizacao.ts` - fusão idempotente de eventos recebidos (dedup por `id_evento`).
    - `ids.ts` - IDs globais (`offset * ESPACAMENTO`) e `proximoId` (IDs explícitos no intervalo próprio).
    - `storage.ts` - interface `Storage` + `OpfsStorage` (persistência no OPFS do browser).
    - `migracoes.ts` - migrações de schema (`garantirSchemaSync`), testáveis em Node.
    - `backup.ts` - validação de ficheiros de backup (`validarBackup`).
    - `contexto-sqljs.ts` - adaptador `ContextoBD` -> sql.js.
  - `app/middleware/entrar.global.ts` - bloqueio de sessão (verifica se a BD está
    encriptada via o worker).
  - `app/assets/css/main.css` - tema escuro (registado em `nuxt.config.ts` `css`).
- `db/schema.sql` - tabelas + triggers (9 tabelas). Aplicado pelo worker.
- `scripts/generate-icons.mjs` - regenera os ícones PWA (Node puro).

## Convenções de dados (frontend <-> BD)

- **Dinheiro**: a BD guarda cêntimos em `INTEGER`; o frontend mostra € e usa
  `paraCentimos()` / `euroDeCentimos()` (`app/utils/formato.ts`).
- **Percentagens**: o frontend envia `%` (ex.: `10`) e a BD converte para `0.10` via
  trigger. Num `PATCH` envia sempre as três (a soma tem de dar 100%).
- **`mes_ano`**: formato `MM-AAAA`; usar `inputParaMesAno`/`mesAnoParaInput` com
  `<input type="month">`.
- **Efeitos nos saldos**: o saldo das contas é mantido apenas pelo `Movimento` (fonte
  única). Gastos/rendimentos criam/sincronizam/apagam o `Movimento` correspondente via
  trigger, e o trigger do `Movimento` debita/credita a conta e recusa
  `Saldo insuficiente`.
- **Recursos**: o `repositorio.ts` define a whitelist (`planos`, `percentagens-plano`,
  `contas`, `gastos`, `rendimentos`, `desafios`, `posicoes-investimento`, `movimentos`);
  para expor novas tabelas basta acrescentar uma entrada em `RECURSOS`.
- **Subtipo de conta**: `Conta` tem `subtipo_de_conta` (NULL exceto para `Poupança`),
  com os valores `Poupança Normal`, `Poupança Investimento` e `Poupança Seguro`.
  Obrigatório para Poupança (imposto por triggers `trg_conta_poupanca_validar_*`).
- **Conta de investimento**: `tipo Investimento` (corretora) ou `Poupança` do subtipo
  `Poupança Investimento`. Centralizado em `ehContaInvestimento()` (`app/utils/dominio.ts`).
- **Movimentos (extrato)**: o `Movimento` é o livro-razão por conta (`data` em
  `AAAA-MM-DD`, `valor` com sinal e `saldo_apos` calculado por trigger). O extrato de
  `/contas` mostra esses movimentos e marca os automáticos com badge `Gasto`/`Rendimento`.
- **Regras de transferência**: Refeição não transfere; Poupança só para a sua conta à
  Ordem; Ordem para outras Ordem, corretoras e Poupanças ligadas (`id_conta_mae`);
  Investimento para qualquer conta (exceto ela própria e Refeição).
- **Investir/resgatar**: investir cria movimento com `origem_investimento = 1`
  (trigger `trg_movimento_investimento_reverter` reverte `valor_investido` ao apagar).

## Segurança (encriptação)

- A BD é encriptada **whole-file** com AES-GCM 256. Uma **chave-mestre (MK)**
  aleatória encripta os dados; a MK fica embrulhada com o PIN (6 algarismos,
  **Argon2id**, 64 MiB/3 iterações via `hash-wasm`) e com uma **chave de
  recuperação** (hex, 128 bits, PBKDF2), ambas guardadas localmente
  (`app/db/cifra.ts`, formato **versão 3**). Ficheiros da versão 2 (PIN com
  PBKDF2) continuam a abrir e são migrados para v3 no primeiro desbloqueio.
  Motivo: com 1 milhão de PINs possíveis, PBKDF2 deixava um ficheiro copiado
  vulnerável a força bruta com GPU em minutos.
- O PIN **nunca é guardado**: `desbloquear` deriva a chave e tenta desembrulhar a
  MK; se a tag GCM validar, o PIN está correto.
- **Sessão persistente** (`app/db/sessao.ts`): após o desbloqueio, a MK é
  **embrulhada** com uma chave de sessão (PUK, CryptoKey não-extraível) via Web
  Crypto (AES-GCM) e o resultado (nunca a MK em claro) é guardado no IndexedDB.
  Assim um reload/update do service worker **não volta a pedir o PIN**. Os dados
  lidos do IndexedDB são validados (versão/tipo/tamanho + tag GCM) antes de usar.
  `bloquear` (menu/inatividade), `apagar` e `remover-password` apagam a MK
  embrulhada. Trade-off aceite: a PUK e a MK embrulhada vivem no mesmo origin,
  por isso um XSS conseguiria desembrulhar a MK (para esse cenário só o PIN em
  cada acesso protege).
- **CSP/hardening** (`nuxt.config.ts` → `nitro.routeRules`): CSP estrita onde dá
  (`object-src none`, `frame-ancestors none`, `connect-src 'self'`), mantendo o
  que o Nuxt 4 (importmap inline) e o sql.js (WASM) exigem (`script-src
  'unsafe-inline' 'wasm-unsafe-eval'`). Mais `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` e
  `Permissions-Policy`. O `v-html` é usado **só** em strings i18n estáticas
  (nunca com input do utilizador); todo o resto passa pelo escaping do Vue.
- **Recuperação**: ao definir o PIN é gerada uma chave de recuperação (mostrada ao
  utilizador e enviada por email); `recuperar` desembrulha a MK com ela e permite
  definir um PIN novo (`definir-pin-novo`) sem perder os dados.
- Sem PIN, a BD fica guardada crua no OPFS (`pm.db`). Com PIN, fica encriptada
  (o primeiro byte `2`/`3` distingue os dois casos). O email de recuperação é
  guardado em claro em `pm.email` (acessível sem desbloquear).

## Sincronização (zero-knowledge)

- Cada mutação local gera um **evento** na tabela `Evento` (a `_sync_log`), com
  `id_evento` monotónico (`offset + sequência`, via `ids.ts`). O offset por
  dispositivo torna os IDs globalmente únicos.
- Os eventos são **cifrados ponta-a-ponta** com uma **chave de sincronização**
  (AES-256, hex de 64 chars, `chave-sync.ts`) antes de irem para o servidor. O
  servidor (`server/api/sync`) guarda apenas `{ id_evento, seq, payload }` — nunca
  vê o conteúdo.
- A chave de sincronização é **dedicada** (independente do PIN/recuperação),
  gerada no primeiro dispositivo do grupo. Durante o emparelhamento é
  **partilhada automaticamente** entre os dispositivos (zero-knowledge): cada
  dispositivo tem um par de chaves RSA-OAEP (`chave-dispositivo.ts`), a chave
  pública fica registada no servidor e o dono da chave de sincronização
  cifra-a com a chave pública do par (`/api/conexao/chave-sync`, relé que só
  guarda o blob cifrado); o par decifra com a sua chave privada e guarda-a.
  A transferência manual (código/QR/colar) continua disponível como alternativa.
  A chave fica guardada no OPFS (`pm.sync`), cifrada com a chave-mestre quando
  existe PIN; o par de chaves RSA fica em `pm.chave-dispositivo`.
- **Autenticação dos dispositivos**: cada browser gera um **token secreto**
  (32 bytes, `pm.dispositivo.token` no `localStorage`); o servidor guarda só o
  SHA-256 (`token_hash`). Todos os pedidos à API levam `x-pm-id` + `x-pm-token`
  (`app/utils/credenciais.ts` → `server/utils/autenticacao.ts`), por isso
  conhecer o ID de um dispositivo não chega para agir em seu nome. Dispositivos
  anteriores aos tokens ficam com o primeiro token apresentado (migração).
- **Emparelhar exige consentimento**: o dispositivo que já está no grupo gera um
  **código de convite** (8 caracteres, uso único, válido 10 min,
  `server/utils/convites.ts`, `/api/conexao/convite`) e o outro introduz-o em
  `/api/conexao/emparelhar`. O ID do dispositivo já não serve para emparelhar.
- **Chave pública fixada (TOFU)**: a chave pública de cada par fica fixada no
  primeiro contacto (`pm.dispositivo.chaves-fixadas`). Se mudar, a chave de
  sincronização **não** lhe é enviada automaticamente até o utilizador comparar a
  **impressão digital** (SHA-256, mostrada em `/conexao`) e confiar na nova chave.
- **Limite de pedidos** por IP em `/api/*` (`server/middleware/limite.ts`):
  apertado em `emparelhar`/`registar`/`convite`, folgado no resto (polling).
- **Limites da sincronização** (`server/utils/limites-sync.ts`): até 200
  eventos por pedido (o cliente envia em lotes), payload base64 até 32 KB,
  respostas paginadas a 1000 eventos (`mais` + `versao`), quota por grupo
  (`PM_MAX_EVENTOS_SALA`, `PM_MAX_BYTES_SALA`) e tamanho máximo do corpo
  (`server/middleware/tamanho.ts`).
- **Privacidade**: o servidor guarda nome, browser, país e última presença de
  cada dispositivo. O IP só serve para obter o país no momento do pedido e
  **não é guardado** (os registos antigos são limpos).
- **Emparelhamento persistente**: a lista de pares fica no `localStorage`
  (`pm.dispositivo.pares`, objetos completos) como **fonte de verdade** — o
  servidor (`.data/`, efémero) é apenas o espelho. Se o servidor perder o
  registo num deploy, o dispositivo re-regista com o MESMO id (com o mesmo
  token) e pede para re-estabelecer os pares guardados no browser
  (`/api/conexao/restabelecer`): o servidor só refaz cada ligação quando **os
  dois lados** o pedem; se a rede falhar, mostra a lista em cache em
  vez de vazia. A presença (online/offline) vem do `visto_em` (heartbeat de 5s
  via `/api/conexao/estado`), com limiar de 15s em `estaOnline()`. O heartbeat
  é feito **só** pelo plugin `conexao.client.ts`, que publica o dispositivo e os
  pares no estado partilhado (`useEstadoConexao`); a página `/conexao` reage a
  esse estado. No servidor a presença fica **em memória**
  (`server/utils/presenca.ts`) e só é gravada quando browser/país mudam ou de
  10 em 10 minutos.
- A sincronização é **offline-first**: as escritas vão sempre para a réplica local;
  `sincronizar()` (`cliente.ts`) empurra/aplica eventos em segundo plano via
  `/api/sync`, com dois cursores persistidos (`push` por `id_evento` próprio,
  `pull` por `seq`). O servidor dedup por `id_evento`; a fusão local
  (`sincronizacao.ts`) também.
- Com `DATABASE_URL`, o servidor guarda os eventos no **Postgres**
  (`server/lib/eventos-postgres.ts`, tabelas `sync_eventos` + `sync_epoch`): o
  `epoch` persiste e os deploys deixam de obrigar a reenviar o histórico. Os
  testes usam o PGlite (Postgres em WASM) com o mesmo executor.
- Sem `DATABASE_URL`, o servidor guarda os eventos em `.data/` (**disco efémero**). Como um deploy
  (Render free) apaga esse diretório, o servidor mantém um **`epoch`** (gerado
  uma vez em `.data/epoch`); quando o `epoch` muda, os clientes **reposicionam os
  cursores a 0 e reenviam todo o histórico próprio** (idempotente) — reconstruindo
  o log e curando dispositivos que ficaram "a zero" após um deploy.
- Os IDs dos registos criados localmente são gerados **explicitamente** no intervalo
  do dispositivo (`ContextoBD.proximoId`), não pelo AUTOINCREMENT — assim, aplicar
  eventos com IDs de outros offsets não empurra a sequência local para fora do
  intervalo próprio.
- Os movimentos **derivados** de Gasto/Rendimento (criados por trigger) usam
  `id_movimento` **negativo e determinístico** — par (`-id*2`) para Gasto, ímpar
  (`-(id*2+1)`) para Rendimento — ficando fora do espaço de IDs positivos dos
  movimentos sincronizados/criados manualmente (evita colisões entre dispositivos).
- A fusão (`sincronizacao.ts`) aplica eventos em **várias passagens**, adiando os
  que dependem de outros ainda não aplicados (ex.: FK / trigger). Se no fim um
  evento continua a falhar apenas com **"registo não encontrado" (404)**, é um
  **no-op** (registo apagado/nunca existiu): é registado para encaminhamento e a
  sincronização **não fica presa**. Erros reais (trigger/validação) são lançados.
- A regra de **não criar plano com data anterior** é do **frontend**
  (`planos/inserir.vue`), não da BD — o trigger `trg_plano_nao_anterior` foi
  removido (migração em `garantirSchemaSync`), porque bloqueava a fusão de planos
  de meses diferentes entre dispositivos. Os estados Ativo/Anterior/Arquivado são
  mantidos por `atualizarEstadosPlano` (repositório).

## Commands

- `npm run dev` / `npm run build` / `npm run preview`
- `npm run icons` - regenera os ícones PWA
- `npm test` (vitest) / `npm run test:e2e` (playwright)
- `npm run lint` (ESLint, `eslint.config.mjs`) / `npm run typecheck` (vue-tsc nos
  tsconfigs gerados em `.nuxt/`)
- `npm install`/`npm ci` correm `nuxt prepare` (`postinstall`): os testes
  unitários e o typecheck precisam do `.nuxt/` gerado.
- `npm run offline:smoke` - smoke test de offline: serve a build de produção e
  verifica que a app abre e navega offline (service worker + navigateFallback)
- `npm run release` - publica uma release com `semantic-release` (ver «Versionamento»)

## Versionamento

- Versão **automática** via **semantic-release** (`.releaserc.json`): analisa
  commits *Conventional Commits* no `main`, gera `CHANGELOG.md`, atualiza
  `package.json`/`package-lock.json` e cria a tag + GitHub Release.
- A versão lida do campo `version` do `package.json` é injetada no build em
  `runtimeConfig.public.appVersion` (`nuxt.config.ts`) e mostrada no rodapé de
  `/informacao` (`appVersion` no `app/pages/informacao.vue`). Não escrever a
  versão à mão em lado nenhum.
- CI: `.github/workflows/ci.yml` corre em cada PR (lint, typecheck, testes
  unitários, build, e2e em desktop e smoke test offline).
  `.github/workflows/release.yml` corre no push para `main`. O primeiro
  release parte do tag `v0.1.0` (sem ele, o semantic-release salta para `1.0.0`).

Safari: a validação em WebKit (Playwright) não é possível neste ambiente
(macOS 14 — browser "frozen" e incompatível, erro `Page.overrideSetting:
PushAPIEnabled`). A validação em Safari/iOS real fica pendente. O código usa
`createSyncAccessHandle` em worker (suportado desde o Safari 15.4+) com fallback
assíncrono `getFile`/`createWritable` para Safari mais antigo.

## Database

- O `OpfsStorage` (`app/db/storage.ts`) corre as operações **em fila**: os
  timers de persistência/backup correm fora da fila de mensagens do worker e
  dois `createSyncAccessHandle` no mesmo ficheiro colidem.
- `sql.js` (SQLite WASM, in-memory) corre num **Web Worker**; `db.export()` serializa
  para OPFS. `PRAGMA foreign_keys = ON` é reaplicado após cada `export()` (que
  fecha/reabre a ligação). As mensagens do worker são processadas **em fila** para
  evitar corridas.
- **Escritas duráveis**: cada mutação do utilizador é gravada no OPFS antes de
  o worker responder (`confirmarEscrita` em `db.worker.ts`). Numa rajada de
  mensagens já em fila, só a última grava (as anteriores usam o debounce de
  ~250 ms de `marcarSujo`). Antes, só havia o debounce e um reload/fecho logo a
  seguir a gravar perdia a escrita.
- **Gravação atómica** (`OpfsStorage.gravarSeguro`): escreve `<nome>.tmp`,
  depois a marca `<nome>.tmp.ok`, depois o ficheiro e apaga ambos. Ao ler, com
  marca usa a cópia (e repara o principal); sem marca ignora a cópia. Se o
  `pm.db` faltar mas houver snapshots, o arranque restaura o mais recente em vez
  de criar uma BD vazia.
- Sem Postgres, os eventos do servidor são guardados em **append-only NDJSON**
  (`.data/eventos.ndjson`) com índice em memória (`server/utils/eventos.ts`), não
  num JSON reescrito a cada sincronização. Migra o formato antigo
  (`eventos.json`) automaticamente.
- O schema (tabelas + triggers + índices) está em `db/schema.sql` (aplicado pelo worker
  via `?raw`). **Não há migration tooling**: altera o schema diretamente e mantém os
  testes unitários (sql.js em Node) em `tests/unit/` alinhados.
- Regras de negócio implementadas por triggers (não no código): conversão de
  percentagens, débito/crédito e reversão de saldos, recusa de saldo insuficiente.

## PWA

- `<link rel="manifest">` é injetado **apenas** pelo `<VitePwaManifest />`
  (`app/app.vue`); remover esse componente deixa de emitir o manifest.
- `ssr: false` + `nitro.prerender.routes: ['/']` pré-renderiza o `index.html` (app
  shell) para o service worker o precachear; `workbox.navigateFallback` serve-o nas
  navegações offline. O `sql-wasm.wasm` também é precacheado (`globPatterns` inclui
  `wasm`).
- Service worker registado automaticamente (`registerType: 'prompt'` + `client.
  periodicSyncForUpdates: 60`); quando há uma versão nova, a app mostra um aviso
  (`AtualizacaoDisponivel.vue` via `$pwa.needRefresh`/`$pwa.updateServiceWorker`) em
  vez de recarregar sozinha — evita o telemóvel ficar preso em cache. `sw.js` +
  `manifest.webmanifest` são emitidos no build.

## Dependências

- `npm run dev` passa `--host localhost` de propósito: o `@nuxt/cli` 4.0.1
  grava `"hostname": {}` em `node_modules/.cache/nuxt/dev-server.json` e, a
  partir do segundo arranque sem host explícito, falha com
  `options.hostname.toLowerCase is not a function`. Remover quando o
  `@nuxt/cli` corrigido estiver estável.

## npm 12 install scripts

npm 12 bloqueia install scripts não aprovados. É esperado e não bloqueia: `sql.js`
não precisa de build, e o `esbuild` usa o pacote de plataforma opcional. Se uma
dependência precisar mesmo de um script de build, corre
`npm install-scripts approve <pkg>`.
