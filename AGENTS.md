# AGENTS.md

## Project

Nuxt 4 PWA (Vue 3 + TypeScript) with a **server-side SQLite** database and an in-repo
**MCP server** for schema/data changes. Package manager: **npm** (use it, not pnpm/yarn).
Conventions: Conventional Commits; feature branches -> PR into `main`.

## Layout (Nuxt 4 `app/` structure)

- `app/` - Nuxt 4 client dir. Routing lives in `app/pages/` (none yet).
- `server/` - Nitro. `server/utils/db.ts` is auto-imported as `useDatabase()`.
  API routes go in `server/api/` (currently `db/status.get.ts`).
- `mcp/sqlite-server.mjs` - MCP over stdio (see below).
- `scripts/db-init.mjs`, `scripts/generate-icons.mjs` - utilities.
- `data/app.db` - local SQLite (gitignored). `opencode.json` - OpenCode MCP config.

## Commands

First run: `npm install` -> `npm run db:init` -> `npm run dev`. Copy `.env.example`
to `.env` to override `SQLITE_PATH`.

- `npm run dev` / `npm run build` / `npm run preview`
- `npm run db:init` - create `data/app.db` if missing
- `npm run icons` - regenerate PWA icons (pure Node, no image deps)
- `npm run mcp:sqlite` - run the MCP server manually (for debugging)
- Run a built server with `node .output/server/index.mjs` **from the repo root**
  (relative `SQLITE_PATH` resolves against process cwd).
- No tests, linter, or typecheck script exist yet. Type generation runs via
  `nuxt prepare` in `postinstall`.
- Verification (no test suite): `npm run build`, then curl
  `http://localhost:3000/api/db/status`, and grep the SSR HTML for `rel="manifest"`.

## Database

- `better-sqlite3` v13 (native; ships `prebuilds/`, so it works despite npm 12
  blocking install scripts). Opened once via `useDatabase()`, cached on
  `globalThis` so dev HMR does not leak handles. `journal_mode=WAL`, `foreign_keys=ON`.
- Path from runtimeConfig env `SQLITE_PATH` (default `data/app.db`), resolved from
  process cwd. **In production set an absolute `SQLITE_PATH`** - the server runs from
  `.output/server` with a different cwd.
- Nuxt/Nitro bundles `better-sqlite3` into `.output/server/node_modules` automatically;
  do not add it to Nitro externals/inline config.
- Tables are not defined yet. There is no migration tooling: change the schema via the
  MCP `sqlite` server (`create_table`/`execute_sql`) or with SQL in `server/` code.
  `data/` is gitignored - back up `data/app.db` before destructive DDL.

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
