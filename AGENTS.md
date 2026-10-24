# AGENTS.md

## Project

Nuxt 4 PWA (Vue 3 + TypeScript) with a **server-side SQLite** database and an in-repo
**MCP server** for schema/data changes. Package manager: **npm** (use it, not pnpm/yarn).
Conventions: Conventional Commits; feature branches -> PR into `main`.

## Layout (Nuxt 4 `app/` structure)

- `app/` - Nuxt 4 client dir.
  - `app/pages/` - rotas: `index` (painel), `seguranca`, `entrar` e, para as secções com
    abas Ver/Inserir, um pai (`planos.vue`, `contas.vue`, `gastos.vue`,
    `rendimentos.vue`, `desafios.vue`) com `<NuxtPage />` + filhos `index.vue` (Ver) e
    `inserir.vue` (Inserir/Editar, aceita `?id=`).
  - `app/layouts/default.vue` + `app/components/NavApp.vue` - casca e menu na barra
    superior (links em linha no ecrã grande, painel com botão "Menu" no ecrã pequeno).
  - `app/components/SubNav.vue` - abas Ver/Inserir de cada secção.
  - `app/pages/contas/movimentar.vue` - depósito e transferência entre contas (aba
    "Movimentar"; a transferência cria dois movimentos atómicos via `/api/transferencia`).
  - `app/utils/formato.ts` / `dominio.ts` - formatação (dinheiro/%/mês, auto-importadas) e
    listas de valores permitidos pelo schema.
  - `app/composables/useRecursos.ts` - cliente do CRUD genérico + `mensagemDeErro`.
  - `app/types/dominio.ts` - tipos das linhas da BD.
  - `app/middleware/entrar.global.ts` - bloqueio de sessão quando há password (nível de UX).
  - `app/assets/css/main.css` - tema escuro (registado em `nuxt.config.ts` `css`).
- `server/` - Nitro. `server/utils/db.ts` é auto-importado como `useDatabase()`.
  - `server/utils/recursos.ts` - registo de recursos/colunas do CRUD (whitelist).
  - `server/api/recursos/[recurso]/...` - CRUD genérico (GET/POST/GET/PATCH/DELETE).
  - `server/api/painel.get.ts` - resumo do mês para a página inicial.
  - `server/api/transferencia.post.ts` - transfere entre duas contas (dois movimentos atómicos).
    Regras: Refeição não entra em transferências (só gastos/depósitos); Poupança só
    transfere para a sua conta à Ordem associada; Ordem só transfere para outras
    contas à Ordem, para corretoras (Investimento independente) e para as Poupanças
    (incluindo investimento) ligadas a ela (`id_conta_mae`); Investimento transfere
    para qualquer conta (excepto ela própria e Refeição).
  - `server/api/seguranca/*` - definir/alterar/verificar password (hash `scrypt`).
  - `server/api/db/status.get.ts` - verificação de conectividade.
- `mcp/sqlite-server.mjs` - MCP over stdio (ver abaixo).
- `scripts/db-init.mjs`, `scripts/generate-icons.mjs` - utilities.
- `data/app.db` - local SQLite (gitignored). `opencode.json` - OpenCode MCP config.

## Convenções de dados (frontend <-> BD)

- **Dinheiro**: a BD guarda cêntimos em `INTEGER`; o frontend mostra € e usa
  `paraCentimos()` / `euroDeCentimos()` (`app/utils/formato.ts`).
- **Percentagens**: o frontend envia `%` (ex.: `10`) e a BD converte para `0.10` via trigger.
  Num `PATCH` envia sempre as três (a soma tem de dar 100%).
- **`mes_ano`**: formato `MM-AAAA` (ex.: `10-2026`); usar `inputParaMesAno`/`mesAnoParaInput`
  com `<input type="month">`.
- **Efeitos nos saldos**: o saldo das contas é mantido apenas pelo `Movimento` (fonte única).
  Gastos/rendimentos criam/sincronizam/apagam o `Movimento` correspondente via trigger
  (`origem`/`origem_id`), e o trigger do `Movimento` debita/credita a conta e recusa
  `Saldo insuficiente` (HTTP 400).
- **Recursos**: `/api/recursos/:recurso` cobre `planos`, `percentagens-plano`, `contas`,
  `gastos`, `rendimentos`, `desafios`, `posicoes-investimento`, `movimentos`; para expor
  novas tabelas basta acrescentar uma entrada em `server/utils/recursos.ts`.
- **Subtipo de conta**: a `Conta` tem um campo `subtipo_de_conta` (NULL exceto para
  `Poupança`, onde é obrigatório) com os valores `Poupança Normal`,
  `Poupança Investimento` e `Poupança Seguro`. A obrigatoriedade para Poupança (e a
  proibição noutros tipos) é imposta pelos triggers `trg_conta_poupanca_validar_*` e
  validada também no frontend. O tipo `Investimento` continua a ser um tipo separado e
  intocado.
- **Conta de investimento**: tanto o tipo `Investimento` (corretora, sem conta à Ordem)
  como a `Poupança` do subtipo `Poupança Investimento` (banco tradicional, atrelada a
  uma conta à Ordem) partilham as caraterísticas de investimento (valor líquido,
  valor investido, valor atual, variação e posições). O helper `ehContaInvestimento()`
  (`app/utils/dominio.ts`) e a condição SQL
  `tipo_de_conta = 'Investimento' OR (tipo_de_conta = 'Poupança' AND subtipo_de_conta = 'Poupança Investimento')`
  centralizam essa definição (triggers de posições e `investir`/`resgatar`).
- **Movimentos (extrato)**: a tabela `Movimento` é o livro-razão por conta (`data` em
  `AAAA-MM-DD`, `valor` com sinal — negativo = débito, positivo = crédito — e `saldo_apos`
  calculado por trigger). Gastos/rendimentos têm um `data` (dia) opcional: se vazio, o
  movimento gerado fica no dia 1 do mês. O extrato de `/contas` mostra esses movimentos,
  filtra por dia/mês/ano (filtragem no cliente) e marca os automáticos com badge `Gasto`/
  `Rendimento` (editáveis/apagáveis na secção de origem, não no extrato).

## Commands

First run: `npm install` -> `npm run db:init` -> `npm run dev`. Copy `.env.example`
to `.env` to override `SQLITE_PATH`.

- `npm run dev` / `npm run build` / `npm run preview`
- `npm run db:init` - create `data/app.db` if missing and, when it has no tables,
  apply `db/schema.sql` (bootstrap do esquema)
- `npm run icons` - regenerate PWA icons (pure Node, no image deps)
- `npm run mcp:sqlite` - run the MCP server manually (for debugging)
- Run a built server with `node .output/server/index.mjs` **from the repo root**
  (relative `SQLITE_PATH` resolves against process cwd).
- No tests, linter, or typecheck script exist yet. Type generation runs via
  `nuxt prepare` in `postinstall`.
- Verification (no test suite): `npm run build`, then run the built server from the
  repo root with `NUXT_SQLITE_PATH` pointing at a copy of the DB, curl
  `http://localhost:3000/api/db/status`, exercise `/api/recursos/*`, and grep the SSR
  HTML for `rel="manifest"`.
- `npm run db:init` on a fresh path (e.g. `SQLITE_PATH=/tmp/novo.db`) is a quick way to
  check `db/schema.sql` still boots a working database.

## Database

- `better-sqlite3` v13 (native; ships `prebuilds/`, so it works despite npm 12
  blocking install scripts). Opened once via `useDatabase()`, cached on
  `globalThis` so dev HMR does not leak handles. `journal_mode=WAL`, `foreign_keys=ON`.
- Path from runtimeConfig env `SQLITE_PATH` (default `data/app.db`), resolved from
  process cwd. Nuxt resolves `process.env.SQLITE_PATH` at **build/dev** time, so a
  prebuilt `.output/server` ignores a later `SQLITE_PATH`: override it in runtime with
  `NUXT_SQLITE_PATH` (Nuxt's `NUXT_*` convention). **In production point it at an
  absolute path** - the server runs from `.output/server` with a different cwd.
- Nuxt/Nitro bundles `better-sqlite3` into `.output/server/node_modules` automatically;
  do not add it to Nitro externals/inline config.
- Schema defined (9 tabelas + 19 triggers + 10 indices): `Plano`, `Percentagem_Plano`,
  `Conta`, `Gasto`, `Rendimento`, `Desafio`, `Posicao_Investimento`, `Movimento`,
  `Seguranca`.
  Baseline reproduzivel em `db/schema.sql` (aplicado por `npm run db:init` numa BD vazia).
- There is no migration tooling: change the schema via the MCP `sqlite` server
  (`create_table`/`execute_sql`) or with SQL in `server/` code, and keep `db/schema.sql`
  in sync when the change must survive a fresh setup. `data/` is gitignored - back up
  `data/app.db` before destructive DDL.
- Regras de negocio implementadas por triggers (nao no codigo): conversao de
  percentagens, debito/credito e reversao de saldos, recusa de saldo insuficiente.

## MCP server (`sqlite`)

- `mcp/sqlite-server.mjs` exposes: `list_tables`, `describe_table`,
  `read_query` (SELECT/WITH/PRAGMA/EXPLAIN only), `write_query`
  (INSERT/UPDATE/DELETE/REPLACE), `create_table`, `execute_sql` (arbitrary DDL such as
  ALTER/DROP/migrations). Read/write/create are guarded by a first-keyword check.
- Registered in `opencode.json` (`mcp.servers.sqlite`, `type: local`,
  `command: ["node","mcp/sqlite-server.mjs"]`, `cwd: "."`,
  `SQLITE_PATH=data/app.db`). In OpenCode these appear as `tools.sqlite.*` (Code Mode).
- If OpenCode reports the server `failed` (e.g. cannot find the SDK) or holds a stale
  state, restart the shared service: `opencode service restart`, then `opencode mcp list`
  (expect `✓ sqlite connected`). The server must be run from the repo root so its
  dependency `@modelcontextprotocol/sdk` resolves from `node_modules/`.

## PWA gotcha

- The `<link rel="manifest">` is injected **only** by the `<VitePwaManifest />`
  component (rendered in `app/app.vue`). The module does not add it automatically -
  removing that component silently drops the manifest link (verify by grepping the
  SSR HTML for `rel="manifest"`).
- Service worker registration is automatic via the module's client plugin
  (`registerType: 'autoUpdate'`); `sw.js` + `manifest.webmanifest` are emitted on build.

## npm 12 install scripts

npm 12 blocks dependency install scripts not in `allowScripts`. This is expected and
non-blocking here: `better-sqlite3` uses bundled `prebuilds/`, and `esbuild`'s binary
comes from its optional platform package. If a new dependency truly needs a build
script, run `npm install-scripts approve <pkg>`.
