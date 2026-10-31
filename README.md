# personal_management

App de gestão de finanças pessoais, **offline-first**. Nuxt 4 (Vue 3 + TypeScript)
em **SPA puro** (`ssr: false`), com a base de dados **SQLite WASM** (sql.js) no
dispositivo, **encriptada** (AES-GCM + PBKDF2). Corre como **PWA** (dados no OPFS).

Não há servidor de dados por omissão: sem emparelhamento, os dados ficam só no
dispositivo. Ao partilhar, o Nitro guarda uma **base central** (SQLite) por
código de partilha e os dispositivos têm uma réplica (ver «Sincronização entre
dispositivos»).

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

## Base de dados

A base de dados vive no **dispositivo** do utilizador — no OPFS do browser — nunca
no servidor. O esquema está em
`db/schema.sql` (tabelas + triggers), aplicado pelo Web Worker via sql.js. As regras
de negócio (saldos, percentagens, investimentos, transferências) são implementadas
por triggers SQL, não em código.

## Segurança

O PIN (numérico, 6 algarismos) protege a base de dados com encriptação whole-file
AES-GCM 256; a chave é derivada via PBKDF2-SHA256 e fica **só em memória** (no
worker). O PIN nunca é guardado — desbloquear deriva a chave e tenta desencriptar.
Sem PIN, a BD fica guardada crua no OPFS.

No **servidor**, as bases centrais (`bd-*.sqlite`) são guardadas **cifradas em
repouso** (AES-256-GCM) com uma chave do servidor (`DATA_KEY` ou gerada em
`.data/key`), para quem ler o ficheiro do disco sem a chave não conseguir ler os
dados. O servidor continua a ler os dados **em memória** para executar o CRUD
(fonte de verdade); a encriptação ponta-a-ponta (o servidor não lê nada) fica
como evolução futura.

## Sincronização entre dispositivos

Dois (ou mais) dispositivos podem partilhar a mesma base de dados. A sincronização
usa uma **base central no servidor** (SQLite, um ficheiro por código de partilha
em `.data/`). O servidor é a **fonte de verdade**; cada dispositivo emparelhado
tem uma **réplica** no browser para consulta offline.

O **código de partilha** é o do **grupo**: todos os dispositivos ligados entre si
(emparelhados em cadeia ou em estrela) partilham a mesma base central, identificada
pelo dispositivo **mais antigo** do grupo. Assim, três ou mais dispositivos
sincronizam todos juntos (não apenas aos pares).

### Como funciona

1. **Emparelhar** (página **Conexão**): cada dispositivo tem um código único (6
   caracteres); partilhas o teu código com a outra pessoa, que o regista. A
   identidade, os emparelhamentos e a presença (online/offline, browser, IP e
   país) vivem numa **base Postgres** quando `DATABASE_URL` está definida (ex.:
   Neon); sem ela, caem num ficheiro JSON local (`.data/conexoes.json`).
2. **Sincronizar**: premes «Sincronizar». O dispositivo descarrega a BD central
   e carrega-a na réplica local (consulta offline).
3. **Ler e escrever** (emparelhado + online): a leitura (`listar`/`obter`) e a
   escrita vão diretamente para a base central (a fonte de verdade), que executa
   o CRUD com o mesmo `schema.sql` + triggers; a réplica local é refrescada para
   a consulta offline.

### Fusão (merge) de dados criados antes de emparelhar

Cada escrita local é registada como **evento** (com um `id_evento` globalmente
único, baseado no offset do dispositivo). Ao sincronizar, o dispositivo envia os
seus eventos para a base central, que os aplica de forma **idempotente** (dedup
por `id_evento`). Assim, se dois dispositivos criarem dados **antes** de se
emparelharem, ao emparelhar os dados **fundem-se** (ambos os conjuntos
coexistem), em vez de um substituir o outro.

### Persistência do código e emparelhamentos (sobreviver a deploys)

O código único do dispositivo e a lista de pares ficam guardados **no browser**
(`localStorage`, chaves `pm.dispositivo`, `pm.dispositivo.nome` e
`pm.dispositivo.pares`) e **no servidor** (Postgres quando `DATABASE_URL` está
definida, senão `.data/conexoes.json`). Assim, um deploy que limpe o estado do
servidor não perde o código nem o emparelhamento:

- o dispositivo **re-regista-se com o mesmo código** (idempotente — o ID guardado
  no `localStorage` é reenviado no `/api/conexao/registar`);
- a app **re-emparelha automaticamente** os pares guardados no browser assim que
  o outro dispositivo volta a registar-se, sem intervenção manual.

Isto corre no arranque (`app/plugins/conexao.client.ts`) e a cada 5s em segundo
plano (heartbeat), independentemente de abrires a página **Conexão**.

### Modo offline / restrições

- **Sem par emparelhado**: tudo funciona no browser (consulta/inserção/delete sem
  restrições), offline-first.
- **Emparelhado + online**: lê e escreve na base central (mantém a réplica).
- **Emparelhado + offline**: só consulta (a réplica local), a escrita fica
  desativada.

### Notas

- O servidor lê os dados **em memória** para executar o CRUD (fonte de verdade),
  mas guarda as bases centrais **cifradas em repouso** no disco. A encriptação
  ponta-a-ponta (o servidor não lê nada) pode ser re-adicionada no futuro.
- A app deixa de ser 100% estática: o Nitro corre como **servidor** (SQLite + JSON).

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
  app/db/       camada de dados local (worker, cliente, cifra, repositório, operações, sincronização)
  app/pages/    rotas (painel, contas, planos, gastos, rendimentos, desafios, conexão, …)
  app/composables/  useRecursos, useDados, useMoedas, useValorBase, useSync
  app/utils/    formato, dominio, valor-base, moedas, relatorio, download, desbloqueio
db/             db/schema.sql (tabelas + triggers)
server/         Nitro: API de emparelhamento (JSON) + sincronização central (BD cifrada em repouso)
scripts/        generate-icons.mjs, offline-smoke.mjs
public/         ícones PWA, favicon, robots
```

## Nota sobre o npm 12

O npm 12 bloqueia install-scripts de dependências que não estejam em `allowScripts`.
É esperado e não bloqueia: o `sql.js` não precisa de build e o `esbuild` obtém o
binário via dependência opcional. Se uma dependência precisar mesmo de compilar,
corre `npm install-scripts approve <pkg>`.
