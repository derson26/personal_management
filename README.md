# personal_management

App de gestão de finanças pessoais, **offline-first**. Nuxt 4 (Vue 3 + TypeScript)
em **SPA puro** (`ssr: false`), com a base de dados **SQLite WASM** (sql.js) no
dispositivo, **encriptada** (AES-GCM + PBKDF2). Corre como **PWA** (dados no OPFS).

Não há servidor de dados: os dados financeiros ficam só no dispositivo. O Nitro
serve os assets e, para a sincronização, guarda os eventos **cifrados
ponta-a-ponta** (ver «Sincronização entre dispositivos»).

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

Produção (PWA): `node .output/server/index.mjs` a partir da raiz do repo.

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

## Sincronização entre dispositivos

Dois dispositivos podem partilhar a mesma base de dados. A sincronização usa uma
**base central no servidor** (ficheiro JSON) com os eventos **encriptados
ponta-a-ponta** (ECDH P-256 + AES-GCM). O servidor guarda apenas o `id_evento` e
o `payload` cifrado — não lê o conteúdo dos eventos financeiros.

### Como funciona

1. **Emparelhar** (página **Conexão**): cada dispositivo tem um código único (6
   caracteres); partilhas o teu código com a outra pessoa, que o regista. O
   emparelhamento é guardado num ficheiro JSON no servidor (`.data/conexoes.json`),
   juntamente com a chave pública ECDH de cada dispositivo.
2. **Sincronizar**: premes «Sincronizar» na página Conexão. O dispositivo deriva a
   chave AES-GCM partilhada (ECDH), envia os seus eventos **cifrados** para o
   servidor e lê de volta todos os eventos da sala.
3. **Fusão**: cada dispositivo aplica os eventos do outro (com deduplicação por
   `id_evento`) — ambos ficam iguais. A sincronização é **assíncrona**: não é
   preciso os dois dispositivos estarem online ao mesmo tempo.

### Modo offline (só-leitura)

- **Sem par emparelhado**: tudo funciona offline, sem restrições.
- **Emparelhado + sem internet**: a escrita fica **desativada** (só consulta) e
  aparece um aviso. As mudanças do outro dispositivo ficam no log e sincronizam
  quando voltares a ter internet.
- **Sincronização automática**: a primeira ligação é manual (página Conexão);
  depois, ao abrir a app ou ao reconectar, a sincronização acontece sozinha.

### Notas

- Requer **dois dispositivos/browsers** para testar.
- **Conflitos**: por agora o último evento ganha (sem resolução manual).
- A app deixa de ser 100% estática: o Nitro corre como **servidor** (JSON). Os
  dados financeiros ficam **só nos dispositivos**; no servidor ficam apenas os
  eventos **cifrados** (o servidor não os consegue ler).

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
server/         Nitro: API de emparelhamento (JSON) + sincronização central (eventos cifrados)
scripts/        generate-icons.mjs, offline-smoke.mjs
public/         ícones PWA, favicon, robots
```

## Nota sobre o npm 12

O npm 12 bloqueia install-scripts de dependências que não estejam em `allowScripts`.
É esperado e não bloqueia: o `sql.js` não precisa de build e o `esbuild` obtém o
binário via dependência opcional. Se uma dependência precisar mesmo de compilar,
corre `npm install-scripts approve <pkg>`.
