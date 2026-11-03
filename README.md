# personal_management

App de gestão de finanças pessoais. Nuxt 4 (Vue 3 + TypeScript) em **SPA puro**
(`ssr: false`), a correr como **PWA**.

Os dados vivem no **servidor**, na conta de cada utilizador (email + password), e
podem ser **partilhados** com outras pessoas (espaços partilhados). Cada espaço é
uma base **SQLite** (o mesmo esquema e as mesmas regras de sempre) guardada no
Postgres. O browser guarda uma **fotografia** da base para abrir a app e consultar
os dados também **sem internet** (só leitura).

## Requisitos

- Node.js 22+ (desenvolvido com 22.23)
- npm (usa `package-lock.json`)

## Começar

```bash
npm install   # instala deps e corre `nuxt prepare`
npm run dev   # http://localhost:3000
```

## Scripts

| Script | Descrição |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | build de produção (`.output/`) |
| `npm run preview` | pré-visualiza o build |
| `npm test` | testes unitários (vitest) |
| `npm run test:e2e` | testes end-to-end (playwright) |
| `npm run offline:smoke` | smoke test de offline (serve a build e verifica o service worker) |
| `npm run icons` | regenera os ícones PWA |
| `npm run release` | publica uma release via `semantic-release` (CI) |

Produção (PWA): `node .output/server/index.mjs` a partir da raiz do repo.

## Versionamento

O versionamento é **automático** com
[`semantic-release`](https://semantic-release.gitbook.io/) — sem versões escritas à
mão. A versão é lida do campo `version` do `package.json` (gerido pelo
semantic-release) e injetada no build (`runtimeConfig.public.appVersion`), que a
mostra no rodapé de **/informacao**.

- A config está em `.releaserc.json` (analisa commits *Conventional Commits*,
  gera `CHANGELOG.md`, atualiza `package.json`/`package-lock.json` e cria a tag +
  GitHub Release).
- O fluxo corre em **GitHub Actions** (`.github/workflows/release.yml`) a cada
  push para `main`: `feat:` → *minor*, `fix:` → *patch*, `BREAKING CHANGE:` →
  *major*.
- A app está em `0.x`; o primeiro release parte do tag `v0.1.0` (o tag tem de
  existir para o semantic-release não saltar direto para `1.0.0`).

## Base de dados e servidor

- **Produção**: defina `DATABASE_URL` (Postgres, ex.: Neon). Sem ela, o servidor usa
  o PGlite (Postgres em WASM) em `.data/pglite` — bom para desenvolvimento, mas num
  disco efémero (ex.: Render free) **perde os dados a cada deploy**.
- Cada espaço é um ficheiro SQLite com o esquema de `db/schema.sql` (tabelas +
  triggers), manipulado no servidor com o sql.js e o código de `app/db/`
  (`repositorio.ts`, `operacoes.ts`). As regras de negócio estão nos triggers.
- O browser descarrega a fotografia do espaço (`/api/espacos/:id/snapshot`), guarda-a
  no OPFS e lê tudo daí. As escritas vão a `/api/espacos/:id/operacao`.
- Contas, sessões (cookie httpOnly), membros, convites e backups automáticos ficam
  em tabelas Postgres (`server/lib/bd.ts`).

Mais detalhes em [`AGENTS.md`](./AGENTS.md).

## Estrutura

```
app/            app Nuxt 4 (app.vue monta <VitePwaManifest />)
  app/db/       dados: worker de leitura (fotografia no OPFS), cliente da API, repositório, operações
  app/pages/    rotas (painel, contas, planos, gastos, rendimentos, desafios, partilha, conta, backup, …)
  app/composables/  useConta, useDados, useRecursos, useMoedas, useValorBase
  app/utils/    formato, dominio, valor-base, moedas, relatorio, download
db/             db/schema.sql (tabelas + triggers de cada espaço)
server/         Nitro: contas, sessões, espaços, partilha e motor do espaço (server/lib)
scripts/        generate-icons.mjs, offline-smoke.mjs
public/         ícones PWA, favicon, robots
```

## Nota sobre o npm 12

O npm 12 bloqueia install-scripts de dependências que não estejam em `allowScripts`.
É esperado e não bloqueia: o `sql.js` não precisa de build e o `esbuild` obtém o
binário via dependência opcional. Se uma dependência precisar mesmo de compilar,
corre `npm install-scripts approve <pkg>`.
