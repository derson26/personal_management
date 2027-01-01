<script setup lang="ts">
import { LINGUAS, type ChaveMensagem, type Lingua } from '~/i18n'
import type { Gasto, Lembrete, LembreteGasto, LembreteRendimento, Plano, TransferenciaPendente } from '~/types/dominio'
import type { NomeIcone } from '~/components/Icone.vue'
import { contarLembretes } from '~/utils/lembretes'

type Seccao = { rotulo: ChaveMensagem; to: string; icone: NomeIcone }

const { t, lingua, definirLingua } = useI18n()
const route = useRoute()

// Submenu "Finanças": cada secção abre o Ver e, ao lado, tem o atalho
// «+ Inserir» (os Desafios veem-se e inserem-se na mesma página; a Poupança é só para ver).
type SeccaoDados = Seccao & { inserir?: string; lembrete?: string; pendente?: string }
const seccoes: SeccaoDados[] = [
  { rotulo: 'nav.plano', to: '/planos', inserir: '/planos/inserir', icone: 'calendario' },
  { rotulo: 'nav.contas', to: '/contas', inserir: '/contas/inserir', pendente: '/contas/pendentes', icone: 'banco' },
  { rotulo: 'nav.rendimentos', to: '/rendimentos', inserir: '/rendimentos/inserir', lembrete: '/rendimentos/lembretes', icone: 'rendimento' },
  { rotulo: 'nav.gastos', to: '/gastos', inserir: '/gastos/inserir', lembrete: '/gastos/lembretes', pendente: '/gastos/pendentes', icone: 'gasto' },
  { rotulo: 'nav.poupanca', to: '/poupanca', icone: 'poupanca' },
  { rotulo: 'nav.cambios', to: '/cambios', inserir: '/cambios/inserir', icone: 'cambio' },
  { rotulo: 'nav.desafios', to: '/desafios', icone: 'alvo' },
]

/** Ativa a secção (Ver) só fora do Inserir/Lembrete/Pendente dela; esses botões ficam ativos nas suas páginas. */
function verAtivo(s: SeccaoDados): boolean {
  return estaAtiva(s.to) && ![s.inserir, s.lembrete, s.pendente].some((to) => to && estaAtiva(to))
}

// Submenu "Conta".
const seguranca: Seccao[] = [
  { rotulo: 'nav.partilha', to: '/partilha', icone: 'pessoas' },
  { rotulo: 'nav.backup', to: '/backup', icone: 'guardar' },
  { rotulo: 'nav.conta', to: '/conta', icone: 'utilizador' },
]

const { conta, ehAdmin, sair: terminarSessao } = useConta()
/** Sem sessão, o menu mostra só o idioma e a Informação. */
const comSessao = computed(() => !!conta.value)
/** «Conta Ana»: o nome de quem tem a sessão (ou o email, nas contas sem nome). */
const nomeConta = computed(() => conta.value?.utilizador.nome || conta.value?.utilizador.email || '')

/**
 * Badges dos botões «Lembrete» (Finanças › Rendimentos e Gastos): lembretes dos planos
 * Ativos (um por moeda) — a verde os que já passaram da data, a vermelho os que
 * ainda não (hoje incluído). O dia é relido ao abrir o menu (a app pode ficar aberta
 * de um dia para o outro).
 */
const { data: lembretesGasto } = useDados<LembreteGasto>('lembretes-gasto')
const { data: lembretesRendimento } = useDados<LembreteRendimento>('lembretes-rendimento')
const { data: planosNav } = useDados<Plano>('planos')
const hoje = ref(dataHoje())
const lembretesPorSeccao = computed(() => {
  const ativos = new Set((planosNav.value ?? []).filter((p) => p.estado === 'Ativo').map((p) => p.id_plano))
  const contar = (lista: Lembrete[] | null) =>
    contarLembretes(
      comSessao.value ? (lista ?? []).filter((l) => ativos.has(`${l.mes_ano}|${l.sigla_da_moeda}`)) : [],
      hoje.value,
    )
  return { '/rendimentos': contar(lembretesRendimento.value), '/gastos': contar(lembretesGasto.value) }
})
const numeroLembretes = computed(() =>
  Object.values(lembretesPorSeccao.value).reduce((soma, l) => soma + l.passados + l.porVir, 0),
)
const badgesLembrete = computed<Record<string, { id: string; n: number; rotulo: string }[]>>(() =>
  Object.fromEntries(
    Object.entries(lembretesPorSeccao.value).map(([seccao, { passados, porVir }]) => [
      seccao,
      [
        { id: 'passados', n: passados, rotulo: t('nav.lembretesPassados', { n: passados }) },
        { id: 'por-vir', n: porVir, rotulo: t('nav.lembretesPorVir', { n: porVir }) },
      ].filter((b) => b.n > 0),
    ]),
  ),
)
/** `data-testid` do botão «Lembrete» de cada secção. */
function idLembrete(seccao: SeccaoDados): string {
  return seccao.to === '/gastos' ? 'menu-lembrete' : `menu-lembrete-${seccao.to.slice(1)}`
}

/**
 * Pendentes por secção (botão «Pendente», só visível quando há): transferências nas
 * Contas e gastos nos Gastos, de todos os planos e moedas.
 */
const { data: transferenciasPendentes } = useDados<TransferenciaPendente>('transferencias-pendentes')
const { data: gastosPendentes } = useDados<Gasto>('gastos', { estado: 'Pendente' })
const pendentes = computed<Record<string, { n: number; rotulo: string }>>(() => {
  const transferencias = comSessao.value ? (transferenciasPendentes.value ?? []).length : 0
  const gastos = comSessao.value ? (gastosPendentes.value ?? []).length : 0
  return {
    '/contas': { n: transferencias, rotulo: t('nav.transferenciasPendentes', { n: transferencias }) },
    '/gastos': { n: gastos, rotulo: t('nav.gastosPendentes', { n: gastos }) },
  }
})

/** Badge do Finanças: lembretes + pendentes; o `title` diz o que são. */
const avisos = computed(() => {
  const lista = [
    { n: numeroLembretes.value, rotulo: t('nav.lembretesPendentes', { n: numeroLembretes.value }) },
    ...Object.values(pendentes.value),
  ].filter((a) => a.n > 0)
  return { n: lista.reduce((soma, a) => soma + a.n, 0), titulo: lista.map((a) => a.rotulo).join(' · ') }
})

/** Mensagens por ler (botão da barra superior e entrada do menu). */
const { naoLidas } = useMensagensPorLer()
const rotuloMensagens = computed(() =>
  [t('nav.mensagens'), naoLidas.value ? t('nav.mensagensPorLer', { n: naoLidas.value }) : ''].filter(Boolean).join(': '),
)

const aberto = ref(false)
watch(aberto, () => {
  hoje.value = dataHoje()
  // O menu abre sempre no principal.
  submenu.value = ''
})
const topoRef = ref<HTMLElement | null>(null)

/**
 * Submenu à vista (Idioma, Finanças ou Conta; '' = o menu principal). Ao entrar num
 * submenu, ele toma o lugar do menu principal no mesmo painel; «Voltar» repõe-no.
 */
type Submenu = 'lingua' | 'seccoes' | 'seguranca'
const SUBMENUS: Record<Submenu, { rotulo: ChaveMensagem; icone: NomeIcone }> = {
  lingua: { rotulo: 'nav.lingua', icone: 'globo' },
  seccoes: { rotulo: 'nav.financas', icone: 'pasta' },
  seguranca: { rotulo: 'nav.seguranca', icone: 'cadeado' },
}
const submenu = ref<Submenu | ''>('')
const menuGlobal = useMenuAberto('nav', () => (submenu.value = ''))
const menuRef = ref<HTMLElement | null>(null)
const voltarRef = ref<HTMLElement | null>(null)
const botoes: Record<Submenu, HTMLElement | null> = { lingua: null, seccoes: null, seguranca: null }
/** Altura do menu principal: o submenu fica pelo menos com a mesma, para o painel não encolher. */
const alturaMenu = ref(0)

async function entrar(nome: Submenu) {
  alturaMenu.value = menuRef.value?.offsetHeight ?? 0
  submenu.value = nome
  menuGlobal.abrir(nome)
  await nextTick()
  menuRef.value?.scrollTo(0, 0)
  voltarRef.value?.focus({ preventScroll: true })
}

/** Volta ao menu principal, com o foco no botão do submenu de onde se veio. */
async function voltar() {
  const anterior = submenu.value
  submenu.value = ''
  menuGlobal.abrir('')
  await nextTick()
  menuRef.value?.scrollTo(0, 0)
  if (anterior) botoes[anterior]?.focus({ preventScroll: true })
}

function fecharTudo() {
  aberto.value = false
  submenu.value = ''
}

// Com o menu aberto, a página por trás fica escurecida (foco no menu). Sem
// `useBloquearScroll`: o `overflow: hidden` no body cortava o menu (absoluto) à
// altura do conteúdo; o menu tem `overscroll-behavior: contain`.
function aoTeclar(evento: KeyboardEvent) {
  if (evento.key === 'Escape' && aberto.value) fecharTudo()
}

// Fechar o painel sempre que muda de página.
watch(() => route.fullPath, fecharTudo)

// Fechar ao clicar fora do cabeçalho. Pelo caminho do evento (e não com `contains`): ao
// entrar num submenu, o botão clicado já saiu da página quando o clique chega aqui.
function aoClicarFora(evento: MouseEvent) {
  if (aberto.value && topoRef.value && !evento.composedPath().includes(topoRef.value)) {
    fecharTudo()
  }
}

onMounted(() => {
  document.addEventListener('click', aoClicarFora)
  document.addEventListener('keydown', aoTeclar)
})

onUnmounted(() => {
  document.removeEventListener('click', aoClicarFora)
  document.removeEventListener('keydown', aoTeclar)
})

function estaAtiva(to: string): boolean {
  return to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`)
}

/** Recarrega a app (as PWAs não têm botão nativo de refresh). */
function atualizar() {
  window.location.reload()
}

async function sair() {
  fecharTudo()
  await terminarSessao()
  await navigateTo('/entrar')
}

function escolherLingua(nova: Lingua) {
  definirLingua(nova)
  void voltar()
}
</script>

<template>
  <header ref="topoRef" class="topo">
    <div class="topo__linha">
      <NuxtLink :to="comSessao ? '/' : '/informacao'" class="topo__marca">
        <strong>{{ t('marca.nome') }}</strong>
        <span>{{ t('marca.tagline') }}</span>
      </NuxtLink>

      <NuxtLink
        v-if="comSessao"
        to="/mensagens"
        class="topo__mensagens"
        :class="{ 'topo__mensagens--ativo': estaAtiva('/mensagens') }"
        :aria-label="rotuloMensagens"
        :title="rotuloMensagens"
        data-testid="topo-mensagens"
      >
        <Icone nome="mensagem" />
        <span v-if="naoLidas" class="menu__badge" data-testid="topo-mensagens-badge">{{ naoLidas > 99 ? '99+' : naoLidas }}</span>
      </NuxtLink>

      <button
        class="topo__botao"
        type="button"
        aria-controls="menu-principal"
        :aria-expanded="aberto"
        @click="aberto = !aberto"
      >
        <Icone :nome="aberto ? 'fechar' : 'menu'" />
        <span>{{ t('nav.menu') }}</span>
      </button>

      <nav
        id="menu-principal"
        ref="menuRef"
        class="menu"
        :class="{ 'menu--aberto': aberto }"
        :style="submenu && alturaMenu ? { minHeight: `min(${alturaMenu}px, calc(100vh - var(--altura-topo)))` } : undefined"
        :aria-label="t('nav.menu')"
      >
        <!-- Dentro de um submenu: ocupa o painel todo, com o título e, à direita, «Voltar». -->
        <template v-if="submenu">
        <div class="menu__titulo-submenu" data-testid="menu-submenu-titulo">
          <Icone :nome="SUBMENUS[submenu].icone" />
          <strong>{{ t(SUBMENUS[submenu].rotulo) }}</strong>
          <button
            ref="voltarRef"
            class="btn btn--pequeno menu__voltar"
            type="button"
            :aria-label="t('nav.voltarMenu')"
            data-testid="menu-voltar"
            @click="voltar"
          >
            <Icone nome="seta" />
            <span>{{ t('comum.voltar') }}</span>
          </button>
        </div>

        <div v-if="submenu === 'lingua'" class="menu__submenu">
          <button
            v-for="opcao in LINGUAS"
            :key="opcao.codigo"
            class="menu__link menu__link--botao"
            :class="{ 'menu__link--ativo': opcao.codigo === lingua }"
            type="button"
            @click="escolherLingua(opcao.codigo)"
          >
            <span aria-hidden="true">{{ opcao.bandeira }}</span>
            <span>{{ opcao.nome }}</span>
          </button>
        </div>

        <div v-else-if="submenu === 'seccoes'" class="menu__submenu menu__submenu--seccoes" data-testid="menu-seccoes">
          <template v-for="(seccao, indice) in seccoes" :key="seccao.to">
          <div class="menu__seccao">
            <NuxtLink
              :to="seccao.to"
              class="menu__link"
              :class="{ 'menu__link--ativo': verAtivo(seccao) }"
              @click="fecharTudo"
            >
              <Icone :nome="seccao.icone" />
              <span>{{ t(seccao.rotulo) }}</span>
            </NuxtLink>
            <!-- Botão «Ver» (o nome também abre o Ver; o botão torna-o evidente). -->
            <NuxtLink
              :to="seccao.to"
              class="menu__inserir menu__ver"
              :class="{ 'menu__inserir--ativo': verAtivo(seccao) }"
              :aria-label="`${t('nav.ver')}: ${t(seccao.rotulo)}`"
              data-testid="menu-ver"
              @click="fecharTudo"
            >
              <Icone nome="olho" />
              <span>{{ t('nav.ver') }}</span>
            </NuxtLink>
            <NuxtLink
              v-if="seccao.inserir"
              :to="seccao.inserir"
              class="menu__inserir"
              :class="{ 'menu__inserir--ativo': estaAtiva(seccao.inserir) }"
              :aria-label="`${t('nav.inserir')}: ${t(seccao.rotulo)}`"
              @click="fecharTudo"
            >
              <Icone nome="mais" />
              <span>{{ t('nav.inserir') }}</span>
            </NuxtLink>
            <!-- Sem Inserir (Poupança e Desafios): espaço vazio para os botões ficarem alinhados. -->
            <span v-else class="menu__inserir menu__inserir--vazio" aria-hidden="true">
              <Icone nome="mais" />
              <span>{{ t('nav.inserir') }}</span>
            </span>
          </div>
          <!-- Rendimentos e Gastos: o terceiro botão, «Lembrete» (com os lembretes do plano ativo:
               passados a verde, por vir a vermelho), numa linha própria por baixo de Ver / Inserir. -->
          <div v-if="seccao.lembrete" class="menu__seccao-extra">
            <NuxtLink
              :to="seccao.lembrete"
              class="menu__inserir menu__lembrete"
              :class="{ 'menu__inserir--ativo': estaAtiva(seccao.lembrete) }"
              :aria-label="[`${t('nav.lembrete')}: ${t(seccao.rotulo)}`, ...(badgesLembrete[seccao.to] ?? []).map((b) => b.rotulo)].join(' · ')"
              :data-testid="idLembrete(seccao)"
              @click="fecharTudo"
            >
              <Icone nome="sino" />
              <span>{{ t('nav.lembrete') }}</span>
              <span
                v-for="badge in badgesLembrete[seccao.to]"
                :key="badge.id"
                class="menu__badge"
                :class="{ 'menu__badge--passados': badge.id === 'passados' }"
                :title="badge.rotulo"
                :data-testid="`${idLembrete(seccao)}-badge-${badge.id}`"
              >{{ badge.n }}</span>
            </NuxtLink>
          </div>
          <!-- Contas e Gastos: «Pendente», só enquanto houver transferências/gastos pendentes. -->
          <div v-if="seccao.pendente && pendentes[seccao.to]?.n" class="menu__seccao-extra">
            <NuxtLink
              :to="seccao.pendente"
              class="menu__inserir menu__pendente"
              :class="{ 'menu__inserir--ativo': estaAtiva(seccao.pendente) }"
              :aria-label="`${t('nav.pendente')}: ${pendentes[seccao.to]!.rotulo}`"
              :data-testid="`menu-pendente-${seccao.to.slice(1)}`"
              @click="fecharTudo"
            >
              <Icone nome="relogio" />
              <span>{{ t('nav.pendente') }}</span>
              <span class="menu__badge" :data-testid="`menu-pendente-${seccao.to.slice(1)}-badge`">{{ pendentes[seccao.to]!.n }}</span>
            </NuxtLink>
          </div>
          <!-- Risco entre as secções (não depois da última). -->
          <div v-if="indice < seccoes.length - 1" class="menu__risco" aria-hidden="true" />
          </template>
        </div>

        <div v-else-if="submenu === 'seguranca'" class="menu__submenu">
          <NuxtLink
            v-for="seccao in seguranca"
            :key="seccao.to"
            :to="seccao.to"
            class="menu__link"
            :class="{ 'menu__link--ativo': estaAtiva(seccao.to) }"
            @click="fecharTudo"
          >
            <Icone :nome="seccao.icone" />
            <span>{{ t(seccao.rotulo) }}</span>
          </NuxtLink>
          <NuxtLink
            v-if="ehAdmin"
            to="/admin"
            class="menu__link"
            :class="{ 'menu__link--ativo': estaAtiva('/admin') }"
            @click="fecharTudo"
          >
            <Icone nome="escudo" />
            <span>{{ t('nav.admin') }}</span>
          </NuxtLink>
        </div>
        </template>

        <!-- Menu principal -->
        <template v-else>
        <!-- Idioma (submenu) -->
        <button
          :ref="(el) => (botoes.lingua = el as HTMLElement | null)"
          class="menu__link menu__link--botao"
          type="button"
          @click="entrar('lingua')"
        >
          <Icone nome="globo" />
          <span>{{ t('nav.lingua') }}</span>
          <Icone nome="avancar" class="menu__seta" />
        </button>

        <template v-if="comSessao">
        <!-- Painel -->
        <NuxtLink
          to="/"
          class="menu__link"
          :class="{ 'menu__link--ativo': estaAtiva('/') }"
          @click="fecharTudo"
        >
          <Icone nome="grafico" />
          <span>{{ t('nav.painel') }}</span>
        </NuxtLink>

        <!-- Finanças (submenu): as secções, cada uma com os botões «Ver» e «+ Inserir». -->
        <button
          :ref="(el) => (botoes.seccoes = el as HTMLElement | null)"
          class="menu__link menu__link--botao"
          type="button"
          data-testid="menu-ver-inserir"
          @click="entrar('seccoes')"
        >
          <Icone nome="pasta" />
          <span>{{ t('nav.financas') }}</span>
          <span
            v-if="avisos.n"
            class="menu__badge"
            :title="avisos.titulo"
            data-testid="menu-financas-badge"
          >{{ avisos.n }}</span>
          <Icone nome="avancar" class="menu__seta" />
        </button>

        <!-- Mensagens -->
        <NuxtLink
          to="/mensagens"
          class="menu__link"
          :class="{ 'menu__link--ativo': estaAtiva('/mensagens') }"
          :aria-label="rotuloMensagens"
          data-testid="menu-mensagens"
          @click="fecharTudo"
        >
          <Icone nome="mensagem" />
          <span>{{ t('nav.mensagens') }}</span>
          <span v-if="naoLidas" class="menu__badge">{{ naoLidas > 99 ? '99+' : naoLidas }}</span>
        </NuxtLink>

        <!-- Segurança (submenu) -->
        <button
          :ref="(el) => (botoes.seguranca = el as HTMLElement | null)"
          class="menu__link menu__link--botao"
          type="button"
          @click="entrar('seguranca')"
        >
          <Icone nome="cadeado" />
          <span>{{ t('nav.seguranca') }}</span>
          <span v-if="nomeConta" class="menu__nome" data-testid="menu-conta-nome">{{ nomeConta }}</span>
          <Icone nome="avancar" class="menu__seta" />
        </button>

        <!-- Atualizar -->
        <button class="menu__link menu__link--botao" type="button" @click="atualizar">
          <Icone nome="atualizar" />
          <span>{{ t('nav.atualizar') }}</span>
        </button>
        </template>

        <!-- Informação -->
        <NuxtLink
          to="/informacao"
          class="menu__link"
          :class="{ 'menu__link--ativo': estaAtiva('/informacao') }"
          @click="fecharTudo"
        >
          <Icone nome="informacao" />
          <span>{{ t('nav.informacao') }}</span>
        </NuxtLink>

        <!-- Terminar sessão (sempre a última entrada) -->
        <button
          v-if="comSessao"
          class="menu__link menu__link--botao"
          type="button"
          data-testid="menu-sair"
          @click="sair"
        >
          <Icone nome="sair" />
          <span>{{ t('nav.sair') }}</span>
        </button>
        </template>
      </nav>
    </div>
  </header>
  <!-- Fundo escuro por trás do menu aberto: irmão do cabeçalho (no mesmo contexto
       de empilhamento), para ficar por baixo da barra superior e do menu. -->
  <Transition name="menu-escuro">
    <div v-if="aberto" class="menu-escuro" data-testid="menu-fundo-escuro" aria-hidden="true" />
  </Transition>
</template>

<style scoped>
/* Atalho das mensagens na barra superior, com o n.º por ler no canto. */
.topo__mensagens {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding: var(--espaco-2);
  border: 1px solid var(--borda);
  border-radius: 10px;
  background: var(--fundo-3);
  color: var(--texto);
}

.topo__mensagens--ativo {
  border-color: var(--primaria);
}

.topo__mensagens .menu__badge {
  position: absolute;
  top: calc(-1 * var(--espaco-2));
  right: calc(-1 * var(--espaco-2));
}

/* Nome da conta: um nome comprido (ou o email) quebra linha dentro do menu. */
.menu__nome {
  min-width: 0;
  overflow-wrap: anywhere;
}

/* Topo de um submenu: o título e, à direita, «Voltar». Fica à vista ao deslizar. */
.menu__titulo-submenu {
  position: sticky;
  top: calc(-1 * var(--espaco-2));
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
  margin-bottom: var(--espaco-2);
  padding: var(--espaco-2) var(--espaco-1) var(--espaco-2) var(--espaco-3);
  border-bottom: 1px solid var(--borda);
  background: var(--fundo-2);
}

.menu__voltar {
  margin-left: auto;
}

/* O submenu aparece suavemente (sem deslizar: sairia do painel por instantes). */
.menu__submenu {
  animation: menu-entrar 0.18s ease;
}

@keyframes menu-entrar {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .menu__submenu {
    animation: none;
  }
}

/* Fundo escuro por trás do menu aberto: a página fica quase invisível e o menu
   em destaque. Fica abaixo da barra superior (z-index 30); clicar nele fecha o
   menu (clique fora do cabeçalho). */
.menu-escuro {
  position: fixed;
  inset: 0;
  z-index: 29;
  background: rgba(2, 6, 23, 0.82);
}
</style>
