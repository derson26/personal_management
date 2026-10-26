# personal_management

App de gestão de finanças pessoais, **offline-first**. Nuxt 4 (Vue 3 + TypeScript)
em **SPA puro** (`ssr: false`), com a base de dados **SQLite WASM** (sql.js) no
dispositivo, **encriptada** (AES-GCM + PBKDF2). Corre como **PWA** (dados no OPFS)
ou como **app nativa** (Tauri 2.x, dados no sistema de ficheiros).

Não há servidor de dados: o Nitro serve apenas os assets.

## Requisitos

- Node.js 22+ (desenvolvido com 22.23)
- npm (usa `package-lock.json`)
- Rust (para a app nativa Tauri; instala com `curl https://sh.rustup.rs -sSf | sh`)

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
| `npm run icons` | regenera os ícones PWA + o `app-icon.png` (fonte dos ícones nativos) |
| `npm run tauri dev` | corre a app nativa (Tauri) em modo de desenvolvimento |
| `npm run tauri build` | compila a app nativa (`.app` em `src-tauri/target/release/bundle/`) |

Produção (PWA): `node .output/server/index.mjs` a partir da raiz do repo.

## App nativa (Tauri)

A mesma app corre como aplicação de desktop nativa (macOS, Windows, Linux) via
Tauri 2.x. A base de dados passa a ser guardada no **sistema de ficheiros**
(diretório de dados da app) em vez do OPFS — a seleção é automática
(`criarStorage()` em `app/db/storage.ts`).

```bash
npm run tauri dev    # desenvolvimento (janela nativa + dev server do Nuxt)
npm run tauri build  # build de produção (Personal Management.app)
```

Para distribuir fora do teu Mac, é preciso **assinar e notarizar** o `.app`
(Apple Developer ID + `notarytool`); sem isso, o macOS bloqueia a app noutros
computadores.

### Mobile (Android / iOS)

A mesma app corre também como app móvel. Requisitos:

- **Android**: JDK 17, Android SDK + NDK (em `~/Library/Android/sdk`) e
  `ANDROID_HOME`/`JAVA_HOME` definidos.
- **iOS**: Xcode completo (não só as Command Line Tools).

```bash
npx tauri android init   # gera src-tauri/gen/android/ (uma vez)
npx tauri android build  # compila o APK

npx tauri ios init       # gera src-tauri/gen/ios/ (uma vez)
npx tauri ios build      # compila o .ipa (requer Xcode)
```

O diretório `src-tauri/gen/` é gerado e está no `.gitignore`.

## Base de dados

A base de dados vive no **dispositivo** do utilizador — no OPFS do browser (PWA) ou
no sistema de ficheiros (app nativa Tauri) — nunca no servidor. O esquema está em
`db/schema.sql` (tabelas + triggers), aplicado pelo Web Worker via sql.js. As regras
de negócio (saldos, percentagens, investimentos, transferências) são implementadas
por triggers SQL, não em código.

## Segurança

O PIN (numérico, 6 algarismos) protege a base de dados com encriptação whole-file
AES-GCM 256; a chave é derivada via PBKDF2-SHA256 e fica **só em memória** (no
worker). O PIN nunca é guardado — desbloquear deriva a chave e tenta desencriptar.
Sem PIN, a BD fica guardada crua no OPFS.

## Migração de dados (de versões antigas)

As versões anteriores guardavam os dados no servidor, em `data/app.db` (SQLite). A
app nova guarda tudo no browser (OPFS). Para migrar os dados antigos:

1. Localiza o ficheiro `data/app.db` antigo.
2. Abre a app e vai a **/backup**.
3. Em "Restaurar backup", seleciona o ficheiro `data/app.db`.

O esquema não mudou, por isso o ficheiro é importado diretamente. A password antiga
não é transportada: se a app antiga tinha password, a app nova abre sem password
(podes definir uma nova em **/seguranca**). O hash antigo na tabela `Seguranca` é
ignorado (dado morto, inofensivo).

## Estrutura

```
app/            app Nuxt 4 (app.vue monta <VitePwaManifest />)
  app/db/       camada de dados local (worker, cliente, cifra, repositório, operações)
  app/pages/    rotas (painel, contas, planos, gastos, rendimentos, desafios, …)
  app/composables/  useRecursos, useDados, useMoedas, useValorBase
  app/utils/    formato, dominio, valor-base, moedas, relatorio, download, desbloqueio
db/             db/schema.sql (tabelas + triggers)
scripts/        generate-icons.mjs, offline-smoke.mjs
public/         ícones PWA, favicon, robots
src-tauri/      shell nativo Tauri 2.x (Rust)
```

## Nota sobre o npm 12

O npm 12 bloqueia install-scripts de dependências que não estejam em `allowScripts`.
É esperado e não bloqueia: o `sql.js` não precisa de build e o `esbuild` obtém o
binário via dependência opcional. Se uma dependência precisar mesmo de compilar,
corre `npm install-scripts approve <pkg>`.
