# AGENTS.md

## Project

Nuxt 4 PWA (Vue 3 + TypeScript), **SPA puro** (`ssr: false`), **online com
leitura offline**. Os dados vivem no **servidor**: cada **espaço** é uma base
**SQLite** (o mesmo `db/schema.sql`, com os mesmos triggers e regras) guardada
no Postgres e manipulada no servidor com o sql.js. O browser recebe uma
**fotografia** (snapshot) completa da base do espaço, guarda-a no **OPFS** e lê
tudo daí — também sem internet (só leitura). As escritas vão sempre ao servidor.

Contas com **email + password**; cada conta tem o seu espaço e pode ser
convidada para espaços de outras pessoas (partilha: todos os membros leem e
editam o espaço inteiro).

Package manager: **npm**. Convenções: Conventional Commits; feature branches -> PR
into `main`.

## Layout (Nuxt 4 `app/` structure)

- `app/` - cliente.
  - `app/pages/` - rotas: `index` (painel), `entrar` (entrar/criar conta e importar
    dados antigos), `conta` (password, dispositivos, terminar sessão), `partilha`
    (pessoas com acesso e convites), `backup` e, para
    as secções com abas Ver/Inserir, um pai (`planos.vue`, `contas.vue`, `gastos.vue`,
    `rendimentos.vue`, `desafios.vue`) com `<NuxtPage />` + filhos `index.vue` (Ver) e
    `inserir.vue` (Inserir/Editar, aceita `?id=`).
  - `app/layouts/default.vue` + `app/components/NavApp.vue` - casca e menu. Sem
    sessão, o menu mostra só o idioma e a Informação (que tem um botão **Login** no
    topo, para `/entrar`).
  - `app/components/SubNav.vue` - abas Ver/Inserir de cada secção.
  - **Ícones** (`app/components/Icone.vue`, `<Icone nome="…" />`): ícones de linha em
    SVG (traço `currentColor`, tamanho 1em, `aria-hidden`) no menu, nos botões ✕
    (fechar), «⋯» (`maisOpcoes`), no resultado das operações, nos lembretes, no guia
    e no aviso dos câmbios. **Não usar emojis** na interface (variam de sistema para
    sistema); para um ícone novo, acrescentar o caminho em `ICONES`. As bandeiras do
    menu Idioma continuam emojis.
  - **Menu «Finanças»** (antes «Ver / Inserir»; `NavApp.vue`, chave `nav.financas`,
    ícone «pasta», `data-testid="menu-ver-inserir"`): um só submenu com as secções (Plano, Contas, Rendimentos, Gastos, Poupança, Câmbios, Desafios;
    `.menu__seccao`). O nome abre o Ver da secção e, ao lado, os botões **Ver** (ícone olho)
    (`.menu__ver`, `data-testid="menu-ver"`, também abre o Ver — só para ser mais
    evidente) e **+ Inserir** (`.menu__inserir`) abre o Inserir; a Poupança (só leitura) e
    os Desafios (Ver e Inserir na mesma página) só têm o Ver (um `.menu__inserir--vazio` invisível mantém os
    botões alinhados). **Alinhamento**: o submenu é uma grelha de 3 colunas
    (`.menu__submenu--seccoes`: nome | Ver | Inserir; cada `.menu__seccao` é uma linha
    com `display: contents`), por isso todos os Ver e todos os Inserir ficam na mesma
    coluna e com a mesma largura (a do maior, em qualquer língua); o Lembrete (ícone sino) dos
    Rendimentos e dos Gastos ocupa as colunas Ver + Inserir na linha de baixo. O nome de cada secção
    nunca passa por baixo dos botões (menu de 26rem a partir de 768 px; «…» se ainda
    assim não couber; testes em `menus.spec.ts` a 320/375/768/1280 px, incluindo o
    alinhamento). **Riscos**: uma linha fina separa cada entrada do menu principal e
    dos submenus Idioma/Conta (`::before` em `.menu > * + .menu__link`) e cada secção
    do Finanças (`.menu__risco`, a toda a largura da grelha; o Lembrete fica com a
    sua secção, antes do risco). Substitui os antigos submenus «Ver» e «Inserir».
    **Fundo escuro**: com o menu aberto, a página por trás fica quase preta
    (`.menu-escuro`, `data-testid="menu-fundo-escuro"`, fixo, z-index 29 — abaixo
    da barra superior; é irmão do `<header>` em `NavApp.vue`, não um Teleport, para
    ficar no mesmo contexto de empilhamento). Clicar nele (fora do cabeçalho) ou
    Escape fecha o menu. Sem `useBloquearScroll`: o `overflow: hidden` no body
    cortava o menu (absoluto) à altura do conteúdo; o `.menu` tem
    `overscroll-behavior: contain`.
  - **Conta e Terminar sessão no menu** (`NavApp.vue`): o submenu Conta mostra «Conta» e
    o nome de quem tem a sessão (`menu-conta-nome`; o email, nas contas sem nome), não o
    do espaço. **Terminar sessão** (`menu-sair`) é a última entrada do menu principal, a
    seguir à Informação, só com sessão.
  - **Submenus em ecrã próprio** (`NavApp.vue`, estado único `submenu`): tocar em Idioma,
    Finanças ou Conta troca o menu principal por esse submenu, no mesmo painel (nunca
    mais baixo do que o principal), com o título (`menu-submenu-titulo`, fixo ao deslizar) e,
    à direita, **Voltar** (`menu-voltar`), que repõe o menu principal. O menu abre
    sempre no principal; escolher a língua também volta a ele. O clique fora usa
    `composedPath()` (o botão clicado já saiu do DOM quando o clique chega ao documento).
  - **Um menu aberto de cada vez**: os submenus do menu principal e os menus «Ações» de
    `/contas` registam-se em `useMenuAberto(grupo, fechar)`
    (`app/composables/useMenuAberto.ts`): abrir um fecha o que estava aberto, mesmo
    noutro componente.
  - **Menus «Ações» de `/contas`** (das contas e dos movimentos do extrato): em
    todos os dispositivos abrem como um **cartão ao centro do ecrã**
    (`<Teleport to="body">`, `.menu-fundo` fixo com z-index 25 — por cima da página,
    abaixo da barra superior — e `.menu__lista` ao centro), com um cabeçalho
    (`.menu__cabecalho`) que diz a que conta (ou movimento) pertence e um ✕. Clicar
    fora do cartão, no ✕ ou Escape fecha-o; enquanto está aberto a página não
    desliza (`useBloquearScroll`). O cartão das contas tem
    `data-testid="menu-acoes-conta"`.
  - `app/components/RendimentosLista.vue` / `GastosLista.vue` - listas de
    `/rendimentos` e `/gastos`, também usadas no painel; `BotoesPdf.vue` - PDF.
  - `app/pages/contas/index.vue` - página das contas; as partes grandes são
    componentes: `ContaMenuAcoes` (menu «Ações» de cada conta), `ContaExtrato`
    (extrato com filtros, paginação e o menu de cada movimento; o menu aberto é
    controlado pela página, um de cada vez), `ModalValorAtual`/`ModalInvestir`/
    `ModalResgatar` (emitem `guardado` com a mensagem), `PopupAcoes` (lista,
    pesquisa e PDF das ações; página e pesquisa em `useState` `pm.contas.*`) e
    `DetalheAcao`. Os textos das ações (moeda, preços convertidos, câmbio,
    variação, ganho/perda) vêm de `useTextoAcoes(siglaDaConta)` e o PDF das ações
    de `gerarPdfAcoes` (`app/utils/pdf-acoes.ts`).
  - `app/pages/contas/movimentar.vue` - depósito, transferência entre contas e levantamento.
  - `app/pages/cambios/` - câmbios do utilizador (Ver/Inserir).
  - `app/utils/` - `formato.ts` (dinheiro/%/mês), `dominio.ts` (listas permitidas +
    `ehContaInvestimento`), `valor-base.ts`, `moedas.ts`, `relatorio.ts` (PDF),
    `download.ts`, `desbloqueio.ts` (estado de sessão).
  - `app/composables/` - `useRecursos.ts` (CRUD genérico), `useDados.ts` (leitura
    reativa), `useMoedas.ts`, `useValorBase.ts`.
  - `app/types/dominio.ts` - tipos das linhas da BD.
  - `app/i18n/` - traduções: um ficheiro por língua (`pt.ts` é a fonte de
    verdade das chaves; `en.ts`, `fr.ts`, `de.ts`), `erros.ts` (mensagens de erro
    PT -> chave) e `index.ts` (línguas + `mensagens`).
    **Plurais**: «singular | plural» na mensagem (ex.: `'{n} gasto | {n} gastos'`);
    `t` escolhe pela `params.n` (ou o 1.º parâmetro numérico) com `Intl.PluralRules`
    (`escolherPlural` em `useI18n.ts`; pt = pt-PT). Nunca «gasto(s)».
    **Tipos de rendimento**: o valor da BD («Salario», sem acento) mostra-se sempre
    com `rotuloTipoRendimento` (`app/utils/dominio.ts`: Salário, Por Categoria,
    Outros Rendimentos, traduzidos).
  - `app/composables/useConta.ts` - conta com sessão, espaços, espaço atual
    (`entrar`, `registar`, `sair`, `mudarEspaco`); `app/plugins/conta.client.ts`
    abre a fotografia guardada, confirma a sessão e verifica a versão a cada 15 s.
  - **Arranque rápido**: o `conta.client.ts` (plugin `async`, atrasa a 1.ª página)
    só espera pela **fotografia local** (`escolherEspaco(..., { esperarRede: false })`).
    `GET /api/conta` corre em paralelo e a versão/fotografia nova é descarregada em
    **segundo plano** (as páginas re-leem com `aoMudarDados`); se a sessão expirou
    (`depoisDaConta`) vai para `/entrar`, com password temporária para `/conta`.
    Sem conta ou sem fotografia guardada espera pela rede, como antes. O worker
    carrega o WASM em paralelo com a leitura do OPFS. `atualizarFotografia` nunca
    troca uma fotografia por outra de versão mais antiga.
  - **Carregamentos com percentagem** (anel que gira com a % ao centro, classes
    `.anel*` em `main.css`, componente `AnelProgresso.vue`):
    - **Arranque**: o splash está no próprio `index.html`
      (`app/spa-loading-template.html`, `spaLoadingTemplate` em `nuxt.config.ts`;
      aparece antes do JavaScript) e o `00.splash.client.ts` liga-o ao progresso
      global (`data-testid="splash"`/`splash-pct`); `app.vue` conclui-o ao montar.
    - **Progresso global** (`app/utils/progresso.ts`: `iniciarProgresso`,
      `faseProgresso(de, ate)` — avança sozinho até ~85% da fase e usa a fração
      real quando a há, ex. bytes da fotografia (`atualizarFotografia(v,
      aoProgresso)`, lida aos bocados pelo `content-length`) —, `concluirProgresso`,
      `comProgresso`). Entrar/criar conta e mudar de espaço mostram-no por cima de
      tudo (`ProgressoGlobal.vue` em `app.vue`, `data-testid="progresso-global"`).
    - **Páginas**: `<Carregando>` (`data-testid="carregando"`) mostra o anel com
      uma % estimada (até 95%; desaparece quando os dados chegam) ou a real
      (prop `progresso`).
  - **Spinner e resultado das operações** (`app/composables/useOperacao.ts` +
    `EstadoOperacao.vue` em `app.vue`): ao registar/editar um **gasto**, um
    **rendimento**, uma **transferência** (também pendente), um **depósito** ou um
    **levantamento** (nestes três a página fica no formulário, só com o popup), `comOperacao(texto, acao, sucesso)` mostra um spinner flutuante
    (`data-testid="operacao-processando"`, bloqueia a página) enquanto o servidor
    processa e, no fim, um popup (`operacao-resultado`, `data-resultado` =
    `sucesso`/`erro`, mensagem em `operacao-mensagem`, botão `operacao-fechar`).
    O de **sucesso** flutua em baixo sem bloquear a página e fecha sozinho em 3 s
    (continua visível depois de navegar para a lista); o de **erro** é modal e fica
    até OK, fundo ou Escape (o erro também fica no formulário). Teste
    `operacao-estado.spec.ts`.
  - `app/db/` - **camada de dados** (partilhada pelo cliente e pelo servidor):
    - `schema.ts` - embute `db/schema.sql` via `?raw` (no servidor, o plugin
      `pm-texto` em `nuxt.config.ts` faz o mesmo).
    - `repositorio.ts` - CRUD genérico (whitelist de recursos/colunas), desacoplado da
      BD via `ContextoBD`. Usado no servidor (escritas) e no worker (leituras).
    - `operacoes.ts` - investir/resgatar/transferência (regras nos triggers).
    - `migracoes.ts` - migrações de schema (`garantirSchemaSync`), aplicadas ao abrir
      cada base no servidor.
    - `backup.ts` - validação de ficheiros SQLite (`validarBackup`, `ehSqlite`).
    - `contexto-sqljs.ts` - adaptador `ContextoBD` -> sql.js; `ids.ts` - offsets de IDs
      (no servidor o offset é 0: AUTOINCREMENT).
    - `db.worker.ts` - Web Worker **só de leitura**: guarda a fotografia de cada espaço
      no OPFS (`pm.espaco.<id>.db`) e responde a `listar/obter/query`. Também lê a base
      antiga do browser (`pm.db`) para a importar.
    - `cliente.ts` - API das páginas: leituras no worker; escritas (`criar`,
      `atualizar`, `remover`, `investir`, ...) via `POST /api/espacos/:id/operacao`,
      seguidas de nova fotografia; sem internet lança o erro de só-leitura.
    - `storage.ts` - `OpfsStorage` (fila + gravação atómica).
    - `cifra.ts` - só para **ler** bases antigas protegidas com PIN (importação).
  - `server/` - API:
    - `server/lib/bd.ts` - Postgres (`DATABASE_URL`) ou PGlite em `.data/pglite`; cria
      as tabelas `utilizadores`, `sessoes`, `espacos`, `membros`, `convites`,
      `espacos_backups`, `mensagens`, `mensagens_audio`,
      `subscricoes_push`, `config_servidor`.
      **Ligações que caem** (o Neon fecha as paradas): o pool tem `pool.on('error')`
      (sem ele o processo caía e o Render respondia 502), `idleTimeoutMillis` curto e
      `keepAlive`; `executorSobrePool` repete uma vez as consultas e as transações que
      falharam por erro de ligação (`ehErroDeLigacao`) antes do COMMIT (depois do
      COMMIT não, pode ter ficado gravada) e destrói a ligação estragada.
    - **Erros inesperados** (`comErroHttp` em `server/utils/sessao.ts`): ficam no
      registo do servidor (`[api] erro inesperado`) e respondem 500 com
      `ERRO_SERVIDOR` («O servidor não conseguiu concluir o pedido…», `erros.servidor`).
      No cliente, `erroDaApi` dá a mesma mensagem a um 5xx sem texto (ex.: 502 do
      alojamento) e `mensagemDeErro` usa `||` (um `statusMessage: ''` não é mensagem);
      «Ocorreu um erro inesperado.» fica só para erros sem nenhum texto. Teste
      `erros-servidor.spec.ts`.
    - `server/lib/contas.ts` - registo, autenticação (scrypt), sessões, espaços.
    - `server/lib/espaco.ts` - motor do espaço: aplica operações (fila por espaço +
      versão otimista), fotografia, importar/restaurar, backups automáticos.
      **Memória** (Render gratuito: 512 MB; a memória do sql.js nunca encolhe): cada
      base que sai da cache é **fechada** (`descartar`, também depois de um erro das
      regras ou da gravação), a cache guarda no máximo `MAX_EM_CACHE` (4) espaços
      (fecha os menos usados que não estão em uso, `emUso`) e fecha os parados há
      10 min (`limparCacheParada`, de minuto a minuto). O backup automático é copiado
      no próprio Postgres (`INSERT … SELECT`), sem reenviar a base. Acima de 350 MB de
      RSS, `vigiarMemoria` escreve `[memoria] …` no registo.
    - `server/lib/partilha.ts` - convites por email e membros.
    - `server/utils/sessao.ts` - cookie de sessão e `exigirSessao`/`exigirEspaco`.
  - `app/middleware/entrar.global.ts` - bloqueio de sessão (verifica se a BD está
    encriptada via o worker).
  - `app/assets/css/main.css` - tema escuro (registado em `nuxt.config.ts` `css`).
    **Escalas**: tamanhos de letra só com `--letra-xs|sm|md|base|lg|xl|2xl` e
    espaçamentos (gap/margin/padding) com `--espaco-1…6` (0,25 a 2 rem), definidos
    em `:root`; não acrescentar tamanhos soltos.
    **Estilos por componente**: as classes usadas por um só componente ficam no
    `<style scoped>` dele (incluindo as regras `@media` dessas classes, para não
    perderem para a especificidade do scoped); o `main.css` fica com o tema, as
    utilidades e as classes partilhadas.
- `db/schema.sql` - tabelas + triggers. Aplicado pelo worker.
- `scripts/generate-icons.mjs` - regenera os ícones PWA (Node puro).
- **Guia «passo a passo» da Informação** (`app/pages/informacao.vue`): cada item de
  «Como utilizar» tem um botão **Ver passo a passo** (`ver-passos-<id>`) que abre o
  modal `GuiaPassos.vue` (`data-testid="guia-passos"`, Teleport, fecha no ✕/Fechar,
  no fundo ou com Escape) com os passos: texto i18n `informacao.guia.<id>.<n>` e a
  captura `public/guia/<id>-<n>.jpg`. Os itens e o número de passos estão em
  `app/utils/guia.ts`. As capturas são **reais** e geradas por
  `npm run guia:imagens` (`playwright.guia.config.ts` + `scripts/guia/capturar.spec.ts`:
  percorre a app como uma conta nova, telemóvel 390 px, JPEG, realça a laranja onde
  tocar). Regenerar depois de mudar esses ecrãs. São `.jpg` de propósito: o
  service worker só precacheia `png`, por isso não pesam na instalação (offline
  as imagens do guia não aparecem).

- **Ficha Técnica** (`/ficha-tecnica`, `app/pages/ficha-tecnica.vue`; botão
  `botao-ficha-tecnica` no topo da Informação): **só para admins** (`ehAdmin` no
  botão, `SO_ADMIN` em `entrar.global.ts`). Um cartão por cenário (`ficha-<id>`:
  interface, PWA, offline, servidor, dados, segurança, …) com a descrição (i18n
  `ficha.<id>.titulo`/`.texto`) e as tecnologias, de `app/utils/ficha-tecnica.ts`; a
  versão principal vem do `package.json`. É conteúdo estático, sem segredos (está no
  JavaScript da app). Atualizar ao trocar ou acrescentar uma tecnologia. Teste
  `ficha-tecnica.spec.ts` (unit e e2e).

## Convenções de dados (frontend <-> BD)

- **Dinheiro**: a BD guarda cêntimos em `INTEGER`; o frontend mostra € e usa
  `paraCentimos()` / `euroDeCentimos()` (`app/utils/formato.ts`).
- **Percentagens**: o frontend envia `%` (ex.: `10`) e a BD converte para `0.10` via
  trigger. Num `PATCH` envia sempre as três (a soma tem de dar 100%).
- **Distribuição pelas percentagens**: o rendimento do plano é repartido por
  Necessidade/Lazer/Poupança com `distribuirPorPercentagens` (`app/utils/plano.ts`,
  método do maior resto), para a soma das três dar sempre o total ao cêntimo. Nunca
  arredondar cada categoria sozinha (`Math.round(p * total)`).
- **Campos decimais** (`CampoNumero.vue`): todos os campos de valores, taxas,
  percentagens e quantidades usam `<CampoNumero v-model>` em vez de
  `<input type="number">`: `type="text"` + `inputmode="decimal"` (teclado numérico),
  aceita **vírgula ou ponto** (o teclado do iPhone em português só tem vírgula),
  lido com `lerNumero` (`app/utils/formato.ts`; também usado por `paraCentimos`).
  O `v-model` recebe o número ou `null` (vazio/inválido); `min`/`max` são validados
  com `setCustomValidity`; mostra com vírgula (ponto em inglês). Os campos inteiros
  (ex.: número de anos) continuam `type="number"`.
- **`mes_ano`**: formato `MM-AAAA`; usar `inputParaMesAno`/`mesAnoParaInput` com
  `<input type="month">`.
- **Um plano por mês e por moeda**: o `Plano` tem a chave (`mes_ano`,
  `sigla_da_moeda`) e a coluna gerada `id_plano` («MM-AAAA|SIGLA»), que é a chave do
  recurso `planos` (`chaveDe` no repositório; URLs `?plano=`). `Percentagem_Plano` tem
  `sigla_da_moeda`; `Gasto`/`Rendimento` pertencem ao plano do seu mês **na moeda da
  conta** (sem FK ao plano; a regra do servidor recusa moeda diferente da conta).
  Cada moeda tem o seu plano **Ativo** (`atualizarEstadosPlano`) e a sobra passa para
  o plano seguinte da mesma moeda (`calcularPlanos` indexa por `id_plano`;
  `chavePlano`, `percentagensPorPlano`). Migração `migrarPlanoMoeda` (reconstrói Plano,
  Percentagem_Plano, Gasto e Rendimento; o schema antigo está em
  `tests/unit/fixtures/schema-v0.23.sql`).
- **Seletor de moeda** (`SeletorMoeda.vue` + `useMoedaAtiva`, memorizado em
  `localStorage` `pm.moeda`): aparece quando há planos/contas em mais de uma moeda; o
  painel, planos, gastos, rendimentos, contas, análises e desafio mostram só os dados
  (e totais) dessa moeda. Nos formulários de gastos/rendimentos o campo do mês mostra
  os planos de **todas** as moedas (valor `id_plano`) e as contas são as da moeda do
  plano escolhido (aviso se não houver contas nessa moeda). No painel, o seletor de
  plano lista os planos de **todas** as moedas (grupo «Planos ativos», um por moeda,
  e depois «Outros planos»); escolher um plano de outra moeda muda a moeda ativa e
  mudar a moeda no seletor passa para o plano ativo dessa moeda. No desafio, a moeda
  escolhida sem poupanças aparece com poupança 0 (nunca com a de outra moeda).
- **Filtro «Ano»** (`SeletorAno.vue`, `app/utils/anos.ts`; vazio = «Todos»; o ano vem do
  `mes_ano` do plano, não da data do registo; do mais recente para o mais antigo): no
  **Painel** (`#p-ano`, antes do Plano: o select do plano só mostra os planos desse ano; se
  o escolhido for de outro ano passa para o Ativo ou, sem ele, o mais recente desse ano na
  mesma moeda, `planoDaMoedaNoAno`), em `/planos` e `/planos/analise` (`#planos-ano`) e
  nas páginas e Análises de **Gastos** e **Rendimentos** (`#analise-ano`, com o plano em
  `FiltroAnoPlano.vue`: opções agrupadas em «Planos ativos» e «Outros planos» e, com o ano
  escolhido, só o nome do mês). Sem plano escolhido, tudo (indicadores, tabelas, lista e
  PDF) segue os planos do ano. O transferido calcula-se sempre com todos os planos (a sobra
  de Dezembro entra em Janeiro) e só depois se filtra. O ano é partilhado pela lista e pela
  análise da mesma secção (`useAnoPlanos(seccao)`, `useState` `pm.<seccao>.ano`). Testes
  `anos.spec.ts` (unit) e `filtro-ano.spec.ts` (e2e).
- **Efeitos nos saldos**: o saldo das contas é mantido apenas pelo `Movimento` (fonte
  única). Gastos/rendimentos criam/sincronizam/apagam o `Movimento` correspondente via
  trigger, e o trigger do `Movimento` debita/credita a conta e recusa
  `Saldo insuficiente`.
- **Recursos**: o `repositorio.ts` define a whitelist (`planos`, `percentagens-plano`,
  `contas`, `gastos`, `rendimentos`, `desafios`, `posicoes-investimento`, `movimentos`,
  `reforcos-plano` (só leitura), `taxas-cambio`);
  para expor novas tabelas basta acrescentar uma entrada em `RECURSOS`.
- **Subtipo de conta**: `Conta` tem `subtipo_de_conta` (NULL exceto para `Poupança`),
  com os valores `Poupança Normal`, `Poupança Investimento` e `Poupança Seguro`.
  Obrigatório para Poupança (imposto por triggers `trg_conta_poupanca_validar_*`).
  A conta à Ordem associada (`id_conta_mae`) tem de ser **da mesma moeda**: o formulário
  só lista contas à Ordem dessa moeda e o servidor recusa outra (`exigirMaeNaMesmaMoeda`
  em `app/db/regras-operacoes.ts`).
- **Conta de investimento**: `tipo Investimento` (corretora) ou `Poupança` do subtipo
  `Poupança Investimento`. Centralizado em `ehContaInvestimento()` (`app/utils/dominio.ts`).
- **Movimentos (extrato)**: o `Movimento` é o livro-razão por conta (`data` em
  `AAAA-MM-DD`, `valor` com sinal e `saldo_apos` calculado por trigger). O extrato de
  `/contas` mostra esses movimentos e marca os automáticos com badge `Gasto`/`Rendimento`.
- **Regras de transferência**: Refeição não transfere; Poupança só para a sua conta à
  Ordem; Ordem para outras Ordem, carteiras físicas, corretoras e Poupanças ligadas
  (`id_conta_mae`); Carteira para contas à Ordem, outras carteiras e corretoras;
  Investimento para qualquer conta (exceto ela própria e Refeição).
- **Transferência entre moedas** (`transferencia` em `app/db/operacoes.ts`, formulário
  em `contas/movimentar.vue`): só de uma conta à **Ordem** para outra conta à **Ordem**
  de moeda diferente; nos outros casos o destino tem de ser da mesma moeda (o
  formulário desativa os outros destinos e o servidor recusa com
  `ERRO_TRANSFERENCIA_MOEDA`). O formulário pede a **taxa de câmbio** («1 EUR = ? STN»,
  campo `cambio`: quanto vale 1 unidade da moeda de origem) e mostra o que sai e o que
  entra. A origem é debitada do valor na sua moeda e o destino creditado de
  `round(valor × cambio)`; a descrição das duas pernas leva «(1 EUR = 24,5 STN)». A taxa
  de transferência é na moeda de origem. Anular desfaz as duas pernas.
- **Rendimento transferido do plano anterior**: calculado (não é uma linha da BD,
  para não creditar contas duas vezes) em `app/utils/plano.ts` (`calcularPlanos`,
  fonte única para o painel, `/planos` e `/rendimentos`). A sobra positiva de
  Necessidade + Lazer de um plano entra no plano seguinte (por ordem de mês) e é
  distribuída pelas percentagens deste. A Poupança não passa (fica guardada). Em
  `/rendimentos` aparece uma só linha por plano que recebeu sobra (> 0), com as
  percentagens desse plano. Os **reforços** de Necessidade/Lazer do plano já **não
  aparecem em `/rendimentos`**: veem-se em `/planos/reforcar` (ver «Reforços do
  plano»). Na análise de rendimentos e no painel de `/rendimentos` cada plano mostra
  os registados, o transferido, o reforço e o total (ver «Painel dos rendimentos»).
- **Gastos e plano** (`app/db/regras-gastos.ts`, aplicado no servidor em cada
  criar/atualizar de `gastos`): o gasto tem de pertencer ao plano **Ativo**, com
  percentagens, e caber no **disponível da sua categoria** (base + transferido +
  reforço − gastos, via `calcularPlanos`). Corre numa transação depois de gravar e
  desfaz a escrita se a categoria ficar negativa (e pior do que estava). O formulário
  (`gastos/inserir.vue`) mostra o disponível. **Reforço adicional** (Necessidade e
  Lazer): se o valor passar o disponível, aparece o campo só de leitura «Reforço
  adicional» (`reforco-adicional`, valor − disponível). Os popups abrem **só ao
  carregar em «Registar gasto»** (nunca enquanto se escreve). Se houver **fundo de
  maneio** para o reforço (como em `/planos/reforcar`: saldo das contas à Ordem e
  carteiras físicas na moeda do plano − reforços que o plano já tem), abre
  `popup-reforco`: **Aceitar e registar** (`reforco-aceitar`) regista logo o gasto —
  vai com `reforcoAdicional` (cêntimos, na operação `criar`/`atualizar`, fora do
  corpo) e o servidor (`comRegrasDeGasto` → `reforcarCategoria` em
  `app/db/regras-plano.ts`) soma a falta, até esse máximo, ao reforço da categoria,
  com histórico e autor, na mesma transação (se faltar mais, recusa e não grava
  nada); **Recusar** (`reforco-recusar`, fundo ou Escape) põe o valor a 0 e o campo
  desaparece; **Editar** (`reforco-editar`) fecha o popup sem mexer no valor e volta
  ao campo (focado). Sem fundos, abre `popup-sem-fundos` («Fundos insuficientes», com
  o reforço e os fundos; Editar `sem-fundos-editar` ou Fechar `sem-fundos-fechar`) e
  nada é gravado; o servidor aplica a mesma regra (`ERRO_SEM_FUNDOS_REFORCO`, fundos
  medidos antes do gasto). Os outros bloqueios (plano não ativo, sem percentagens,
  Poupança) continuam.
  **Contas Refeição**: os cartões de refeição são só para alimentação, por isso um
  gasto numa conta `Refeição` só aceita o subtipo **Alimentação**
  (`SUBTIPO_GASTO_REFEICAO`, `subtiposDeGastoParaConta` em `app/utils/dominio.ts`): o
  formulário mostra só esse subtipo (escolhido sozinho, com a explicação
  `subtipo-refeicao`) e o servidor recusa outro (`ERRO_REFEICAO_ALIMENTACAO` em
  `comRegrasDeGasto`, também ao editar ou mudar de conta; teste
  `gasto-refeicao.spec.ts`).
  O formulário já **não oferece o tipo Poupança** (`TIPOS_DE_GASTO_INSERIR`); a BD
  continua a aceitá-lo, os gastos antigos de Poupança continuam visíveis e filtráveis
  e, ao editar um desses, o tipo dele mantém-se na lista. A taxa
  automática de uma transferência não passa por esta regra.
- **Reforços do plano** (`/planos/reforcar`, regra `comRegrasDeReforco` em
  `app/db/regras-plano.ts`, aplicada no servidor em cada atualizar de
  `percentagens-plano`): os reforços de Necessidade e Lazer **acumulam** (o campo pede
  o valor a acrescentar e mostra o reforço atual e o novo total). O botão **Editar
  reforço** troca o campo para o **novo valor do reforço** (pode baixar) e mostra o
  mínimo permitido; baixar só é aceite se nenhuma categoria ficar com o total negativo
  (o servidor verifica numa transação, com `calcularPlanos`, e desfaz a escrita se
  ficar). A Poupança não é reforçada à mão (guarda sempre 0). Depois de guardar, a
  página fica aberta. **Histórico** (tabela `Reforco_Plano`, migração
  `migrarReforcoPlano`, recurso só de leitura `reforcos-plano`): o servidor grava
  uma linha por categoria alterada (diferença com sinal, `reforco_apos`, autor e
  data) em `atualizarComHistoricoDeReforco` (`app/db/regras-plano.ts`), na mesma
  transação. O select **Plano** do formulário deixa escolher **qualquer** plano; só o
  **Ativo** se reforça (nos outros os campos e o botão ficam desativados, com o aviso
  `reforco-so-ativo`). Por baixo, «Reforços do plano»
  (`data-testid="reforcos-historico"`, sem select próprio) segue o plano escolhido e
  mostra o total, o reforço por categoria e as alterações; a parte do reforço feita antes do
  histórico aparece como «Reforço anterior ao histórico». Apagar o plano apaga o
  histórico (`cascata`). Recursos com `somenteLeitura` são recusados pelo servidor em
  criar/atualizar/remover.
- **O plano controla as operações** (`app/db/regras-operacoes.ts`, aplicado no
  servidor em `server/lib/espaco.ts`): rendimentos só no plano **Ativo**; movimentos
  do extrato e transferências precisam de um plano **Ativo** na moeda da conta, mas
  **não dependem da data** (`exigirPlanoAtivo`): uma transferência feita ainda em
  novembro depois de criar o plano de dezembro, ou uma esquecida de um mês anterior,
  conta para o plano Ativo. Cada perna da transferência grava esse plano em
  `Movimento.mes_plano` (migração `migrarMovimentoMesPlano`; NULL nas antigas = mês
  da data), que `transferenciasPoupancaPorMes` usa; a taxa de transferência é um
  gasto do plano Ativo. **Transferências futuras são recusadas** (`exigirDataNaoFutura`:
  o servidor compara com o dia de hoje em UTC+14, por não saber o fuso; o formulário
  limita ao dia de hoje local). Não precisam de plano: depósitos (e o acerto do mesmo formulário),
  levantamentos e transferências entre contas à Ordem e/ou carteiras físicas, nem criar contas e planos, investir,
  resgatar e registar ações. O formulário de rendimentos só deixa
  escolher o plano Ativo.
- **Poupança e transferências** (`transferenciasPoupancaPorMes` em `app/utils/plano.ts`,
  pelo plano gravado em `mes_plano` ou, nas antigas, pelo mês da data): Ordem → Poupança baixa o total da Poupança do plano até 0
  (limitado ao que o plano tem para poupar) e Poupança → Ordem soma como reforço.
  Estes valores contam para a regra dos gastos de Poupança, mas já não aparecem
  no cartão.
- **Cartão do plano** (`CartaoPlano.vue`, `cartao-plano`): **o mesmo componente** em
  `/planos` (um por plano) e em Painel › Dados do plano — «Dados do plano» com
  `BotoesPdf`, mês, moeda, estado, transferido e as categorias. A única diferença são
  os botões de `/planos`, no slot `acoes` (`cartao-plano-acoes`); qualquer outra
  mudança faz-se no componente (teste `cartao-plano.spec.ts` compara os dois ecrãs).
- **Categorias do cartão do plano** (`CategoriasPlano.vue`, `plano-categorias`): **um só cartão compacto** com Necessidade, Lazer e
  Poupança em secções (`.pct`, `plano-categoria-<tipo>`) separadas por um traço,
  empilhadas em todos os tamanhos de ecrã (o desktop tem o mesmo desenho do telemóvel, só com mais espaço entre as linhas a partir de 768 px). Cada secção: rótulo e
  percentagem à esquerda e o valor principal à direita (`.pct__valor`, com a legenda
  por baixo, `.pct__legenda`; nunca parte a meio). Necessidade e Lazer: o
  **Disponível** (`categoria-disponivel`, a vermelho se negativo), «Gasto X de Y»
  (`categoria-gasto`, Y = base + reforço), a barra do que já foi **gasto** e, só se
  houver reforço, «base + reforço» (`categoria-reforco`). Em `/planos`, Editar
  percentagens, Reforçar e Apagar só aparecem no plano **Ativo** (os outros só têm
  Análise).
- **Paginação de `/planos`** (`planos-paginacao`, `.paginacao--fixa`): «Planos por página» e
  Anterior/Seguinte ao centro, numa barra **fixa no fundo do ecrã** (sobe com a barra da
  chamada); mudar de página volta ao topo da lista. Teste `planos-paginacao.spec.ts`.
- **Poupança no cartão do plano** (`PoupancaAtual.vue`, `.pct--poupanca`): «Poupança
  atual», a percentagem e o valor do plano (`poupanca-plano-valor`); a **base do
  cálculo** (`poupanca-base`: «30% de X» e, se houver transferido do plano anterior,
  «(registados + transferido)»); depois **Contas Poupança** (contas do tipo Poupança,
  incluindo a Poupança Investimento com a carteira), **Poupança Investimento** (contas
  do tipo Investimento, saldo + carteira) — separadas pelo **tipo de conta**, de
  `composicaoPoupanca` (`app/utils/poupanca-plano.ts`, a mesma soma do desafio, na
  moeda do plano) — e o **Total** (`poupanca-atual-total`). Sem Gasto, Reforço nem
  Antes/Depois/Variação. O servidor continua a gravar a fotografia da poupança ao
  criar o plano (`Plano.poupanca_inicial`/`poupanca_inicial_em`,
  `app/db/poupanca-plano.ts`, migração `migrarPoupancaPlano`), mas já não é mostrada.
- **Cartões das contas** (`.item--conta` em `/contas` e no painel): nome e IBAN quebram
  linha dentro da sua coluna (`overflow-wrap: anywhere`) e, no telemóvel (< 768 px), o
  saldo fica na linha de baixo; o resumo por categoria (`.grelha--resumo`, 2 × 2 a
  partir de 640 px) e o Total geral nunca partem o número: se não couber passa inteiro
  para baixo, à direita.
- **Painel › Analisar › Rendimento / Gastos / Contas**: o mesmo desenho em painel das
  análises — `PainelRendimentos pagina="painel"`, `PainelGastos pagina="painel"` (o
  plano vem de `mes`, o do Painel; sem seletor de moeda nem select do plano; com Ver
  rendimentos/gastos e `BotoesPdf`) e `AnaliseContas painel` (o componente da Análise
  de Contas, sem seletor de moeda). Por baixo dos rendimentos e dos gastos, as listas
  de `/rendimentos` e `/gastos` com `com-painel` (filtros de conta e tipo/subtipo,
  total, Ver/Editar/Apagar). `RendimentosLista`/`GastosLista` com `painel` (seletor
  escondido, com PDF) continuam disponíveis.
- **Página Gastos** (`gastos/index.vue`): como a de Rendimentos — `PainelGastos
  pagina="lista"` (título «Resumo dos Gastos», ações Análise e Inserir gasto;
  **compacta**, ver «Páginas Rendimentos e Gastos compactas») e por baixo
  `<GastosLista com-painel filtros-externos :mes>` (sem seletor de moeda, filtro de
  mês nem Análise/Inserir). O plano escolhido é partilhado com a Análise de Gastos
  (`usePlanoGastos`, `useState` `pm.gastos.plano`). Os painéis só repõem «Todos os
  planos» depois de a lista de planos carregar (senão a lista vazia apagava o plano
  escolhido ao mudar de página).
- **Enviar o dashboard por email** (`BotoesPdf.vue`, prop `email` = título do
  relatório, usado no assunto; botão `pdf-email`, estado `pdf-email-estado`): gera o
  mesmo PDF e envia-o (base64) para `POST /api/conta/enviar-pdf`
  (`server/lib/enviar-pdf.ts`), que o manda pelo Resend **só para o email da própria
  conta**, em anexo (`Email.anexos` em `server/lib/email.ts`), na língua da app.
  O servidor confirma que é um PDF (`%PDF-`), no máximo 8 MB, nome de ficheiro
  limpo (`nomeSeguro`) e no máximo 20 envios por conta por hora (429; mais o limite por
  IP do grupo `email`, 30/h). Precisa de internet (desativado offline). Ativo em:
  Desafio, Rendimentos (página, Análise e Painel), Gastos (página, Análise e Painel),
  Análise de Contas (e Painel › Contas) e o Resumo por categoria de `/contas`.
- **PDF do Desafio** (`gerarPdfDesafio` em `app/utils/pdf-desafio.ts`, `criarPdfPainel`;
  `BotoesPdf` no topo do cartão de cada moeda, só com desafio criado): na ordem do
  ecrã — indicadores (valor inicial, atual com o líquido, variação com os juros do
  ano e o que falta), «Anos e juros» (ano, %, juros, acumulado e o estado: Conseguido /
  Em andamento (x%) / Por alcançar), Total no final / Juros acumulados e, por
  último, «Contas do desafio» (valor, disponível, carteira).
- **PDF no painel**: cada modo do Analisar (Rendimento, Gastos, Contas, Dados do
  plano) tem `BotoesPdf.vue` («Descarregar PDF» e «Imprimir»). **Todos os PDF
  usam o formato em painel** (`criarPdfPainel`, ver «PDF em painel»); as tabelas
  simples (listas de gastos/rendimentos, Dados do plano, ações) passam por
  `gerarPdfAnalise` (`app/utils/analise.ts`), que é só um atalho para
  `criarPdfPainel` + `tabela` (pesos das colunas, linhas `_negrito` = total a
  negrito com fundo cinzento, linha vazia = espaço sem bordas, `seccoes` = tabelas
  com título, `paisagem`). Os textos nunca são cortados com «…» (continuam na
  linha seguinte); `textoPdf` troca caracteres fora do WinAnsi por «?». A Análise
  dos planos desenha uma tabela por bloco com `criarPdfPainel`. Imprimir
  (`imprimirPdf` em `app/utils/download.ts`) carrega o PDF num iframe escondido e
  chama `print()`; se falhar, abre-o num separador.
- **Câmbios** (`/cambios`, menu Finanças › Câmbios; `cambios.vue` +
  `cambios/index.vue` e `cambios/inserir.vue`): as taxas de câmbio do utilizador, na
  mesma tabela `Taxa_Cambio` da Análise integrada («1 `sigla_destino` = `valor`
  `sigla_moeda`»). **Ver** lista cada câmbio (`cambio-texto`, com o inverso e a data)
  com Editar (`/cambios/inserir?id=`) e Remover. **Inserir** tem N linhas
  «1 [`cambio-de-<i>`] = [`cambio-valor-<i>`] [`cambio-para-<i>`]», com
  `cambio-adicionar` e `cambio-remover-<i>`; um par que já exista (num sentido ou no
  outro, `procurarCambio` em `app/utils/cambios.ts`; no inverso a taxa é 1 ÷ valor) é
  atualizado, não duplicado, e fica gravado **no sentido em que foi escrito**. Depois
  de guardar abre o Ver (`/cambios?guardados=<ids>`) com esses câmbios primeiro e em
  destaque (`data-guardado="1"`). O Ver assinala (`cambio-sem-uso`) os câmbios com
  uma moeda que não está em nenhuma conta nem ação (ex.: vindos da Análise integrada). **Preenchimento automático**: na transferência entre
  moedas (`contas/movimentar.vue`) e na moeda das ações (`CamposEstrategiaAcao.vue`)
  a taxa vem de `taxaEntre` ao escolher o par/moeda (ou com o campo vazio), com as
  indicações `*-cambio-guardado` / `*-cambio-novo` (e `posicao-usar-cambio` quando a
  taxa da ação difere da guardada). **Ao contrário**: se o par ainda não existir, o
  servidor guarda a taxa usada (`registarCambioSeNaoExistir` em `app/db/cambios.ts`,
  chamado em `transferencia` e em `normalizarMoedaPosicao`); não altera câmbios
  existentes. A Análise integrada também procura nos dois sentidos.
- **Análise integrada** (`/contas/integrada`, botão no «Resumo por categoria» de
  `/contas`; `app/utils/integrada.ts`): o total das contas em **cada moeda** (todas as
  moedas, sem o seletor; saldo + carteira nas de investimento) e a conversão para uma
  moeda à escolha (memorizada em `localStorage` `pm.integrada.destino`): cada moeda
  convertida e a soma (**património total**, `data-testid="integrada-total"`). As taxas
  são do utilizador e ficam na BD (tabela `Taxa_Cambio`, migração `migrarTaxaCambio`,
  recurso `taxas-cambio`, única por par; `valor` = unidades da moeda das contas por 1
  da moeda de destino; converter = valor ÷ taxa). O formulário tem **um par de campos
  por moeda das contas** (`par-<SIGLA>`): [moeda de destino] ⇄ [moeda das contas]
  (ids `taxa-<SIGLA>-<DESTINO>` e `taxa-<SIGLA>`); o lado do destino começa em 1 e a
  taxa é moeda ÷ destino (ex.: 100 GBP ⇄ 125 EUR = 1,25). As setas (`trocar-<SIGLA>`)
  só trocam os lados. Por baixo mostra as duas taxas (1 GBP = … EUR · 1 EUR = … GBP). Nos cartões do
  total por moeda, por baixo do valor, aparece o **convertido** a verde e pequeno
  (`.indicador__convertido`, `integrada-convertido-<SIGLA>`; não na própria moeda de
  destino nem sem taxa). A conversão
  atualiza com os campos antes de guardar; uma moeda sem taxa fica fora do total, com
  aviso; a própria moeda de destino não precisa de taxa. Funciona offline (leitura). Tem
  `BotoesPdf` (Descarregar PDF / Imprimir), em **painel** (`criarPdfPainel`): com
  moeda escolhida, o cartão do património total (e o aviso das moedas sem taxa);
  «Total por moeda» (um cartão por moeda: total, n.º de contas, taxa e convertido);
  a tabela da conversão (moeda, contas, total, taxa, convertido e o património total)
  e as contas de cada moeda em cartões com borda.
- **PDF em painel** (`criarPdfPainel` em `app/utils/pdf-painel.ts`): o formato
  partilhado pelos relatórios das contas (Backup, PDF das contas, Análise de Contas
  e Análise integrada) — banda de cabeçalho (título, subtítulo, data e, à direita,
  o n.º de contas), secções com barra de cor, **cartões de indicadores**
  (`indicadores`, até 3 por linha), **tabelas com bordas** (`tabela`: cabeçalho
  cinzento, bolinha da cor do tipo, linha de total), **avisos** e cada conta num
  **cartão com borda** e faixa da cor do tipo (`contas`: nome, subtipo · IBAN
  visível · moeda e saldo; nas de investimento a Carteira de Investimento, o Valor
  Atual da Carteira, a variação e o total). Secções continuam na página seguinte
  com «(continuação)»; rodapé «Página X de Y»; textos por `textoPdf`, nunca «…».
- **PDF das contas** (`gerarPdfContas` em `app/utils/pdf-contas.ts`, em painel,
  usado em Painel › Analisar › Contas, no **Resumo por categoria** de `/contas` e
  na **Análise de Contas** (`contas/analise.vue`), todos com `BotoesPdf` —
  Descarregar PDF / Imprimir; contas da moeda escolhida): indicadores, a tabela do
  **resumo por categoria** e as contas agrupadas por categoria. Os dados vêm de
  `app/utils/painel-contas.ts`, partilhado com o ecrã: `indicadoresContas` (**um só
  cartão «Total geral»**, sem a linha «Saldo», com o **n.º de contas à direita do
  título** — `Indicador.direita`, `painel-indicador-direita`; no PDF é a última
  linha — e as linhas **Total à Ordem** — sempre, em todas as moedas, mesmo a 0 —,
  **Poupança** (contas do tipo Poupança, com a carteira das Poupança Investimento)
  e **Investimento** (contas do tipo Investimento, saldo + carteira), cada uma com a
  % do total e só com contas desse tipo — `poupancaInvestimento`; no ecrã com
  `PainelIndicadores compacto`), `resumoCategorias` (as 5 categorias com n.º, valor e %
  do total), `gruposPorTipo` (por nome) e as cores dos tipos (`CORES_TIPO_CONTA`,
  hex; o PDF converte com `hexParaRgb`).
- **Ecrã em painel** (Análise de Contas e Análise integrada): o mesmo desenho do PDF,
  no tema escuro — `PainelCabecalho.vue` (banda azul com título, subtítulo, n.º de
  contas e as ações: Ver contas, Descarregar PDF, Imprimir), `PainelIndicadores.vue`
  (`painel-indicador-<id>`, até 3 por linha a partir de 900 px), a tabela com bordas
  (`.tabela--painel`, bolinha `.painel-marca` da cor do tipo; no telemóvel cabe no
  ecrã e o nome quebra linha) e `PainelContas.vue` (`painel-grupo-<chave>`, cada conta
  um `painel-conta` com a faixa da cor do tipo e, nas de investimento,
  `painel-conta-carteira`). Na **Análise de Contas**: cabeçalho, seletor de moeda,
  indicadores, resumo por categoria (`analise-resumo`, `analise-total-geral`) e as
  contas por categoria. Na **Análise integrada**: cabeçalho, o cartão do
  **património total** (`integrada-patrimonio`, `integrada-total`), o aviso das
  moedas sem taxa, «Total por moeda» (um cartão por moeda com n.º de contas, taxa e
  convertido), o cartão da conversão (formulário das taxas e a tabela com o n.º de
  contas) e as contas de cada moeda (`painel-grupo-<SIGLA>`).
- **Análise de Gastos em painel** (`gastos/analise.vue`, dados em
  `app/utils/painel-gastos.ts`, PDF `gerarPdfGastos` em `app/utils/pdf-gastos.ts` com
  `criarPdfPainel`): cabeçalho (`PainelCabecalho`, plano · moeda, n.º de gastos, Ver
  gastos + `BotoesPdf`), seletor de moeda e o select **Plano** (`#analise-plano`:
  «Todos os planos» ou um plano da moeda; `usePlanoGastos`). Componente
  `PainelGastos.vue` (prop `pagina`: `analise`, `lista` ou `painel`). Tudo
  — ecrã e PDF — segue o plano escolhido: indicadores (`indicadoresGastos`: Total gasto
  com n.º, média e maior gasto; Necessidades e Lazer com % e n.º e, com um só plano,
  Orçado e Disponível de `calcularPlanos`; Poupança só com gastos dela), «Gastos por
  plano» (`gastos-por-plano`, com n.º), «Total por tipo»/«Total por subtipo»
  (`gastos-por-tipo`/`-subtipo`, n.º, total e %) e os cards (`<GastosLista so-lista
  :mes>`). O PDF acaba com a tabela de cada gasto (bolinha da cor da categoria).
- **PDF dos gastos** (`GastosLista.vue`: lista e painel): depois dos gastos e
  do total, as secções **Total por tipo** e **Total por subtipo** (`totaisPdf()`:
  n.º de gastos e total de cada um, ordenados pelo valor, e o total).
- **Página das contas em painel** (`contas/index.vue`, como a Análise de Contas; o pai
  `contas.vue` não mostra o título/descrição em `/contas`, só nas subpáginas):
  `PainelCabecalho` (título «Contas bancárias», moeda, n.º de contas e as ações Nova
  conta, Análise, Análise integrada e, no menu «⋯» (`BotoesPdf recolhido`, como na
  Análise de Contas e na Análise integrada), Descarregar PDF, Imprimir e Enviar por email),
  seletor de moeda, `PainelIndicadores` (`indicadoresContas`), o resumo por categoria
  (`PainelResumoContas.vue`, partilhado com a Análise; `prefixo` dá os testids
  `contas-resumo`/`contas-total-geral` e `analise-resumo`/`analise-total-geral`) e as
  contas por tipo (`contas-grupo-<tipo>`, título `.painel-seccao` da cor do tipo com o
  n.º): cada conta é um `.item--conta` com a faixa da cor do tipo (`--cor-conta`), o
  saldo com o rótulo «Saldo» (`.painel-conta__saldo`), Extrato e Ações e, nas de
  investimento, `painel-conta-carteira` (Carteira, Valor Atual, Variação e Total).
- **Painel › Analisar › Relatório** (primeira opção do select «Analisar», `modo`
  `Relatorio`; `RelatorioFinanceiro.vue`, `data-testid="relatorio-financeiro"`): a
  performance financeira do plano escolhido num só documento, simplificado e com
  gráficos. Dados em `dadosRelatorioFinanceiro` (`app/utils/relatorio-financeiro.ts`,
  só números — o ecrã e o PDF mostram sempre o mesmo): resumo numa frase
  (`relatorio-resumo`), indicadores (**Total de rendimento** = soma do orçado =
  registados (com os «Por Categoria») + transferido + reforços de Necessidade/Lazer,
  **igual ao de Painel › Rendimento**; as transferências Poupança → Ordem não contam,
  nem no orçado da Poupança, e o disponível é orçado − gasto, a somar o saldo; **Gastos** com n.º e % usado; **Saldo do
  plano** com o património e a poupança + investimento), **Orçamento por categoria**
  (barras orçado × gasto e o disponível de cada uma), **Gastos por categoria** e
  **Contas por tipo** (circulares, lado a lado a partir de 900 px), **Evolução** dos
  últimos 6 planos da moeda (barras entradas × gastos, só com mais de um) e o
  **Desafio** da moeda (valor inicial/atual, objetivo final, anos conseguidos e as
  barras do objetivo do ano em curso e do progresso total; as taxas são a do desafio
  em todos os anos). Gráficos do ecrã: `GraficoBarras.vue` (horizontais; coluna do
  valor fixa para os trilhos ficarem iguais) e `GraficoCircular.vue` (donut SVG). PDF
  (`gerarPdfRelatorioFinanceiro` em `app/utils/pdf-relatorio-financeiro.ts`, com
  `BotoesPdf`: Descarregar, Imprimir e Enviar por email) em painel, com os gráficos
  novos de `criarPdfPainel`: `barras`, `circular` (arcos de ≤ 90°), `progresso` e
  `paragrafo`; `seccao(titulo, cor, reservar)` reserva o espaço do gráfico para o
  título não ficar sozinho no fim da página.
- **Painel › Analisar › Contas** (`app/pages/index.vue`): o painel da Análise de Contas
  (`AnaliseContas.vue`, também usado em `contas/analise.vue`) da moeda do plano; o
  Total geral (`analise-total-geral`) soma saldo + carteira nas contas de investimento.
- **Análise dos planos** (`planos/analise.vue` + `AnalisePlanoBloco.vue`): na
  **vertical** (um bloco por plano, uma linha por valor), da moeda escolhida.
  Primeiro a «Situação atual» (poupança atual = `valor_base` de `agruparValorBase`,
  total das contas à Ordem, total das contas Poupança, com a carteira das Poupança
  Investimento, e o **total** = poupança atual + contas à Ordem); depois cada plano (rendimentos registados, reforços, gastos, saldo =
  rendimentos + reforços − gastos e a Poupança do plano); sem total dos planos. O PDF
  segue a mesma ordem, em duas colunas.
- **Painel dos rendimentos** (`PainelRendimentos.vue`, prop `pagina`; dados em
  `app/utils/painel-rendimentos.ts`, PDF `gerarPdfRendimentos` em
  `app/utils/pdf-rendimentos.ts`): usado na **Análise de Rendimentos**
  (`rendimentos/analise.vue`, título «Análise de Rendimentos», ação Ver rendimentos)
  e na página **Rendimentos** (`rendimentos/index.vue`, título «Resumo dos
  Rendimentos», ações Análise e Inserir rendimento; **compacta**, ver abaixo). O mesmo desenho e o mesmo select
  **Plano** (`#analise-plano`) da Análise de Gastos; o plano escolhido é partilhado
  pelas duas páginas (`usePlanoRendimentos`, `useState` `pm.rendimentos.plano`) e
  ecrã, PDF e lista seguem-no. **Inclui o transferido do plano anterior**
  (`transferidoPorPlano`, de `calcularPlanos`). Indicadores (`indicadoresRendimentos`):
  **Total de rendimento** (registados + transferido + reforços e o **N.º de
  rendimentos**, que conta o transferido do plano anterior como um — `numeroDeRendimentos`,
  também no cabeçalho e na coluna N.º por plano; sem «Maior rendimento») e **Necessidades**, **Lazer** e **Poupança** (`reparticaoPorCategoria`:
  os registados repartidos pelas percentagens do plano — os «Por Categoria» inteiros
  na sua categoria —, o transferido pelas percentagens do plano que o recebe e os
  reforços de Necessidade/Lazer). Com **um plano escolhido**, o cabeçalho dos cartões
  das categorias leva à direita, **a verde**, a percentagem do plano («Plano Dezembro 65%»,
  `seloDoPlano`; campo `selo` de `Indicador`/`CartaoIndicador`,
  `painel-indicador-selo`), no ecrã e no PDF.
  **Composição de Necessidades, Lazer e Poupança** (página Rendimentos, Análise e Painel ›
  Analisar › Rendimento; no PDF — Descarregar, Imprimir e Enviar por email — a
  tabela «Composição por categoria», depois da Repartição: categoria, cálculo,
  origem e valor, com o total de cada categoria): por baixo do valor do cartão, as partes que o
  formam (`composicaoPorCategoria` + `partesParaCartao` em
  `app/utils/painel-rendimentos.ts`, as mesmas contas de `reparticaoPorCategoria`,
  por isso somam o total; `Indicador.composicao`, `ComposicaoValor.vue`,
  `painel-indicador-composicao`/`composicao-parte`/`composicao-valor`): «65% de
  1 200,64 €» à esquerda, o valor à direita e a origem por baixo («(Plano
  anterior)», a descrição do rendimento, «Por Categoria» a 100%, «Reforço do
  plano» sem % — a Poupança não tem reforço; com «Todos os planos» também o mês). Por plano: transferido,
  registados, «Por Categoria», reforço; as partes a 0 não aparecem. Com mais de 4
  partes fica recolhida num `<details>` «Composição (n partes)». Depois dos cartões, a
  barra da repartição (`rendimentos-barra`, também no Painel). **Sem as tabelas que
  repetiam os cartões** — «Rendimento por plano», «Repartição por categoria» e
  «Total por tipo» saíram do ecrã (página, Análise e Painel) e do PDF; na Análise,
  no Painel e no PDF fica só «Total por conta» (`rendimentos-por-conta`, só os
  registados). `rendimentosPorPlano` continua a dar os totais dos cartões. Por baixo: na
  análise os cards (`<RendimentosLista so-lista :mes>`, `analise-rendimentos-lista`);
  em Rendimentos a lista com `com-painel filtros-externos` (sem seletor de moeda,
  filtro de mês nem Análise/Inserir; os filtros de conta e tipo estão na barra de
  filtros do painel).
  Nas duas, a lista mostra o transferido e o **total da lista inclui-o**. O PDF acaba com a
  lista dos rendimentos (o transferido primeiro). Com **4 cartões** de indicadores, o
  ecrã (`.painel-indicadores--4`) e o PDF põem-nos 2 × 2.
- **Páginas Rendimentos e Gastos compactas** (`PainelRendimentos`/`PainelGastos`
  com `pagina="lista"`: resumo + lista; a Análise, o Painel › Analisar e o PDF
  continuam completos). **Listas**: só com `filtrosExternos`
  (`filtros-externos`, nas duas páginas) os filtros de conta/tipo(/subtipo) saem da
  lista e vêm da barra do painel (props `conta`, `tipo`, `subtipo`); no Painel ›
  Analisar (`com-painel` sem `filtros-externos`) a lista mantém os seus filtros e o
  total. **Gastos**: barra de filtros `gastos-filtros` (`.painel-filtros--4`: moeda, `#analise-ano`,
  `#analise-plano`, `#filtro-conta`, `#filtro-tipo`, `#filtro-subtipo`, ligados por
  `v-model:conta`/`tipo`/`subtipo` em `gastos/index.vue`; no telemóvel o ano e o
  plano lado a lado e o subtipo a toda a largura); indicadores compactos (`indicadoresGastos(...,
  compacto)`: Total gasto com o N.º; Necessidades e Lazer com a % e, com um plano, o
  **Disponível**; Poupança só com gastos dela — média, maior gasto, orçado e n.º por
  categoria ficam na Análise; tudo num **só cartão**, ver «Cartão único»);
  `BarraCategorias prefixo="gastos-barra"` (gastos por
  categoria); «Gastos por plano» (Plano, N.º, Total) só com «Todos os planos»; sem
  «Total por tipo»/«Total por subtipo»; a lista só mostra o total com um filtro
  (`gastos.totalFiltrado`, `gastos-total`); subtítulo só com a moeda e PDF no menu
  «⋯». **Cartão único** (`PainelIndicadores compacto`, em `PainelRendimentos` e
  `PainelGastos` — páginas, Análises e Painel › Analisar — e nas Contas): um só `.painel-indicador--unico` com o Total em cima
  (`.painel-indicador__principal`) e as categorias como secções do mesmo cartão
  (`.painel-indicador__parte`, rótulo à esquerda e valor à direita, separadas por
  um traço; lado a lado a partir de 640 px, `--colunas` = n.º de categorias); cada
  parte mantém o `data-testid` `painel-indicador-<id>` (teste
  `indicadores-cartao-unico.spec.ts`). Os **PDF** dos gastos e dos rendimentos
  (`gerarPdfGastos`/`gerarPdfRendimentos`: Descarregar, Imprimir e Enviar por email)
  fazem o mesmo com `indicadorUnico(principal, partes)` de `criarPdfPainel` (o Total
  com as linhas lado a lado e as categorias em colunas no mesmo cartão; teste
  `pdf-indicador-unico.spec.ts`). **Rendimentos**: uma só **barra de filtros**
  (`.painel-filtros`, `rendimentos-filtros`: seletor de moeda, `#analise-ano`, `#analise-plano`,
  `#filtro-rend-conta` e `#filtro-rend-tipo` — os filtros da lista, ligados por
  `v-model:conta`/`v-model:tipo` em `rendimentos/index.vue` e passados à
  `RendimentosLista` como `conta`/`tipo`); o subtítulo do cabeçalho só tem a moeda
  (o PDF e o email mantêm o plano) e Descarregar PDF/Imprimir/Enviar por email ficam
  no menu **«⋯»** (`BotoesPdf recolhido`, `pdf-menu`). Indicadores compactos
  (`indicadoresRendimentos(..., compacto)`, `PainelIndicadores compacto`): o Total a
  toda a largura, com o N.º e só as partes (registados/transferido/reforço) que não
  são zero — e só se houver mais do que uma —, e as três categorias por baixo, só
  com o valor, a % do total, o selo do plano e a composição. Depois, a **barra da
  repartição** (`BarraCategorias.vue`, `rendimentos-barra`). Sem tabelas (nem o
  «Total por conta», que está na Análise). A lista não
  mostra o seu total, exceto com um filtro de conta ou tipo («Total filtrado»,
  `rendimentos-total`).
- **Análises de Rendimentos e de Gastos arrumadas** (`pagina="analise"`): **todos
  os dados e tabelas ficam** (não são compactas; nos rendimentos, as tabelas que
  repetiam os cartões saíram — ver «Painel dos rendimentos»); só a arrumação igual à das
  páginas: a barra de filtros (`.painel-filtros--1`, `rendimentos-filtros-analise`/
  `gastos-filtros-analise`: seletor de moeda e `#analise-plano`, o select com no
  máximo 22rem), Descarregar PDF/Imprimir/Enviar por email no menu «⋯»
  (`BotoesPdf recolhido`, também em todas as páginas menos o Painel), o subtítulo
  só com a moeda (o Painel mantém o plano; o PDF e o email também) e a barra das
  categorias (`rendimentos-barra`/`gastos-barra`) por baixo dos cartões. Nos
  rendimentos, o ecrã esconde as linhas Registados/Transferido/Reforço a 0 dos
  cartões (o PDF mantém-nas).
- **Tabelas de análise** (`gastos`, `rendimentos`; em `contas/analise.vue` a do resumo):
  a `.tabela` fica dentro de `.tabela-scroll`, que faz scroll horizontal quando a
  largura não chega (telemóvel ou desktop); as células não quebram linha.
- **Tipos de rendimento** (`TIPOS_DE_RENDIMENTO`): `Salario`, `Por Categoria` e
  `Outros Rendimentos`. Depósitos e transferências bancárias **não são rendimentos** (não se
  repartem por Necessidade/Lazer/Poupança): fazem-se em `/contas/movimentar` e ficam
  só no extrato. O servidor recusa os tipos antigos (`ERRO_TIPO_RENDIMENTO` em
  `exigirPlanoAtivoRendimento`); a CHECK da BD ainda os aceita. Migração
  `migrarRendimentosParaExtrato`: os rendimentos `Deposito`/`Transferência Bancária`
  passam a movimentos `Depósito` do extrato (desliga `origem`, apaga o rendimento; o
  saldo não muda) e a base é gravada como nova versão.
- **Rendimento «Por Categoria»** (`TIPO_RENDIMENTO_POR_CATEGORIA`, coluna
  `Rendimento.categoria`: `Necessidade`, `Lazer` ou `Poupanca`, NULL nos outros tipos;
  migração `migrarRendimentoPorCategoria`, que alarga a CHECK com `writable_schema` e
  acrescenta a coluna): no formulário, escolher o tipo «Por Categoria» mostra o select
  `#rend-categoria` (obrigatório; o servidor recusa sem ela, `ERRO_CATEGORIA_RENDIMENTO`,
  e põe-na a NULL nos outros tipos). O rendimento credita a conta como os outros, mas
  **não é repartido** pelas percentagens: em `calcularPlanos` fica fora de
  `rendimentoRegistado` (`rendimentoPorCategoria`) e entra **inteiro como reforço** da
  categoria escolhida (soma ao `reforco`/`orcado` dela; conta para o disponível dos
  gastos). A lista e o detalhe mostram «Por Categoria · Lazer» e, no detalhe, 100 % na
  categoria.
- **Rendimentos** (`/rendimentos`): o rodapé de cada rendimento mostra a conta onde
  foi creditado («Creditado em: nome · IBAN/ID»).
  A repartição de cada rendimento (e do transferido) por Necessidades, Lazer e
  Poupança (`.subdivisao--linhas`, grelha de 3 colunas) tem uma linha por
  categoria: a categoria à esquerda, a percentagem ao meio e o valor à direita.
- **Quem inseriu** (gastos e rendimentos): `Gasto.inserido_por`/`Rendimento.inserido_por`
  (migração `migrarInseridoPor`) guardam o nome (ou, sem nome, o email) da conta que
  criou o registo, e `inserido_em` a data/hora da inserção (UTC, `datetime('now')`).
  São gravados pelo servidor ao criar (`aplicarOperacao` recebe o autor da sessão),
  não são colunas escrevíveis e editar não os muda. Os cards (em `/gastos`,
  `/rendimentos` e no painel, modos Gastos e Rendimento) mostram «Inserido por: …»
  (`.item__autor`); em `/gastos` e `/rendimentos` segue-se a data
  (`formatarDataHoraUtc`, hora local: «Inserido por: Ana · 16/11/2026 14:32»). Os
  registos antigos não mostram autor nem data.
  **Linhas alinhadas quando não cabem** (`useQuebraLinha`; teste
  `inserido-por-linhas.spec.ts`): numa só linha se couber; senão, duas linhas às
  margens. `InseridoPor.vue` (gastos, rendimentos e transferências pendentes):
  «Inserido por:» | nome e, por baixo, data | hora; «Creditado em:» | conta e, por
  baixo, o IBAN à direita (as duas sobre `LinhaRodape.vue`, `rodape--quebrado`).
  `LinhaMovimento.vue` (por baixo da descrição dos gastos e rendimentos): tipo | plano
  e, por baixo, conta | IBAN (data, nos pendentes) — `movimento--quebrado`, a toda a
  largura do card. Nos gastos, o **subtipo** (`movimento-subtipo`) fica ao centro, entre o
  tipo e o plano; se for comprido e não couber, vai para a direita, com o plano por baixo
  (`movimento__linha--subtipo-longo`).
  **Cards dos gastos e rendimentos em secções** (`.item--seccoes`, nas páginas, painel,
  análises e gastos pendentes): descrição e valor, dados, botões **ao centro**, a
  repartição (só rendimentos) e o rodapé («Creditado em»/«Inserido por»), cada secção
  separada por um traço de 2px, em todos os tamanhos de ecrã.
- **Lembretes de gastos** (`/gastos/lembretes`, componente `LembretesPlano.vue` com
  `seccao="gastos"`; menu
  Finanças › Gastos › **Lembrete**, `menu-lembrete`, numa linha própria por baixo
  de Ver/Inserir, `.menu__seccao-extra`): avisos de gastos fixos (débitos,
  pagamentos) com a **data do lembrete**, para o utilizador ver quando acontecem.
  Tabela `Lembrete_Gasto` (migração `migrarLembreteGasto`, recurso `lembretes-gasto`,
  com `inserido_por`/`inserido_em`): plano (`mes_ano` + `sigla_da_moeda`), tipo,
  subtipo, valor, descrição e `data` (obrigatória). **Não mexem em saldos** nem no
  disponível do plano enquanto estiverem por pagar. Criam-se **à mão**, para gastos futuros
  (**só nos gastos**: abas `lembretes-aba-ver`/`lembretes-aba-inserir`, `?inserir=1`; sem
  campo do estado, começam «Não Pago»), ou a partir de um gasto (ver «Adicionar aos
  Lembretes»). A página abre na lista; Inserir e Editar (`?id=`) trocam-na pelo formulário
  (`lembretes-form`, o do gasto **sem a conta**, `guardar-lembrete`) e, depois de guardar, volta à lista no plano do lembrete. Na lista, o
  select `#lembretes-plano` e os lembretes do plano escolhido
  (`lembrete`, pela data, com «Hoje»/«Faltam N dias»/«Há N dias» e o total) com
  Editar (`?id=`) e **Excluir** (`excluir-lembrete`). O servidor valida o plano e a
  data (`normalizarLembrete` em `app/db/lembretes.ts`). **Plano novo**: ao criar um
  plano, `transferirLembretes` copia para ele os lembretes do plano anterior (por mês)
  da mesma moeda, com a data no mês novo (`somarMeses`: mesmo dia, limitado ao fim do
  mês); os que já não servem excluem-se. **Plano novo já criado**: um lembrete (de gasto ou de
  rendimento, à mão ou por «Adicionar aos Lembretes») criado num plano anterior passa logo
  para o plano **Ativo** da mesma moeda, com as mesmas regras
  (`passarLembreteParaPlanoAtivo`), exceto se este já tiver um igual. Os que tinham ficado presos num plano anterior passam
  uma só vez por base (`migrarLembretesPresos`, marcada no `PRAGMA user_version`); a
  primeira verificação da versão depois de o servidor arrancar abre a base, para as
  migrações chegarem ao browser sem ser preciso escrever. Apagar o plano apaga-os (`cascata`).
  **Pago / Não Pago** (`Lembrete_Gasto.estado`, migração `migrarLembreteEstado`, por
  omissão «Não Pago»): select `#lembrete-estado` ao editar; no cartão, à direita
  no rodapé do «Inserido por» (`lembrete-estado`). As cópias para o plano novo começam «Não Pago».
  **Passar a «Pago» regista o gasto**: aparecem a conta a debitar (`#lembrete-conta`, da
  moeda do plano; Refeição só com Alimentação) e o dia do débito
  (`#lembrete-data-pagamento`, no máximo hoje). Vão em `pagamento`, fora do corpo do
  `atualizar`; o servidor cria o gasto com as regras de sempre (plano Ativo, disponível,
  saldo) e liga-o (`id_gasto`), tudo na mesma transação. A data do lembrete não muda.
  **Ligado, o estado é o do gasto** (`acertarEstadoDoLembrete`; select desativado,
  `lembrete-ligado`): Efetuado = «Pago», Pendente = «Não Pago»; apagar o gasto mantém o
  lembrete, sem ligação e «Não Pago». Testes `lembretes-pagar.spec.ts` (unit e e2e).
  **Badges** (`.menu__badge`, dos planos Ativos, só se > 0; `contarLembretes`): o botão
  Lembrete tem dois — **verde** com os que já passaram da data
  (`menu-lembrete-badge-passados`) e **vermelho** com os que ainda não, hoje incluído
  (`menu-lembrete-badge-por-vir`) — e o Finanças mostra o total (`menu-financas-badge`).
  Cada cartão da lista tem três partes separadas por um traço de 2px: cabeçalho
  (`lembrete-cabecalho`: descrição e valor), corpo (`lembrete-corpo`: tipo, subtipo, data,
  Editar e Excluir juntos à direita) e rodapé (`lembrete-rodape`: quem inseriu e Pago/Não Pago); o valor, o
  Excluir e o Pago/Não Pago ficam alinhados à margem direita. Nos botões Lembrete e Pendente do menu, o texto fica à esquerda e
  os badges à direita.
  **PDF** (`BotoesPdf recolhido` no cabeçalho da lista, menu «⋯»: Descarregar PDF,
  Imprimir e Enviar por email; desativado sem lembretes): `gerarPdfLembretes` em
  `app/utils/pdf-lembretes.ts` (`criarPdfPainel`) com os lembretes do plano
  escolhido — cartões Total (com o n.º) e Próximo lembrete, e a tabela pela data
  (data, quando, descrição, tipo com a bolinha da cor da categoria, subtipo, valor e
  o total). As datas («Hoje», «Faltam N dias», …) vêm de `quandoLembrete` em
  `app/utils/lembretes.ts`, partilhado com o ecrã.
  **Filtros** (`lembretes-filtros`, por baixo do título da lista, só com lembretes):
  pesquisa pela descrição ou subtipo (`#filtro-lembrete-pesquisa`, sem acentos nem
  maiúsculas), tipo (`#filtro-lembrete-tipo`), subtipo (`#filtro-lembrete-subtipo`)
  e quando (`#filtro-lembrete-quando`: Por vir — hoje e depois — ou Já passaram);
  `filtrarLembretes`/`temFiltrosLembretes` em `app/utils/lembretes.ts`. A lista, o
  total e o PDF seguem os filtros (o subtítulo do PDF diz «n de N lembretes»); com
  filtros aparece «n de N lembretes» (`lembretes-filtrados`) e **Limpar filtros**
  (`limpar-filtros-lembretes`); sem resultados, `lembretes-sem-resultados`.
- **Lembretes de rendimentos** (`/rendimentos/lembretes`, `LembretesPlano.vue` com
  `seccao="rendimentos"`; menu Finanças › Rendimentos › **Lembrete**,
  `menu-lembrete-rendimentos`, com os badges `-badge-passados`/`-badge-por-vir`): **o
  mesmo componente e as mesmas regras** dos de gastos (lista e edição, cópia para o plano
  novo, filtros, PDF, badges somados no Finanças); o que muda está em `cfg`. Tabela
  `Lembrete_Rendimento` (migração `migrarLembreteRendimento`, recurso
  `lembretes-rendimento`): `tipo_de_rendimento` e, no «Por Categoria», `categoria`
  (`#lembrete-categoria`, obrigatória; `normalizarLembreteRendimento`, com
  `normalizarTipoRendimento` partilhado com os rendimentos), sem subtipo; o estado é
  **Recebido / Não Recebido** (por omissão «Não Recebido», também nas cópias).
  **Passar a «Recebido» regista o rendimento**, como o «Pago» nos gastos: pede a conta de
  destino (`#lembrete-conta`, qualquer uma na moeda do plano) e o dia do recebimento
  (`#lembrete-data-pagamento`), enviados no mesmo `pagamento`; o servidor cria o rendimento
  (só no plano Ativo) e liga-o (`id_rendimento`) na mesma transação. Ligado, fica sempre
  «Recebido» (select desativado); apagar o rendimento repõe «Não Recebido»
  (`reabrirLembreteDoRendimento`). Testes `lembretes.spec.ts`, `lembretes-receber.spec.ts`,
  `pdf-lembretes.spec.ts` (unit) e `lembretes-rendimento.spec.ts` (e2e).
- **Adicionar aos Lembretes** (nos rendimentos, a única forma de criar lembretes): ao **inserir** um gasto ou um
  rendimento, o select Sim/Não (`CampoLembrete.vue`, `#gasto-lembrete`/`#rend-lembrete`, por
  omissão «Não»; não aparece ao editar) envia `lembrete: true` na operação `criar`, fora do
  corpo; nos cards (listas e gastos pendentes), o botão `adicionar-lembrete`
  (`BotaoLembrete.vue`, `useAdicionarLembrete`) usa a operação `adicionar-lembrete`. Os dois
  passam por `adicionarLembreteDe` (`app/db/lembretes.ts`), que cria um lembrete **ligado** ao
  registo (`Lembrete_Gasto.id_gasto`/`Lembrete_Rendimento.id_rendimento`, migração
  `migrarLembreteOrigem`, não escrevíveis pelo cliente) com os mesmos dados: a data do registo
  (sem data, o dia 1 do mês do plano) e «Pago»/«Recebido» (gasto pendente: «Não Pago»). Só um
  por registo (`ERRO_LEMBRETE_EXISTE`): o botão fica desativado enquanto o lembrete ligado
  existir e volta a ficar ativo se for excluído. Apagar o gasto/rendimento **mantém** o
  lembrete (`ON DELETE SET NULL`); editar um não muda o outro (exceto o estado); as cópias para o plano novo não
  levam a ligação. **Sem duplicados**: se o plano já tiver um lembrete sem ligação igual (a
  cópia do mês anterior: mesma descrição, tipo e subtipo/categoria), adicionar o registo
  liga-o e atualiza-o (valor, data, estado) em vez de criar outro. Testes `lembretes-automaticos.spec.ts` (unit e e2e).
- **Estado Pendente / Efetuado** (`CampoEstado.vue`, tipo `EstadoLancamento`; em Inserir
  gasto `#gasto-estado` e na transferência `#trans-estado`; por omissão «Efetuado»):
  - **Gastos** (`Gasto.estado`, migração `migrarGastoEstado`, a **primeira** a correr: os
    triggers do schema usam a coluna): um gasto «Pendente» **já conta para o plano** (o
    valor fica reservado na categoria e entra nos totais), mas não tem `Movimento`: a
    conta só é debitada (e o saldo só é verificado) quando passa a «Efetuado»; voltar a
    «Pendente» devolve o valor (triggers `trg_gasto_*`, repetidos em
    `garantirSchemaSync`). Mudar só o estado (e a data) é aceite mesmo que o plano já
    não seja o Ativo (`soMudaEstado` em `regras-gastos.ts` e no formulário). Na lista e
    no Ver aparece o estado; nos PDF, «(Pendente)» a seguir à descrição.
  - **Transferências** (tabela própria `Transferencia_Pendente`, migração
    `migrarTransferenciaPendente`, recurso `transferencias-pendentes`): não criam
    movimentos nem mexem em saldos, plano ou câmbios (só no disponível, ver Reserva). Ao guardar aplicam-se as regras
    entre contas (`validarTransferencia`, em `operacoes.ts`); saldo, plano Ativo, taxa e
    data não futura só ao efetuar (operação `efetuar-transferencia` →
    `efetuarTransferencia`: apaga a pendente e faz a transferência na mesma transação).
    Editam-se em `/contas/movimentar?operacao=transferencia&pendente=<id>`. Depois de
    efetuada, a transferência não volta a pendente (anula-se no extrato). Aparecem no
    extrato das duas contas, antes dos movimentos e sem saldo
    (`TransferenciasPendentes.vue`), e impedem apagar a conta. Depósitos e levantamentos
    não têm estado.
  - **Reserva** (`comReservaDePendentes` em `app/db/reservas.ts`, à volta de todas as
    operações do servidor): o valor + taxa de uma transferência pendente continua no saldo
    da conta de origem (saldo, extrato e totais não mudam), mas **não no disponível**
    (saldo − pendentes). Nenhuma operação pode deixar o disponível negativo e pior do que
    estava (`ERRO_SALDO_RESERVADO`; ao criar/editar uma pendente, `ERRO_PENDENTE_SEM_SALDO`),
    exceto o acerto e editar a conta. Efetuar usa a própria reserva; eliminar liberta-a. No
    cliente, `useReservado`/`reservadoPorConta` (`app/utils/reservado.ts`): `SaldoConta`
    (`saldo-disponivel`), cartão de `/contas` (`conta-disponivel`), levantamento, investir,
    menu Ações e o disponível do Desafio. O fundo de maneio dos reforços do plano não muda.
  - Um pendente pode ter **data futura**; «Marcar como efetuado» muda-a para hoje.
  - **Menu Finanças › Pendente** (`menu-pendente-contas`/`menu-pendente-gastos`, com
    `-badge`): só aparece com pendentes, numa linha por baixo de Ver/Inserir (nos Gastos,
    por baixo do Lembrete). Abre `/contas/pendentes` ou `/gastos/pendentes` (todas as
    moedas e planos), com Marcar como efetuado, Editar e Eliminar. O badge do Finanças
    soma lembretes e pendentes. Teste `pendentes.spec.ts` (unit e e2e).
  - **Apagar/efetuar um gasto** passa por `useAcoesGasto` (lista, pendentes): confirmação,
    spinner e popup do resultado (`comOperacao`); apagar no extrato faz o mesmo.
- **Filtros de `/gastos`**: mês, conta, tipo e **subtipo** (`SUBTIPOS_DE_GASTO`:
  Habitação, Alimentação, ...; filtro `subtipo` do recurso `gastos`).
- **Ver gasto / rendimento** (`/gastos`, `/rendimentos`): cada card tem **Ver**, Editar
  e Apagar. Ver abre um modal (`.modal--detalhe`, `data-testid="gasto-detalhe"` /
  `"rendimento-detalhe"`) com descrição, valor, tipo (e subtipo nos gastos), plano,
  conta, data e quem inseriu — nos rendimentos também a repartição pelas
  percentagens do plano —, com Fechar e Editar.
- **Desafios** (`app/components/SimuladorJuros.vue`): o utilizador define a percentagem,
  a **data de início** (`Desafio.data_inicio`, migração `migrarDesafioDataInicio`) e o
  **número de anos** (`duracao` = anos × 12); a data de fim é calculada
  (`somarAnos`). Cada ano mostra a sua data («Ano 1 - 30 Out 2027»,
  `formatarDiaMesAno`) e, antes da percentagem, uma bola que funciona como **barra de
  progresso** (`progressoAno` em `app/utils/juros.ts`, do acumulado do ano anterior —
  ou do valor inicial — ao acumulado do ano): **verde** quando o objetivo do ano está
  conseguido (valor atual ≥ acumulado, `objetivo-conseguido`), **vermelha** quando
  ainda não começou (`objetivo-por-alcancar`) e **verde e vermelha** (gradiente com a
  parte alcançada a verde, limitada a 15–85% da bola para as duas cores se verem sempre,
  mesmo a 99%) em andamento (`objetivo-em-andamento`, o `title` diz a % exata).
  O card **Variação** mostra o **ano em curso** («Variação Ano 1 - 30 Out 2027»,
  `desafio-variacao-rotulo`) e a variação desde o início desse ano (`desafio-variacao`,
  `anoEmCurso`): ao chegar ao acumulado passa para o ano seguinte (variação 0); se o
  valor descer abaixo do início do ano volta ao anterior; alcançados todos fica o
  último. No mesmo cartão, por baixo da variação: os **juros do ano** em curso
  (`desafio-juros-ano`, acumulado − início do ano) e o que **falta** para os alcançar
  (`desafio-falta`, acumulado − valor atual, a vermelho; «Alcançados» a verde quando
  chega). **Ordem** do cartão do desafio: formulário, indicadores (valor inicial,
  atual, variação), os anos (juros), Total no final / Juros acumulados e, **por
  último**, as contas (`desafio-conta`, valor disponível e carteira). Quando a
  data de um ano já chegou (`anoAtingido`), a percentagem desse ano fica **bloqueada**
  (campo desativado, com a explicação no `title`); a do ano 1 é sempre a do desafio. O valor atual soma as contas Poupança/Investimento e, por
  baixo, o **valor total líquido** (`liquido` em `agruparValorBase`: a soma do
  `disponivel` de cada conta). Cada conta da lista mostra sempre, a verde, o
  **valor disponível** de imediato (Poupança Normal e o saldo líquido das contas de
  investimento; pode ser 0 €, ex. Poupança Seguro) e, nas contas de investimento, a
  **Carteira de Investimento** em destaque (valor atual da carteira) —
  `disponivel`/`carteira` em `ContaBase`.
- **Poupança** (`/poupanca`, `app/pages/poupanca.vue`; menu Finanças › Poupança, a seguir
  aos Gastos, só Ver): partes do Desafio, sem precisar de um desafio criado — o valor atual e
  o valor total líquido (`CartaoPoupancaAtual.vue`) e as contas com o valor disponível e a
  carteira (`ContasPoupanca.vue`). São **os mesmos componentes e dados** do Desafio
  (`moedasVisiveis` de `useValorBase`, com o seletor de moeda). Teste `poupanca.spec.ts`.
- **Nomes nas contas de investimento**: `valor_investido` aparece como «Carteira de
  Investimento» e `valor_atual` como «Valor Atual da Carteira».
- **Registar ação** (posições das contas de investimento: `contas/posicao-inserir.vue`
  e o formulário de ação em `contas/inserir.vue`): já não há campo Ticker; o **nome do
  ativo é obrigatório**. A coluna `Posicao_Investimento.ticker` continua `NOT NULL`:
  as posições novas guardam lá o nome do ativo e as antigas mantêm o ticker que tinham.
  A lista mostra o nome (ou o ticker, nas antigas sem nome).
  Ordem dos campos: Nome do ativo, Tipo de produto, Indústria, Quantidade, Data de
  compra e ISIN (opcional, nos dois formulários; `acao-isin`/`posicao-isin`) (`.linha`: um por linha no telemóvel, dois por linha a partir de 480 px).
  A seguir, os campos da **estratégia** (`CamposEstrategiaAcao.vue`, ids
  `<prefixo>-preco-medio`, `<prefixo>-paqvh`, `<prefixo>-estrategia`), todos opcionais:
  **Preço médio** e **Preço Ao Qual Venderia Hoje (PAQVH)** — por unidade, na moeda da
  conta, guardados em cêntimos (`preco_medio`, `preco_venda_hoje`) — e a **Estratégia**
  (`estrategia`: `Manter` ou `Acumular`, `ESTRATEGIAS_POSICAO`; NULL = sem estratégia).
  Migração `migrarEstrategiaPosicao`.
  **Último preço** (last price, `preco_ultimo`, campo `<prefixo>-preco-ultimo` ao lado do
  preço médio; por unidade, cêntimos na moeda do ativo; migração `migrarUltimoPrecoPosicao`):
  opcional; aparece na lista (`acao-preco-ultimo-lista`), no Ver (`acao-preco-ultimo` e, com
  o preço médio, o **ganho/perda ao último preço** = (último − médio) × quantidade,
  `acao-resultado-atual`), na conversão de moeda e no PDF; `transferirAcoes` copia-o.
  **Variação de preço** (calculada, **não editável** e não gravada na BD:
  `variacaoPreco`/`textoVariacaoPreco` em `app/utils/acoes.ts`): último preço − preço
  médio, por unidade, na moeda do ativo, em valor e % do preço médio
  («+19,85 € (+13,21%)», verde/vermelho; sem % com preço médio 0; «—» sem os dois
  preços). No formulário é um `<input readonly>` (`<prefixo>-variacao-preco`, classe
  `.campo--calculado`) ao lado do PAQVH, que atualiza enquanto se escreve; aparece
  também na lista (`acao-variacao-lista`), no Ver (`acao-variacao`) e no PDF.
  **Capitalização** (`capitalizacao`, select `<prefixo>-capitalizacao` no mesmo componente,
  ao lado da Estratégia; `CAPITALIZACOES_POSICAO`: Nano Cap, Micro Cap, Small Cap, Mid Cap,
  Large Cap, Mega Cap; NULL = sem; migração `migrarCapitalizacaoPosicao`): opcional;
  aparece na lista (`acao-capitalizacao`), no Ver (`acao-capitalizacao-detalhe`), no PDF
  e na pesquisa; `transferirAcoes` copia-a.
  **País da cotação e bolsa de negociação** (`pais`, `bolsa_nome`, `bolsa_codigo`,
  texto, todos opcionais; migração `migrarBolsaPosicao`): componente
  `CamposBolsaAcao.vue` (ids `<prefixo>-pais`, `<prefixo>-bolsa-nome`,
  `<prefixo>-bolsa-codigo`), nos dois formulários de ação, a seguir à data de
  compra/ISIN. São **selects encadeados** com a lista de `app/utils/bolsas.ts`
  (`PAISES_BOLSAS`: país em português + ISO, região, bolsas e códigos MIC): «País da
  Cotação» (agrupado por região, nome na língua da app com `Intl.DisplayNames`,
  `nomePais`; grava-se sempre o nome em português) → «Nome da Bolsa» (as bolsas desse
  país) → «Código da Bolsa» (os códigos dessa bolsa; ex.: Alemanha → XETR/XFRA/XGAT (Xetra, Börse Frankfurt, Tradegate); bolsas regionais
  BRVM e ECSE repetidas em cada país que as partilha). Só
  mudam ao escolher (`aoEscolherPais`/`aoEscolherBolsa`): com uma só bolsa/código
  ficam escolhidos sozinhos e uma bolsa/código que não seja do país/bolsa novo é
  limpo. Sem país, os outros dois ficam desativados. Um valor antigo (texto livre)
  fora da lista continua como opção do select, para não se perder. Aparecem na lista
  (`acao-bolsa`: «País: … · Bolsa: NASDAQ (XNAS)», `textoBolsa` em
  `app/utils/acoes.ts`), no Ver (`acao-pais`, `acao-bolsa-nome`, `acao-bolsa-codigo`),
  no PDF (coluna «País · Bolsa») e na pesquisa; `transferirAcoes` copia-os.
  **Última atualização** (`atualizado_em`, UTC; migração `migrarAtualizacaoPosicao`):
  **automática**, não é um campo escrevível — o servidor grava-a ao registar e em cada
  edição da ação (`marcarAtualizacaoPosicao` em `app/db/regras-operacoes.ts`). Transferir
  não a muda (a parte transferida leva a mesma data). Aparece na lista (`acao-atualizado`),
  no Ver (`acao-atualizado-detalhe`), ao editar (`posicao-atualizado`) e no PDF (tabela
  própria por baixo da principal, onde já não cabe outra coluna), na hora local; «—» nas ações antigas até à próxima edição.
  **Moeda do ativo** (`Posicao_Investimento.sigla_da_moeda` e `taxa_cambio`, migração
  `migrarMoedaPosicao`): o mesmo componente tem o select `<prefixo>-moeda` (lista de
  moedas como no plano; por omissão a da conta). Se a moeda for diferente da conta
  aparece o campo `<prefixo>-taxa-cambio` («1 USD = ? EUR», taxa **manual**: quanto
  vale 1 unidade do ativo na moeda da conta, como na transferência entre moedas) e
  a conversão reativa dos preços (`<prefixo>-conversao`). Os preços ficam em
  cêntimos **na moeda do ativo**; convertido = `round(valor × taxa)`
  (`converterParaConta`, `moedaDaAcao` em `app/utils/acoes.ts`; NULL nas antigas =
  moeda da conta). Ao editar, mudar a moeda mostra o campo da taxa. O servidor
  (`normalizarMoedaPosicao` em `app/db/regras-operacoes.ts`) grava sempre a sigla,
  exige a taxa (> 0) noutra moeda e põe-na a NULL na moeda da conta. A lista mostra
  a moeda (`acao-moeda`) e a taxa (`acao-cambio`), os preços com «(≈ X €)»; o
  detalhe, a moeda, a taxa e o ganho/perda convertido; o PDF tem a coluna Moeda.
  `transferirAcoes` leva a moeda; a taxa mantém-se se o destino tiver a moeda da
  origem e fica NULL se o destino estiver na moeda do ativo. A lista de ações mostra-os
  (`data-testid="acao-estrategia"`); o modal Ver mostra-os e, com os dois preços, o
  **ganho/perda se vendesse hoje** = (PAQVH − preço médio) × quantidade
  (`acao-resultado-potencial`, verde/vermelho). O PDF das ações tem as três colunas (A4
  na horizontal) e `transferirAcoes` copia-os para a parte transferida.
  Depois de **registar** uma ação (nos dois formulários) a página **não sai**: mostra
  «Ação «X» registada.», limpa os campos e mantém a conta e o tipo, para registar a
  seguinte. Quando a conta escolhida já tem ações, aparece o botão **Ver ações desta
  conta (N)** (`ver-acoes-conta`, fora do popup), que abre `/contas?acoes=<id_conta>`
  (o popup das ações dessa conta). O formulário é o componente `FormPosicao.vue` (props `id`, `idConta`,
  `modal`; emite `guardado`/`cancelar`), usado pela página `posicao-inserir` e pelo
  popup «Editar ação» de `/contas`. Na página, guardar a edição volta a
  `/contas?acoes=<id_conta>` (abre o popup das ações).
- **Ações inseridas e extrato em `/contas`**: as ações (posições) de uma conta de
  investimento ficam escondidas; abrem pelo menu **Ações → Ver ações** (desativado
  quando a conta não tem ações) num **popup** (`data-testid="popup-acoes"`,
  `.modal--acoes`, Teleport, ecrã inteiro; não expande o cartão da conta). O
  **cabeçalho do popup é fixo** (`.modal__cabecalho-fixo`, `cabecalho-acoes`: nome da
  conta, «Ações inseridas» com o total de ações e de unidades, Descarregar PDF,
  Imprimir, Fechar (`fechar-acoes`) e a pesquisa) enquanto a lista desliza por baixo.
  Fecha no Fechar, no fundo ou com Escape. **Editar** (`editar-acao`, também no Ver,
  `editar-acao-detalhe`) fecha o popup das ações e abre o popup **Editar ação**
  (`popup-editar-acao`, `FormPosicao` com `modal`); Guardar ou Cancelar fecham-no e
  voltam ao popup das ações (o Ver faz o mesmo ao fechar). As ações são paginadas (5 por página), por **ordem
  alfabética** do nome (ou ticker; `ordenarAcoes` em `app/utils/acoes.ts`, também no
  PDF). Por cima da lista há um campo de **pesquisa** (`data-testid="pesquisa-acoes"`,
  `filtrarAcoes`) pelo **nome do ativo** (parte ou todo; ticker nas antigas),
  **ISIN** ou **estratégia** (também o texto traduzido; sem acentos nem
  maiúsculas); sem resultados mostra `acoes-sem-resultados`. A paginação segue a
  lista filtrada. A página e a pesquisa ficam em `useState` (`pm.contas.*`); o popup
  aberto fica só nessa visita a `/contas`. `/contas?acoes=<id_conta>` abre o popup
  das ações dessa conta (mantém a página e a pesquisa se for a mesma conta) e limpa
  o parâmetro do URL; o título «Ações
  inseridas» mostra o número total de ações da conta (`data-testid="total-acoes"`) e a soma das
  quantidades de todas elas («28 un no total», `data-testid="total-unidades"`). O extrato de cada
  conta é paginado (10 por página). Ao lado do título «Ações inseridas» há
  `BotoesPdf` (Descarregar PDF / Imprimir, `gerarPdfAcoes`): **todas** as ações da
  conta (não só a página) com nome, tipo, indústria, quantidade, data de compra e
  ISIN, e no fim o total (número de ações e de unidades) e, por baixo, a tabela
  **Carteira da conta** (secção própria do PDF; `resumoCarteira` em
  `app/utils/acoes.ts`, na moeda da conta, como no cartão da conta): **Carteira de
  Investimento** (`valor_investido`), **Valor Atual da Carteira** (`valor_atual`) e a
  **Variação** (atual − investido e % sobre o investido) lado a lado, na linha de
  títulos, com os valores na linha de baixo. A variação
  (de cada ação e da carteira) leva a **seta de direção** (`setaVariacao`: ↑/↓/→): as
  fontes do PDF não têm setas, por isso a `tabela` de `criarPdfPainel` desenha um triângulo
  (verde/vermelho/cinzento) quando o texto da célula começa por ↑, ↓ ou →
  (`separarSeta`). Usa
  `gerarPdfAnalise(..., { paisagem: true })`: nome do ativo, indústria e
  títulos das colunas aparecem **completos** (passam para a linha seguinte,
  `quebrarTexto`), nunca cortados com «…»; título e subtítulo do PDF também quebram. Paginação: `app/components/Paginacao.vue` +
  `paginar()` (`app/utils/paginacao.ts`). Cada ação tem **Ver**, Editar, Transferir e
  Remover; Ver abre um modal (`.modal--detalhe`, `data-testid="acao-detalhe"`) com
  nome do ativo (e ticker antigo, se diferente), tipo de produto, indústria,
  quantidade, data de compra, ISIN e conta, com Fechar, Transferir e Editar.
- **Modais de `/contas`** (Atualizar valor atual, Investir/reforçar, Resgatar, Ver
  ação, Ações inseridas e Editar ação): ficam em `<Teleport to="body">` e ocupam o ecrã inteiro (`.modal-fundo` com
  `100dvh`); enquanto estão abertos a página por trás **não desliza**
  (`useBloquearScroll`, `app/composables/useBloquearScroll.ts`). Se o modal for mais
  alto do que o ecrã, só ele desliza (`.modal` com `max-height: 100%`,
  `overflow-y: auto` e `overscroll-behavior: contain`; sem `touch-action` restrito no
  `.modal` e **sem `backdrop-filter`** no `.modal-fundo` — no iPhone tornavam lento o
  scroll do popup das ações; teste em `contas-modal-ecra.spec.ts`). Estas regras ficam **só** no
  `.modal`: no `.cartao` (usado em todas as páginas) impediam a roda do rato de
  deslizar a página no desktop (teste `scroll-rato.spec.ts`).
  Os de Atualizar valor atual, Investir e Resgatar são `<form>` (o botão principal é
  `submit`; «Ir»/Enter no teclado também guarda): enquanto guardam (`aProcessar`) os
  botões ficam desativados e o principal mostra «A guardar…» (um toque basta; os
  seguintes são ignorados) e o fundo não fecha o modal. Os erros aparecem **dentro**
  do modal (`erroModal`).
- **Transferir ações** (`contas/transferir-acoes.vue`, operação `transferir-acoes` →
  `transferirAcoes` em `app/db/operacoes.ts`): passa uma ou várias ações (posições) de
  uma conta de investimento para outra (tipo `Investimento` ou Poupança Investimento,
  diferente da origem). Abre pelo menu **Ações → Transferir ações** (desativado sem
  ações) ou pelo botão **Transferir** de cada ação (já marcada). Para cada ação
  marcada pede a quantidade: a ação inteira muda de conta (`id_conta`); uma parte
  reduz a de origem e cria uma igual no destino (nome, tipo, indústria, ISIN, data de
  compra). Todas as ações têm de vir da mesma conta; tudo numa transação. **Não mexe
  em dinheiro** (saldo, carteira e valor atual ficam como estão) e não precisa de plano.
- **Carteira Física / Bolso** (`tipo_de_conta = 'Carteira'`, migração
  `migrarTipoCarteira`, que alarga a CHECK com `writable_schema` sem reconstruir a
  `Conta`): dinheiro físico, uma por moeda ou mais. Funciona como uma conta à Ordem
  (`ehContaCorrente()` em `app/utils/dominio.ts`: depositar, transferir, gastos,
  rendimentos, extrato, conta para o disponível do reforço do plano), com duas
  exceções: **não tem Poupanças ligadas** (só a Ordem pode ser `id_conta_mae`) e
  **não tem Levantamento**. **Não tem IBAN/ID**: o formulário não mostra o campo e
  guarda sempre `IBAN_CARTEIRA` (a coluna é `NOT NULL`), que nunca é mostrado
  (`ibanVisivel()` em listas, painel, gastos e rendimentos).
  Transfere para contas à Ordem, outras carteiras e corretoras; a Ordem também pode
  transferir para a carteira. Transferências só entre Ordem/Carteira não precisam de
  plano.
- **Levantamento** (só contas à **Ordem**; menu **Ações → Levantamento** em `/contas`,
  separador em `contas/movimentar.vue`, operação `levantamento` em `app/db/operacoes.ts`):
  leva dinheiro da conta à Ordem para uma **Carteira Física / Bolso da mesma moeda**
  (obrigatória: sem nenhuma, o formulário mostra um aviso com o atalho para a criar e
  não deixa enviar). O formulário mostra o **valor disponível** (saldo da conta à
  Ordem), pede a carteira, o valor e a taxa e mostra o total a debitar e o saldo que
  fica. O servidor recusa se valor + taxa passarem o saldo e grava, numa transação,
  dois movimentos `Levantamento` ligados (débito na Ordem, crédito na carteira, com
  `id_conta_contraparte` e o mesmo `id_transferencia`) e, se houver taxa, um
  `Comissão` («Taxa de levantamento») na Ordem. Apagar uma das pernas no extrato
  anula as duas (`anularTransferencia`); a taxa fica. Não precisa de plano e não é
  um gasto (o dinheiro continua do utilizador, na carteira).
- **Contas e planos com movimentos não se apagam** (`app/db/regras-apagar.ts`, aplicado
  no servidor em cada `remover` de `contas`/`planos`; no cliente `app/utils/apagar.ts`):
  uma conta com movimentos no extrato (também como contraparte de uma transferência),
  gastos ou rendimentos (`ERRO_CONTA_COM_MOVIMENTOS`) ou com ações
  (`ERRO_CONTA_COM_ACOES`) fica com o **Apagar** do menu Ações desativado
  (`apagar-conta`) e a explicação por baixo (`apagar-conta-bloqueado`). Um plano com
  gastos, rendimentos ou reforços (valores ou histórico, `ERRO_PLANO_COM_MOVIMENTOS`)
  também (`apagar-plano`, `apagar-plano-bloqueado`). «Apagar dados» no backup não muda.
- **Voltar à conta depois de guardar** (`/contas?conta=<id>`, com `&extrato=1` para
  reabrir o extrato): «Guardar alterações» numa conta (`contas/inserir.vue`, sem
  `?return=`) ou num movimento (`contas/movimento-inserir.vue`) volta a `/contas`
  deslizada até essa conta (`id="conta-<id>"` no cartão, `scroll-margin-top` para não
  ficar por baixo da barra superior) em vez do topo, e limpa o parâmetro do URL
  (teste `contas-scroll-editar.spec.ts`).
- **Hora no extrato**: cada movimento mostra, a seguir à data, a hora local da gravação
  (`Movimento.criado_em`, UTC) em HH:MM:SS (`formatarHoraUtc`, `movimento-hora`).
- **Investir/resgatar**: no modal «Atualizar carteira de investimento» (menu Ações →
  Investir / Reforçar), por baixo do campo «Montante a investir», um texto a verde
  (`disponivel-investir`, `.tom--positivo`) mostra o **valor líquido disponível para
  investir** (o saldo da conta, `Conta.valor`). Investir cria movimento com `origem_investimento = 1`
  (trigger `trg_movimento_investimento_reverter` reverte `valor_investido` ao apagar).

## Contas, espaços e partilha

- **Conta**: email + password (mínimo 8 caracteres, guardada com **scrypt**). O nome
  do dispositivo é **detetado** (`nomeDispositivo` em `app/utils/dispositivo.ts`: o modelo
  no Chrome do Android, senão iPhone, iPad, Mac, Windows, …; não se pergunta), fica
  associado à sessão e aparece em `/conta` (dispositivos com sessão iniciada, com opção
  de terminar cada um).
- **Criar conta em três passos** (`/entrar`, `registo-passo`; `server/lib/registo.ts`, API
  `server/api/conta/registar/*`): (1) nome, apelido e email → `POST .../codigo` envia um
  **código de 6 dígitos** (15 min; no máximo 3 por email por hora; 409 se o email já tiver
  conta) e devolve o `pedido` (token do registo); (2) `POST .../confirmar` (`pedido`,
  `codigo`; 5 tentativas erradas); (3) só então a password → `POST /api/conta/registar`
  (`pedido`, `password`, até 30 min depois) cria a conta e inicia a sessão. A conta não
  existe antes do passo 3; a tabela `registos_pendentes` guarda só hashes do pedido e do
  código, e o nome fica «Nome Apelido» na coluna `nome`. O passo a meio fica em
  `localStorage` (`pm.registo`, sem o código nem a password), porque ir ver o email pode
  fechar a app. **Depende do Resend**: sem `RESEND_API_KEY` ninguém recebe o código (fica
  no registo do servidor). Só em desenvolvimento (`import.meta.dev`) a resposta traz o
  `codigo`, para os testes (`registarConta` em `tests/e2e/ajudantes.ts`). Testes
  `registo.spec.ts` (unit) e `conta.spec.ts` (e2e).
- **Recuperar a password por email** (`/recuperar`, link «Esqueci-me da password»
  em `/entrar`, `esqueci-password`; `server/lib/recuperar.ts`, API
  `server/api/conta/recuperar/*`): `POST /api/conta/recuperar` gera um token de 32
  bytes (na tabela `recuperacoes_password` só o SHA-256; válido 30 min, um uso; só o
  mais recente funciona; no máximo 3 pedidos por conta por hora; limite por IP no
  grupo `recuperar`) e envia o link `<PM_URL_APP>/recuperar?token=…` pelo **Resend**
  (`server/lib/email.ts`: `RESEND_API_KEY`, remetente `PM_EMAIL_REMETENTE`; sem
  chave só fica no registo do servidor; os testes trocam o envio com
  `definirEnvioEmail`), na língua da app. A resposta é sempre a mesma, exista ou não
  a conta. `validar` diz se o link ainda serve (`recuperar-link-invalido`);
  `concluir` grava a nova password, tira a `password_temporaria` e **termina todas
  as sessões** da conta. A página abre sem sessão (middleware).
- **Nova password sem a atual, com sessão** (`/conta`, link «Não me lembro da password
  atual», `esqueci-password-atual`; `server/lib/codigo-password.ts`, API
  `server/api/conta/password-codigo/*`): para quem está sempre autenticado e já não se
  lembra da password. `POST /api/conta/password-codigo` envia para o email da conta
  (Resend, na língua da app) um **código de 6 dígitos** (tabela `codigos_password`, só o
  SHA-256; válido 15 min, um uso; só o mais recente funciona; no máximo 3 por hora —
  429). `POST .../confirmar` (`codigo`, `nova`) grava a nova password, tira a
  `password_temporaria` e termina as **outras** sessões (como mudar a password). Cada
  código aceita no máximo 5 tentativas erradas («Código errado.»; depois «inválido ou
  expirou»). Limite por IP no grupo `password` (prefixo `/api/conta/password`).
- **Sessão**: token aleatório num cookie **httpOnly + SameSite=Strict** (`pm_sessao`);
  o servidor guarda só o SHA-256. Mudar a password termina as outras sessões.
  Limite de tentativas em `/api/conta/entrar` e `/api/conta/registar` (desligado
  em desenvolvimento).
- **Espaço**: cada conta tem **um** espaço pessoal (é **dono**), criado no registo; já não
  se criam outros nem se muda o nome (os criados antes continuam acessíveis). Na
  interface não se diz «espaço» mas «dados». Todas as
  tabelas (contas, planos, gastos, rendimentos, desafios, movimentos, posições)
  pertencem ao espaço.
- **Papéis da conta (admin/user)**: coluna `utilizadores.papel` (`'admin'` ou
  `'user'`, por omissão `user`). O **primeiro admin** vem da variável de ambiente
  `PM_ADMIN_EMAILS` (emails separados por vírgulas): ao arrancar, o servidor promove
  essas contas e quem se registar com um desses emails já nasce admin. Os seguintes
  são nomeados na página `/admin` (tem de ficar sempre pelo menos um admin).
- **Página `/admin`** (`app/pages/admin.vue`, API `server/api/admin/*`,
  `server/lib/admin.ts`, protegida por `exigirAdmin`): número de contas, ativos em
  24 h / 30 dias, admins e espaços; sessões ativas por sistema (`sessoes.sistema`,
  detetado pelo user-agent: Android, iPhone/iPad, Windows, Mac, Linux) e por browser;
  lista de contas (email, nome, datas, sessões —
  sem dados financeiros); tornar/tirar admin; **repor password**: gera uma password
  temporária (12 caracteres, mostrada uma única vez ao admin), termina as sessões da
  pessoa e marca `password_temporaria`. Com ela, a pessoa só abre `/conta` (o
  middleware redireciona e o servidor recusa as rotas do espaço) até escolher uma
  password nova.
  **Ver contas** (`admin-ver-contas-botao`, ao lado de «Contas registadas»): abre o
  popup `AdminVerContas.vue` (`admin-ver-contas`, Teleport; fecha no ✕/Fechar, no
  fundo ou com Escape) com a tabela Nome | Apelido | Email de todas as contas. A BD só
  tem `nome`: o apelido é o que vem depois da primeira palavra (`separarNome` em
  `app/utils/nomes.ts`).
- **Partilha**: o dono convida um **email** (`/api/espacos/:id/convites`); quem entrar
  com esse email vê o convite em `/partilha` e aceita-o (passa a **membro**: lê e
  edita tudo). Um convite só serve para o email convidado. O dono pode remover
  membros; um membro pode sair. **Só o dono** pode apagar/zerar dados e importar ou
  restaurar backups.
- **Página Partilha** (`app/pages/partilha.vue`): convites recebidos (só se houver), pessoas
  com acesso (o dono remove; o membro tem **Deixar de partilhar**, `partilha-sair`) e, para
  o dono, convidar. A escolha dos dados (`#partilha-espaco`) só aparece com mais do que um
  espaço em `espacosVisiveis` (`app/utils/espacos.ts`: os próprios nunca usados ficam
  escondidos quando há partilhados); `rotuloEspaco` dá «Os meus dados»/«Dados de Ana»
  (`dono` em `GET /api/conta`). Testes `espacos.spec.ts` e `partilha.spec.ts`.
- **Espaço que abre ao entrar** (`espacoInicial` em `app/utils/espaco-inicial.ts`): o
  escolhido neste dispositivo (`localStorage`); senão, o último escolhido pela conta
  em qualquer dispositivo (`utilizadores.id_espaco_atual`, gravado por
  `POST /api/conta/espaco` em cada `mudarEspaco` e devolvido em `GET /api/conta` como
  `espacoAtual`); senão, um espaço partilhado se os próprios nunca foram usados
  (versão 0); senão, o pessoal. Dispositivos que já estavam num espaço partilhado
  gravam-no na conta ao arrancar.
- **Escritas**: `POST /api/espacos/:id/operacao` (`criar`, `atualizar`, `remover`,
  `investir`, `resgatar`, `transferencia`, `efetuar-transferencia`, `levantamento`, `transferir-acoes`, `anular-transferencia`,
  `apagar-mantendo-contas`, `apagar`). O servidor aplica-as com o código de
  `app/db/` (mesmos triggers), serializadas por espaço e gravadas com verificação de
  versão (`WHERE versao = $anterior`). Os erros das regras (ex.: «Saldo
  insuficiente») voltam como 400 com a mensagem.
- **Leituras / offline**: o browser descarrega `GET /api/espacos/:id/snapshot`
  (SQLite, cabeçalho `x-versao`) e guarda-o no OPFS. Ao arrancar abre a fotografia
  guardada (funciona sem internet) e, com internet, verifica `GET .../versao` a cada
  15 s e quando a app volta a ficar visível. **Sem internet a app é só de leitura**
  (o `cliente.ts` recusa escritas com a mensagem de só-leitura).
- **Relatório de Saldos Bancários (PDF)** (`/backup`, `gerarRelatorio` em
  `app/utils/relatorio.ts`): desenhado como um **painel** (`criarPdfPainel`) — banda de cabeçalho
  (título, data, n.º de contas), **cartões por moeda** (total = saldo + valor atual
  das carteiras de investimento, `totaisRelatorioPorMoeda`; saldo, valor atual e n.º de
  contas), tabela com bordas do **resumo por tipo de conta** (tipo, moeda, n.º,
  saldo) e cada conta num **cartão com borda** e faixa da cor do tipo (nome,
  subtipo · IBAN visível · moeda, saldo; nas de investimento também Carteira de
  Investimento, Valor Atual da Carteira, variação e total). Secções continuam na
  página seguinte com «(continuação)»; rodapé com «Página X de Y». Valores com
  `formatarValorRelatorio` («1 234,56 EUR»), textos por `textoPdf`.
- **Backups**: o servidor guarda automaticamente uma cópia por espaço no máximo a
  cada 10 minutos (as 10 mais recentes, `espacos_backups`). Descarregar o backup é a
  fotografia atual.
- **Dados antigos**: no primeiro login, se o browser tiver a base do tempo em que os
  dados viviam só no dispositivo (`pm.db`, possivelmente protegida com PIN v2/v3) e
  o espaço estiver vazio, `/entrar` oferece a importação (pede o PIN antigo).
  Depois fica arquivada em `pm.legado-importado.db`.
- **Mensagens (Messenger interno)** (`/mensagens`, `app/pages/mensagens.vue`;
  `server/lib/mensagens.ts`, API `server/api/mensagens/*`, tabela Postgres
  `mensagens`; pertencem às **contas**, não aos espaços): conversas a dois. Um **admin**
  escreve a qualquer conta — a uma, a várias ou a todas («Nova mensagem»,
  `ModalNovaMensagem.vue`, `mensagem-nova`) —; um **user** só escreve a **admins** e a
  **quem partilha os dados com ele** (dono e membros de um mesmo espaço, `PARTILHAM_COM`
  em `server/lib/partilha.ts`; também entre dois convidados). O servidor recusa o resto
  com 403 e não revela que contas existem; um user só vê o email de quem partilha os
  dados com ele. Esses contactos (`contacto.partilha`, «Partilham os mesmos dados»,
  `conversa-partilha`) aparecem sempre na lista, também a um admin; se a partilha
  acabar, a conversa fica só de leitura e, sem mensagens, desaparece. O user vê um contacto por admin, com o título **«Admin - Nome Apelido»**
  (`nomeContacto` em `app/utils/mensagens.ts`, `conversa-titulo`); com um só contacto a
  conversa abre sozinha. Um envio a várias pessoas grava uma mensagem por destinatário,
  ligadas por `id_difusao`: quem recebe só vê a sua conversa. Se o admin deixar de o
  ser, a conversa fica só de leitura.
  **Apagar** (`ModalApagarMensagem.vue`, botão «⋯» `mensagem-opcoes`): **para mim**
  (`apagar-mim`, qualquer mensagem; `oculta_remetente`/`oculta_destinatario`; escondida
  pelos dois, sai da BD), **para todos** (`apagar-todos`, só quem enviou; o texto fica
  NULL e os dois veem «Mensagem apagada») e, num envio a várias pessoas, **nas N
  conversas** (`apagar-difusao`). O texto (máx. 2000 caracteres) é guardado
  **cifrado** como os espaços (contexto `contextoMensagem`, recifrado por
  `cifrarDadosPendentes`). Um user envia no máximo 20 mensagens por minuto (429).
  **Por ler**: badge no ícone da barra superior (`topo-mensagens-badge`) e na entrada
  Mensagens do menu (`menu-mensagens`), por `useMensagensPorLer` (15 s, só no `NavApp`);
  a página atualiza a cada 5 s, com a app à vista. Só marca como lidas as que
  apareceram na conversa aberta («Vista»). Precisa de internet (não vai para o OPFS).
  Testes `mensagens.spec.ts` (unit e e2e).
- **Mensagens de voz** (`GravadorVoz.vue` + `useGravador`, na conversa e em «Nova
  mensagem»; `MensagemVoz.vue` toca uma de cada vez): sem texto escrito, o botão de
  enviar é o do microfone (`voz-gravar`); a gravar, Apagar (`voz-cancelar`) e Enviar
  (`voz-enviar`), no máximo 2 min / 3 MB; se o envio falhar, a gravação não se perde.
  `POST /api/mensagens/voz?para=…&duracao=…` recebe o som em bruto (limite próprio em
  `server/middleware/tamanho.ts`); o tipo é visto pelos bytes (`tipoDeAudio` em
  `server/lib/audio.ts`: MP4, WebM ou Ogg), nunca pelo cliente. Tabela
  `mensagens_audio` (cifrada, contexto `contextoAudio`): **um som por envio**, partilhado
  pelas cópias (`mensagens.id_audio`; `texto` fica vazio) e apagado quando mais nenhuma
  mensagem o usa (`limparAudio`). Um user pode ter no máximo 50 MB guardados (409).
  `GET /api/mensagens/audio/<id da mensagem>` responde por partes (`Range`, exigido
  pelo Safari) só a quem vê a mensagem. A duração vem da BD (o WebM não a traz). A
  `Permissions-Policy` autoriza o microfone à própria app.
- **Chamadas de voz** (`server/lib/chamadas.ts`, API `server/api/chamadas/*`;
  `useChamada`, `chamadas.client.ts`, `ChamadaVoz.vue` em `app.vue`; botão
  `chamada-ligar` no topo da conversa): as regras das mensagens (admin → qualquer conta;
  user → só admins e quem partilha os dados com ele, no máximo 6 por minuto). O som vai **direto entre os browsers**
  (WebRTC), nunca pelo servidor nem gravado; o servidor avisa e passa os sinais por
  **SSE** (`GET /api/chamadas/eventos?cliente=<id do separador>`, aberto sempre que há
  sessão). Chamadas e canais vivem **em memória** (um só servidor); se reiniciar a meio,
  o som continua. Toca em todos os dispositivos da conta, 45 s, e fica com o primeiro que
  atende. Quem liga faz sempre a oferta e insiste a cada 6 s se o som cair; ao fim de
  30 s sem som os dois desistem (`sem-ligacao` ou, se já falavam, `caiu`). Desligar segue
  também pela ligação direta (canal de dados `fim`), para funcionar com o servidor em baixo. A tocar é um cartão ao centro; em curso é
  uma barra em baixo (`--altura-chamada` reserva-lhe o espaço), que se mantém ao mudar de
  página. Ao terminar fica na conversa (`mensagens.chamada_ms`, 0 = não atendida; só as
  perdidas ficam por ler). Com a app fechada avisa por push (`chamada-<id>`, TTL 40 s) e,
  ao abri-la, ainda toca. **Toque** (`app/utils/toque.ts`): som guardado no código
  (notas convertidas num WAV em memória, `criarWav`, CSP `media-src blob:`; uma página web
  não acede ao toque do telemóvel), num só `<audio>` autorizado no primeiro gesto
  (`prepararToque`; o telemóvel só aceita assim) e com o volume de multimédia; se o browser ainda o bloquear, o cartão
  mostra `chamada-sem-som` e qualquer toque no ecrã liga-o. No iPhone toca mesmo com o
  interruptor em silêncio (`navigator.audioSession`, `modoToque` em `app/utils/microfone.ts`,
  que passa a `play-and-record` com o microfone aberto). **Voz**
  (`app/utils/altifalante.ts`): um só `<audio>` na página, autorizado no toque em
  Ligar/Atender (o telemóvel recusa um criado depois) e retomado se o sistema o pausar; se
  ainda assim for bloqueado, a barra mostra `chamada-sem-voz` e qualquer toque liga-o. **STUN** da Google por omissão; **TURN** opcional
  (`PM_TURN_URLS`, `PM_TURN_UTILIZADOR`, `PM_TURN_PASSWORD`), sem o qual falham as
  chamadas entre redes que não se deixam ligar (comum em dados móveis). Testes
  `chamadas.spec.ts` (unit e e2e; no e2e liga sempre o admin, por ser uma conta partilhada).
- **Notificações push** (`server/lib/notificacoes.ts`, pacote `web-push`; API
  `server/api/notificacoes/*`; `useNotificacoes`, `notificacoes.client.ts`,
  `public/push-sw.js` carregado pelo service worker com `workbox.importScripts`): avisam
  de uma mensagem nova com a app fechada. O aviso diz **só quem escreveu**, nunca o
  texto, na língua do dispositivo; tocar nele abre a conversa e abrir a conversa
  fecha-o. O de uma **chamada** toca
  sem parar: o service worker volta a mostrá-lo a cada 4 s (`tocar` em `push-sw.js`) até ser
  atendida, recusada, afastada ou terminar (`GET /api/chamadas/:id/estado`), e o servidor
  reenvia-o a cada 5 s (no iPhone, sem `renotify`, só esses fazem som). Tem os botões
  **Recusar** (sem abrir a app) e **Atender** (abre a app e atende logo: o pedido passa pela
  cache `pm-chamada`, `atenderSePedido`, nunca pelo endereço); o iPhone não mostra botões.
  Uma PWA não pode abrir sozinha o ecrã da chamada com a app fechada. Teste
  `push-sw.spec.ts`. O cartão da Conta tem
  **Testar aviso** (`notificacoes-testar`, `POST /api/notificacoes/testar`, só para este
  dispositivo e com o erro à vista) e **Ouvir o toque** (`toque-ouvir`). Ligam-se por dispositivo: faixa no topo de `/mensagens`
  (`notificacoes-faixa`, dispensável) e cartão em `/conta` (`notificacoes-cartao`),
  ambos `NotificacoesPush.vue`. No iPhone/iPad só com a app instalada no ecrã principal.
  Tabela `subscricoes_push`, uma por **sessão** e apagada com ela; só se aceitam
  endereços dos serviços dos browsers (`SERVICOS_PUSH`, senão o servidor chamaria
  qualquer endereço); 404/410 apaga a subscrição. As chaves VAPID são geradas na
  primeira utilização e guardadas cifradas em `config_servidor` (não há variável de
  ambiente). O envio não atrasa nem falha a mensagem; os testes trocam-no com
  `definirEnvioPush`. Não há service worker em desenvolvimento, por isso só se
  experimentam com `npm run build && npm run preview`.
- **App Android** (`android/`, Java sem Capacitor; ver `android/README.md`): a app web num
  WebView (`MainActivity`) mais a ponte `PMNativo` (`app/utils/nativo.ts`; eventos `pm-nativo`).
  Os avisos vêm pelo **Firebase** (`server/lib/avisos-nativos.ts`, `PM_FIREBASE_CONTA`; registo
  em `dispositivos_nativos`, um por sessão, `POST /api/notificacoes/ativar-nativo`). Uma chamada
  toca com o som do telemóvel e abre o ecrã inteiro (`Chamadas`, `ChamadaActivity`), também
  bloqueado; vai **um só** aviso `chamada` e um `fim` (`calarChamada`) ao ser atendida ou
  terminar. Atender passa o id por `pedidoAtender` (nunca pelo endereço). Com o telemóvel
  bloqueado fala-se num ecrã próprio, **por cima da app**, para os dados não ficarem à vista.
  `EmChamadaService` mantém o microfone em segundo plano. Os PDF passam por `ficheiro` (o WebView
  não descarrega nem imprime). Só a própria app abre no WebView. O nome de quem liga passa
  pela Google, sem o texto das mensagens. CI: `.github/workflows/android.yml`.
- **Instalar** (`/instalar`, sem sessão; botão `botao-instalar` na Informação): um cartão por
  dispositivo (`instalar-android|iphone|computador`), o que está a ser usado primeiro
  (`plataformaDeInstalacao`). O link do APK só aparece com `PM_APK_URL` no build.
- **Encriptação em repouso** (`server/lib/cifra-dados.ts`): os dados dos espaços
  (`espacos.dados`) e os backups (`espacos_backups.dados`) são guardados no
  Postgres cifrados com **AES-256-GCM** (formato `PMC1` + impressão da chave + IV +
  tag; o id do espaço é AAD). A chave vem de `PM_CHAVE_DADOS` (64 hex,
  `openssl rand -hex 32`) e **nunca** vai para a base de dados: quem só tiver acesso
  ao Postgres/Neon vê bytes cifrados. `carregar`/`gravar`/restaurar em
  `server/lib/espaco.ts` decifram/cifram; ao arrancar, `cifrarDadosPendentes`
  (`server/lib/bd.ts`) cifra o que estiver em claro ou com uma chave anterior
  (`PM_CHAVES_DADOS_ANTERIORES`, para trocar de chave) sem mudar a versão. Sem chave
  (desenvolvimento/testes) grava em claro; dados em claro continuam a ler-se.
  Perder a chave = perder os dados (guardar uma cópia fora do servidor).
- **Privacidade**: o servidor (com a chave) vê os dados financeiros em claro
  (necessário para a partilha e para os ter em qualquer dispositivo); a base de
  dados não. Não guarda IPs. A fotografia no
  browser não é cifrada; terminar sessão apaga-a.
- **CSP/hardening** (`nuxt.config.ts` → `nitro.routeRules`): CSP estrita onde dá
  (`object-src none`, `frame-ancestors none`, `connect-src 'self'`), mantendo o
  que o Nuxt 4 (importmap inline) e o sql.js (WASM) exigem (`script-src
  'unsafe-inline' 'wasm-unsafe-eval'`) e `frame-src 'self' blob:` (imprimir PDF). O `v-html` é usado **só** em strings i18n
  estáticas.

## Commands

- `npm run dev` / `npm run build` / `npm run preview`
- `npm run icons` - regenera os ícones PWA
- `npm run guia:imagens` - regenera as capturas do guia da Informação (`public/guia/`;
  usa o servidor de desenvolvimento; com outro Chromium, `PM_CHROMIUM=<caminho>`)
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

- Servidor: cada espaço é um ficheiro SQLite (`espacos.dados`, BYTEA) aberto com o
  sql.js e mantido em cache em memória enquanto a `versao` não mudar.
  `garantirSchemaSync` aplica as migrações ao abrir.
- O schema (tabelas + triggers + índices) está em `db/schema.sql`. **Não há migration
  tooling**: altera o schema diretamente, acrescenta a migração em `migracoes.ts` e
  mantém os testes unitários (sql.js em Node) em `tests/unit/` alinhados.
- Regras de negócio implementadas por triggers (não no código): conversão de
  percentagens, débito/crédito e reversão de saldos, recusa de saldo insuficiente.
- `ContextoBD.transacao` (sql.js) é reentrante: dentro de outra transação usa um
  `SAVEPOINT`, e desfazer a interior não desfaz a exterior.
- Browser: o `OpfsStorage` (`app/db/storage.ts`) corre as operações **em fila** e
  grava de forma **atómica** (`<nome>.tmp` + marca `<nome>.tmp.ok`).
- Build: o servidor é gerado num só ficheiro (`nitro.inlineDynamicImports`): com
  chunks, o Nitro 2.13 deixava de servir os ficheiros estáticos. O WASM do sql.js é
  incluído no `.output` (`externals.traceInclude`).

## PWA

- `<link rel="manifest">` é injetado **apenas** pelo `<VitePwaManifest />`
  (`app/app.vue`); remover esse componente deixa de emitir o manifest.
- `ssr: false` + `nitro.prerender.routes: ['/']` pré-renderiza o `index.html` (app
  shell) para o service worker o precachear; `workbox.navigateFallback` serve-o nas
  navegações offline. O `sql-wasm.wasm` também é precacheado (`globPatterns` inclui
  `wasm`).
- Service worker registado automaticamente (`registerType: 'prompt'` + `client.
  periodicSyncForUpdates: 60`); quando há uma versão nova (`$pwa.needRefresh` ou
  `/api/versao` diferente da do build), a app mostra um **modal** ao centro, por cima
  de tudo (`AtualizacaoDisponivel.vue`, z-index acima da barra superior e dos outros
  modais), com **Atualizar** ou **Adiar** (sem Fechar). Adiar esconde-o 5 minutos
  (`localStorage` `pm.atualizacao.adiadaAte`, também após recarregar) e depois volta.
  Não recarrega sozinha — evita o telemóvel ficar preso em cache. O componente
  está no `app.vue` (fora do layout, também em `/entrar`), verifica `/api/versao`
  ao abrir, a cada 60 s e sempre que a app volta ao ecrã (`visibilitychange`,
  `focus`, `online`; nesse momento também pede `registration.update()` ao SW).
  `/api/versao` responde com `Cache-Control: no-store`; as outras respostas
  (index.html, `sw.js`, rotas) levam `Cache-Control: no-cache` (o browser revalida
  sempre) e só `/_nuxt/**` tem cache longa (`immutable`) — `nitro.routeRules`.
  «Atualizar» também pede a página com `cache: 'reload'` antes de recarregar. `sw.js` +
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
