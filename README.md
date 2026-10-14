# personal_management

PWA de gestão pessoal. **Nuxt 4** (Vue 3 + TypeScript) com **SQLite** no servidor e um
**servidor MCP** próprio para criar/alterar o schema e os dados a partir do OpenCode.

## Requisitos

- Node.js 22+ (desenvolvido com 22.23)
- npm (usa `package-lock.json`)

## Começar

```bash
npm install     # instala deps e corre `nuxt prepare`
npm run db:init # cria data/app.db (SQLite, modo WAL)
npm run dev     # http://localhost:3000
```

Verificação rápida: `GET /api/db/status` devolve `{ ok, file, tables }`.

## Scripts

| Script | Descrição |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | build de produção (`.output/`) |
| `npm run preview` | pré-visualiza o build |
| `npm run db:init` | cria o ficheiro SQLite se não existir |
| `npm run mcp:sqlite` | corre o servidor MCP SQLite sobre stdio |
| `npm run icons` | regenera os ícones PWA em `public/` |

Produção: `node .output/server/index.mjs` a partir da raiz do repo.

## Base de dados

Ficheiro local em `data/app.db` (ignorado pelo git; WAL + `foreign_keys` ligadas).
O caminho vem da env `SQLITE_PATH` (por omissão `data/app.db`, relativo à cwd).
Em produção define um caminho absoluto. O acesso é feito por `better-sqlite3` através
do `useDatabase()` em `server/utils/db.ts` (auto-importado nas rotas do Nitro).

As tabelas ainda **não estão definidas** — serão criadas depois, via MCP (ver abaixo)
ou em `server/`.

## MCP (OpenCode)

`opencode.json` regista um servidor MCP local `sqlite` que corre `mcp/sqlite-server.mjs`.
No OpenCode as ferramentas aparecem como `tools.sqlite.*`:

- `list_tables`, `describe_table`
- `read_query` (só SELECT/WITH/PRAGMA/EXPLAIN)
- `write_query` (INSERT/UPDATE/DELETE/REPLACE)
- `create_table` (CREATE ...)
- `execute_sql` (DDL/scripts arbitrários: ALTER, DROP, migrações)

Aponta para o mesmo `data/app.db` que a app (o modo WAL permite escrita concorrente).

## Estrutura

```
app/            app Nuxt 4 (app.vue monta <VitePwaManifest />)
server/         Nitro: server/utils/db.ts, server/api/db/status.get.ts
mcp/            servidor MCP SQLite (stdio)
scripts/        db-init.mjs, generate-icons.mjs
public/         ícones PWA, favicon, robots
data/           base de dados SQLite local (gitignored)
opencode.json   config do MCP para o OpenCode
```

## Nota sobre o npm 12

O npm 12 bloqueia install-scripts de dependências que não estejam em `allowScripts`.
Neste projeto funciona à mesma: o `better-sqlite3` v13 usa binários pré-compilados
(`prebuilds/`) e o `esbuild` obtém o binário via dependência opcional. Se uma nova
dependência precisar mesmo de compilar, corre `npm install-scripts approve <pkg>`.
