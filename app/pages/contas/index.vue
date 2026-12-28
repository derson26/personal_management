<script setup lang="ts">
/**
 * Contas bancárias (`/contas`): cabeçalho, indicadores, resumo por categoria e
 * as contas por tipo. Cada parte grande vive no seu componente: o menu «Ações»
 * (`ContaMenuAcoes`), o extrato (`ContaExtrato`), os modais da carteira
 * (`ModalValorAtual`, `ModalInvestir`, `ModalResgatar`) e as ações
 * (`PopupAcoes`, `DetalheAcao`, popup «Editar ação» com `FormPosicao`).
 */
import type { Conta, Gasto, Movimento, PosicaoInvestimento, Rendimento, TransferenciaPendente } from '~/types/dominio'
import { anularTransferencia } from '~/db/cliente'
import { calcularMovimentosProtegidos } from '~/utils/dominio'
import { nomeAnalise } from '~/utils/analise'
import { gerarPdfContas } from '~/utils/pdf-contas'
import { ordenarAcoes } from '~/utils/acoes'
import { corDoTipoHex, indicadoresContas, tomDaVariacao, tomDoValor } from '~/utils/painel-contas'

const { t } = useI18n()

const contas = useRecursos<Conta>('contas')
const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')
const movimentos = useRecursos<Movimento>('movimentos')
const gastos = useRecursos<Gasto>('gastos')
const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: lista, refresh, pending } = useDados<Conta>('contas')
const { data: listaPosicoes, refresh: refreshPosicoes } = useDados<PosicaoInvestimento>('posicoes-investimento')
const { data: listaMovimentos, refresh: refreshMovimentos } = useDados<Movimento>('movimentos')
const { data: listaPendentes, refresh: refreshPendentes } = useDados<TransferenciaPendente>('transferencias-pendentes')
const { data: gastosPendentes } = useDados<Gasto>('gastos', { estado: 'Pendente' })

const erro = ref('')
const sucesso = ref('')

/** Ordem de apresentação das categorias de conta. */
const ORDEM_TIPOS = ['Ordem', 'Carteira', 'Poupança', 'Investimento', 'Refeição']

/** Título de cada categoria de conta. */
const TITULOS_TIPO = computed<Record<string, string>>(() => ({
  Ordem: t('contas.tipoOrdem'),
  Carteira: t('contas.tipoCarteira'),
  Poupança: t('contas.tipoPoupanca'),
  Investimento: t('contas.tipoInvestimento'),
  Refeição: t('contas.tipoRefeicao'),
}))

// Só as contas da moeda escolhida: os totais nunca misturam moedas.
const { sigla } = useMoedaAtiva()
const contasDaMoeda = computed(() => (lista.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value))

/** Indicadores do painel (os mesmos da Análise de Contas e do PDF). */
const indicadores = computed(() => indicadoresContas(contasDaMoeda.value, sigla.value, formatarDinheiro))
const subtitulo = computed(() => {
  const nome = contasDaMoeda.value[0]?.moeda
  return `${t('comum.moeda')}: ${nome ? `${nome} (${sigla.value})` : sigla.value}`
})

/** Contas (da moeda escolhida) agrupadas por tipo. */
const contasPorTipo = computed(() => {
  const mapa: Record<string, Conta[]> = {}
  for (const conta of contasDaMoeda.value) {
    mapa[conta.tipo_de_conta] = [...(mapa[conta.tipo_de_conta] ?? []), conta]
  }
  return mapa
})

const nomeDaConta = computed(() => {
  const mapa = new Map((lista.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number | null) => (id == null ? null : mapa.get(id) ?? null)
})

const contaPorId = (id: number | null | undefined) =>
  id == null ? null : (lista.value ?? []).find((c) => c.id_conta === id) ?? null

const posicoesPorConta = computed(() => {
  const mapa: Record<number, PosicaoInvestimento[]> = {}
  for (const posicao of listaPosicoes.value ?? []) {
    mapa[posicao.id_conta] = [...(mapa[posicao.id_conta] ?? []), posicao]
  }
  // Ações por ordem alfabética do nome (lista, paginação e PDF).
  for (const id of Object.keys(mapa)) mapa[Number(id)] = ordenarAcoes(mapa[Number(id)]!)
  return mapa
})

function temAcoes(idConta: number): boolean {
  return (posicoesPorConta.value[idConta]?.length ?? 0) > 0
}

// --- modais da carteira de investimento ---------------------------------------

/** Modal aberto (valor atual, investir ou resgatar) e a sua conta. */
const modalCarteira = ref<{ tipo: 'valor-atual' | 'investir' | 'resgatar'; conta: Conta } | null>(null)

function abrirModalCarteira(tipo: 'valor-atual' | 'investir' | 'resgatar', conta: Conta) {
  fecharMenu()
  erro.value = ''
  sucesso.value = ''
  modalCarteira.value = { tipo, conta }
}

async function aoGuardarCarteira(mensagem: string) {
  modalCarteira.value = null
  await refresh()
  sucesso.value = mensagem
}

// --- extrato (movimentos por conta) ------------------------------------------

const extratoAberto = ref<number | null>(null)

/** Movimentos agrupados por conta, ordenados do mais recente para o mais antigo. */
const movimentosPorConta = computed(() => {
  const mapa: Record<number, Movimento[]> = {}
  for (const mov of listaMovimentos.value ?? []) {
    mapa[mov.id_conta] = [...(mapa[mov.id_conta] ?? []), mov]
  }
  for (const chave of Object.keys(mapa)) {
    mapa[Number(chave)]!.sort((a, b) =>
      b.data === a.data ? b.id_movimento - a.id_movimento : b.data.localeCompare(a.data),
    )
  }
  return mapa
})

/** Transferências pendentes de cada conta (como origem ou destino), para o extrato. */
const pendentesDaConta = (idConta: number) =>
  (listaPendentes.value ?? []).filter((p) => p.id_conta_origem === idConta || p.id_conta_destino === idConta)

/** Reservado nas transferências pendentes: não conta para o disponível. */
const reservado = computed(() => reservadoPorConta(listaPendentes.value))
const reservadoDe = (conta: Conta) => reservado.value.get(conta.id_conta) ?? 0

/** Uma pendente foi efetuada ou eliminada no extrato. */
async function aoMudarPendentes() {
  await Promise.all([refreshPendentes(), refreshMovimentos(), refresh()])
}

/**
 * Créditos "protegidos": têm, na mesma conta, débitos posteriores que ainda não
 * foram repostos, pelo que não podem ser apagados nem reduzidos (ex.: uma
 * transferência para uma conta de investimento enquanto parte estiver investida).
 */
const movimentosProtegidos = computed(() => calcularMovimentosProtegidos(listaMovimentos.value ?? []))

function alternarExtrato(idConta: number) {
  extratoAberto.value = extratoAberto.value === idConta ? null : idConta
}

// --- ações inseridas (posições) das contas de investimento --------------------

/**
 * Conta cujas ações estão abertas no popup «Ações inseridas» (abre pelo menu
 * «Ações → Ver ações» ou com `/contas?acoes=<id_conta>`). Fica só nesta visita da
 * página; a página e a pesquisa da lista ficam em `useState` (`PopupAcoes`).
 */
const acoesAbertas = ref<number | null>(null)
const paginaAcoes = useState('pm.contas.paginaAcoes', () => 1)
const pesquisaAcoes = useState('pm.contas.pesquisaAcoes', () => '')
/** Ação (posição) aberta no modal «Ver». */
const acaoAVer = ref<PosicaoInvestimento | null>(null)
/**
 * Ação (posição) aberta no popup «Editar ação». Enquanto o Ver ou o Editar estão
 * abertos, o popup da lista fica escondido; ao fechá-los (ou ao guardar) volta.
 */
const acaoAEditar = ref<number | null>(null)

/** Conta do popup das ações (enquanto está aberto). */
const contaDasAcoes = computed(() => contaPorId(acoesAbertas.value))
const popupAcoesVisivel = computed(
  () => !!contaDasAcoes.value && temAcoes(contaDasAcoes.value.id_conta) && !acaoAVer.value && acaoAEditar.value === null,
)

function abrirAcoes(idConta: number) {
  fecharMenu()
  acoesAbertas.value = idConta
  paginaAcoes.value = 1
  pesquisaAcoes.value = ''
}

function editarAcao(posicao: Pick<PosicaoInvestimento, 'id_posicao'>) {
  acaoAVer.value = null
  acaoAEditar.value = posicao.id_posicao
}

function fecharAcoes() {
  acoesAbertas.value = null
}

// Ao apagar a última ação, a lista fecha (só depois de as ações estarem carregadas).
watch(posicoesPorConta, () => {
  if (listaPosicoes.value === null) return
  if (acoesAbertas.value !== null && !temAcoes(acoesAbertas.value)) acoesAbertas.value = null
})

// Escape fecha o popup que estiver por cima (Ver → lista; a edição tem Cancelar).
function aoTeclar(evento: KeyboardEvent) {
  if (evento.key !== 'Escape' || acaoAEditar.value !== null) return
  if (acaoAVer.value) acaoAVer.value = null
  else if (acoesAbertas.value !== null) fecharAcoes()
}
onMounted(() => window.addEventListener('keydown', aoTeclar))
onBeforeUnmount(() => window.removeEventListener('keydown', aoTeclar))

// Com um modal aberto, a página por trás não desliza (o modal ocupa o ecrã).
useBloquearScroll(() => !!(modalCarteira.value || acaoAVer.value || acaoAEditar.value !== null || popupAcoesVisivel.value))

// `/contas?acoes=<id_conta>` (ex.: depois de editar uma ação na página
// `posicao-inserir`): abre o popup das ações dessa conta e limpa o parâmetro do URL.
// A página e a pesquisa mantêm-se se forem da mesma conta.
const route = useRoute()
const ultimaContaAcoes = useState<number | null>('pm.contas.acoesAbertas', () => null)
watch(acoesAbertas, (id) => {
  if (id !== null) ultimaContaAcoes.value = id
})
if (route.query.acoes) {
  const id = Number(route.query.acoes)
  if (Number.isInteger(id) && id > 0) {
    if (ultimaContaAcoes.value !== id) {
      paginaAcoes.value = 1
      pesquisaAcoes.value = ''
    }
    acoesAbertas.value = id
    navigateTo('/contas', { replace: true })
  }
}

// Ao voltar de editar uma conta ou um movimento (`/contas?conta=<id>`, com
// `&extrato=1` para reabrir o extrato): desliza até essa conta (em vez de ficar no
// topo) e limpa o parâmetro do URL.
const contaParaMostrar = ref<number | null>(null)
if (route.query.conta) {
  const id = Number(route.query.conta)
  if (Number.isInteger(id) && id > 0) {
    contaParaMostrar.value = id
    if (route.query.extrato === '1') extratoAberto.value = id
  }
}
watch(
  lista,
  async () => {
    const id = contaParaMostrar.value
    if (id === null || !lista.value) return
    contaParaMostrar.value = null
    // A lista pode ainda não estar no DOM (a página monta depois do setup).
    let elemento: HTMLElement | null = null
    for (let i = 0; i < 60 && !elemento; i++) {
      await new Promise((r) => requestAnimationFrame(r))
      elemento = document.getElementById(`conta-${id}`)
    }
    elemento?.scrollIntoView({ block: 'start' })
    await navigateTo('/contas', { replace: true })
  },
  { immediate: true },
)

// --- menus «Ações» (das contas e dos movimentos): um aberto de cada vez --------

const menuAbertoId = ref<number | null>(null)
const menuMovimentoId = ref<number | null>(null)

// Abrir um menu aqui fecha o submenu aberto no menu principal (e vice-versa).
const menuGlobal = useMenuAberto('contas', () => {
  menuAbertoId.value = null
  menuMovimentoId.value = null
})

function alternarMenu(idConta: number) {
  menuMovimentoId.value = null
  menuAbertoId.value = menuAbertoId.value === idConta ? null : idConta
  menuGlobal.abrir(menuAbertoId.value === null ? '' : `conta-${idConta}`)
}

function alternarMenuMovimento(idMovimento: number) {
  menuAbertoId.value = null
  menuMovimentoId.value = menuMovimentoId.value === idMovimento ? null : idMovimento
  menuGlobal.abrir(menuMovimentoId.value === null ? '' : `movimento-${idMovimento}`)
}

function fecharMenu() {
  menuAbertoId.value = null
  menuMovimentoId.value = null
}

function aoClicarFora(evento: MouseEvent) {
  const alvo = evento.target as HTMLElement | null
  // O cartão do menu está no `body` (Teleport): só o fundo à volta o fecha.
  if (alvo && !alvo.closest('.menu-acoes, .menu__lista')) fecharMenu()
}

function aoCarregarTecla(evento: KeyboardEvent) {
  if (evento.key === 'Escape') fecharMenu()
}

onMounted(() => {
  document.addEventListener('click', aoClicarFora)
  document.addEventListener('keydown', aoCarregarTecla)
})
// Com o menu «Ações» aberto (cartão ao centro), a página por trás não desliza.
useBloquearScroll(() => menuAbertoId.value !== null || menuMovimentoId.value !== null)
onBeforeUnmount(() => {
  document.removeEventListener('click', aoClicarFora)
  document.removeEventListener('keydown', aoCarregarTecla)
})

// --- apagar ---------------------------------------------------------------------

async function apagarMovimento(mov: Movimento) {
  fecharMenu()
  if (movimentosProtegidos.value.has(mov.id_movimento)) return
  const rotulo = mov.descricao || mov.tipo_operacao
  // Transferências e levantamentos para a carteira têm duas pernas: anulam-se juntas.
  const ehTransferencia =
    mov.tipo_operacao === 'Transferência' || (mov.tipo_operacao === 'Levantamento' && mov.id_transferencia != null)
  const chave =
    mov.origem === 'Gasto'
      ? 'contas.confirmarApagarGasto'
      : mov.origem === 'Rendimento'
        ? 'contas.confirmarApagarRendimento'
        : ehTransferencia
          ? 'contas.confirmarAnularTransferencia'
          : 'contas.confirmarApagarMovimento'
  if (!(await confirmar(t(chave, { rotulo })))) return
  erro.value = ''
  sucesso.value = ''
  const ehGasto = mov.origem === 'Gasto'
  const remover = () => {
    if (ehGasto) return gastos.remover(mov.origem_id as number)
    if (mov.origem === 'Rendimento') return rendimentos.remover(mov.origem_id as number)
    if (ehTransferencia) return anularTransferencia(mov.id_movimento)
    return movimentos.remover(mov.id_movimento)
  }
  try {
    await comOperacao(
      t(ehGasto ? 'gastos.aApagar' : 'contas.aApagar'),
      remover,
      t(ehGasto ? 'gastos.apagado' : 'contas.apagado'),
    )
    await refreshMovimentos()
    await refresh()
  } catch {
    // o popup já mostra o erro
  }
}

/** Motivo (texto) para a conta não se poder apagar, ou '' (regra do servidor: `regras-apagar.ts`). */
function bloqueioApagar(conta: Conta): string {
  // Os pendentes não têm movimento, mas também impedem apagar a conta.
  const usos = [
    ...(listaMovimentos.value ?? []),
    ...(gastosPendentes.value ?? []).map((g) => ({ id_conta: g.id_conta, id_conta_contraparte: null })),
    ...(listaPendentes.value ?? []).map((p) => ({ id_conta: p.id_conta_origem, id_conta_contraparte: p.id_conta_destino })),
  ]
  const motivo = bloqueioApagarConta(conta.id_conta, usos, listaPosicoes.value ?? [])
  if (motivo === 'movimentos') return t('erros.contaComMovimentos')
  if (motivo === 'acoes') return t('erros.contaComAcoes')
  return ''
}

async function apagar(conta: Conta) {
  fecharMenu()
  if (bloqueioApagar(conta)) {
    erro.value = bloqueioApagar(conta)
    return
  }
  if (!(await confirmar(t('contas.confirmarApagarConta', { nome: conta.nome })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await contas.remover(conta.id_conta)
    await refresh()
    sucesso.value = t('contas.contaApagada')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagarPosicao(posicao: PosicaoInvestimento) {
  if (!(await confirmar(t('contas.confirmarRemoverPosicao', { ticker: posicao.nome || posicao.ticker })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await posicoes.remover(posicao.id_posicao)
    await refreshPosicoes()
    sucesso.value = t('contas.posicaoRemovida')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <div class="painel" data-testid="contas-painel">
  <PainelCabecalho
    :titulo="t('contas.titulo')"
    :subtitulo="subtitulo"
    :direita="t('contas.integradaNumContas', { n: contasDaMoeda.length })"
  >
    <NuxtLink class="btn btn--pequeno btn--primario" to="/contas/inserir">
      {{ t('contas.novaConta') }}
    </NuxtLink>
    <NuxtLink class="btn btn--pequeno" to="/contas/analise">
      {{ t('comum.analise') }}
    </NuxtLink>
    <NuxtLink class="btn btn--pequeno" data-testid="abrir-integrada" to="/contas/integrada">
      {{ t('contas.integradaTitulo') }}
    </NuxtLink>
    <BotoesPdf
      :gerar="() => gerarPdfContas(t('contas.titulo'), contasDaMoeda, sigla)"
      :nome="nomeAnalise('contas-resumo')"
      :desativado="!contasDaMoeda.length"
      :email="`${t('contas.titulo')} (${sigla})`"
      recolhido
    />
  </PainelCabecalho>

  <SeletorMoeda />

  <Carregando v-if="pending && !lista" />
  <template v-else>
    <PainelIndicadores v-if="contasDaMoeda.length" :cartoes="indicadores" compacto />
    <PainelResumoContas :contas="contasDaMoeda" :sigla="sigla" prefixo="contas" />

    <section
      v-for="tipo in ORDEM_TIPOS"
      :key="tipo"
      class="painel-grupo"
      :data-testid="`contas-grupo-${tipo}`"
    >
      <h2 class="painel-seccao" :style="{ '--cor-seccao': corDoTipoHex(tipo) }">
        {{ TITULOS_TIPO[tipo] }} ({{ contasPorTipo[tipo]?.length ?? 0 }})
      </h2>

      <ul v-if="contasPorTipo[tipo]?.length" class="lista">
        <li
          v-for="conta in contasPorTipo[tipo]"
          :id="`conta-${conta.id_conta}`"
          :key="conta.id_conta"
          class="item item--conta"
          :style="{ '--cor-conta': corDoTipoHex(conta.tipo_de_conta) }"
          data-testid="conta"
        >
          <span class="item__principal">
            <span>
              {{ conta.nome }}
              <span v-if="conta.subtipo_de_conta" class="badge">{{ conta.subtipo_de_conta }}</span>
            </span>
            <small>
              <template v-if="ibanVisivel(conta)">{{ ibanVisivel(conta) }} · </template>{{ conta.moeda }}
              <template v-if="conta.tipo_de_conta === 'Poupança' && conta.id_conta_mae">
                · {{ t('contas.ligadaA', { nome: nomeDaConta(conta.id_conta_mae) ?? '' }) }}
              </template>
            </small>
          </span>
          <span class="item__valor painel-conta__saldo">
            <small>{{ t('comum.saldo') }}</small>
            <strong :class="tomDoValor(conta.valor) && `tom--${tomDoValor(conta.valor)}`">
              {{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}
            </strong>
            <span v-if="reservadoDe(conta)" class="conta-disponivel" data-testid="conta-disponivel">
              <span>{{ t('contas.disponivel') }}: <b>{{ formatarDinheiro(conta.valor - reservadoDe(conta), conta.sigla_da_moeda) }}</b></span>
              <span>{{ t('contas.reservadoPendente', { valor: formatarDinheiro(reservadoDe(conta), conta.sigla_da_moeda) }) }}</span>
            </span>
          </span>
          <div class="acoes">
            <button class="btn btn--pequeno" @click="alternarExtrato(conta.id_conta)">
              {{ extratoAberto === conta.id_conta ? t('comum.fechar') : t('contas.extrato') }}
            </button>
            <ContaMenuAcoes
              :conta="conta"
              :disponivel="conta.valor - reservadoDe(conta)"
              :aberto="menuAbertoId === conta.id_conta"
              :titulo-tipo="TITULOS_TIPO[conta.tipo_de_conta] ?? conta.tipo_de_conta"
              :tem-acoes="temAcoes(conta.id_conta)"
              :bloqueio-apagar="bloqueioApagar(conta)"
              @alternar="alternarMenu(conta.id_conta)"
              @fechar="fecharMenu"
              @ver-acoes="abrirAcoes(conta.id_conta)"
              @investir="abrirModalCarteira('investir', conta)"
              @valor-atual="abrirModalCarteira('valor-atual', conta)"
              @resgatar="abrirModalCarteira('resgatar', conta)"
              @apagar="apagar(conta)"
            />
          </div>

          <ContaExtrato
            v-if="extratoAberto === conta.id_conta"
            :conta="conta"
            :movimentos="movimentosPorConta[conta.id_conta] ?? []"
            :pendentes="pendentesDaConta(conta.id_conta)"
            :contas="lista ?? []"
            :protegidos="movimentosProtegidos"
            :nome-da-conta="nomeDaConta"
            :menu-aberto="menuMovimentoId"
            @alternar-menu="alternarMenuMovimento"
            @fechar-menu="fecharMenu"
            @apagar="apagarMovimento"
            @mudou="aoMudarPendentes"
          />

          <dl v-if="ehContaInvestimento(conta)" class="painel-conta__carteira" data-testid="painel-conta-carteira">
            <div>
              <dt>{{ t('contas.valorInvestido') }}</dt>
              <dd>{{ formatarDinheiro(conta.valor_investido, conta.sigla_da_moeda) }}</dd>
            </div>
            <div>
              <dt>{{ t('contas.valorAtual') }}</dt>
              <dd>{{ formatarDinheiro(conta.valor_atual, conta.sigla_da_moeda) }}</dd>
            </div>
            <div>
              <dt>{{ t('contas.variacao') }}</dt>
              <dd :class="tomDaVariacao(conta.valor_atual - conta.valor_investido) && `tom--${tomDaVariacao(conta.valor_atual - conta.valor_investido)}`">
                {{ setaVariacao(conta.valor_atual - conta.valor_investido) }}
                {{ formatarDinheiro(conta.valor_atual - conta.valor_investido, conta.sigla_da_moeda) }}
              </dd>
            </div>
            <div>
              <dt>{{ t('comum.total') }}</dt>
              <dd>{{ formatarDinheiro(conta.valor + (conta.valor_atual ?? 0), conta.sigla_da_moeda) }}</dd>
            </div>
          </dl>
        </li>
      </ul>
      <p v-else class="vazio">{{ t('contas.semContasTipo') }}</p>
    </section>
  </template>
  </div>

  <!-- Modais da carteira de investimento -->
  <ModalValorAtual
    v-if="modalCarteira?.tipo === 'valor-atual'"
    :conta="modalCarteira.conta"
    @fechar="modalCarteira = null"
    @guardado="aoGuardarCarteira"
  />
  <ModalInvestir
    v-if="modalCarteira?.tipo === 'investir'"
    :conta="modalCarteira.conta"
    @fechar="modalCarteira = null"
    @guardado="aoGuardarCarteira"
  />
  <ModalResgatar
    v-if="modalCarteira?.tipo === 'resgatar'"
    :conta="modalCarteira.conta"
    @fechar="modalCarteira = null"
    @guardado="aoGuardarCarteira"
  />

  <!-- Ações inseridas, Ver ação e Editar ação (ao guardar ou cancelar volta às ações) -->
  <PopupAcoes
    v-if="popupAcoesVisivel && contaDasAcoes"
    :conta="contaDasAcoes"
    :posicoes="posicoesPorConta[contaDasAcoes.id_conta] ?? []"
    @fechar="fecharAcoes"
    @ver="acaoAVer = $event"
    @editar="editarAcao"
    @remover="apagarPosicao"
  />
  <DetalheAcao
    v-if="acaoAVer"
    :acao="acaoAVer"
    :conta="contaPorId(acaoAVer.id_conta)"
    @fechar="acaoAVer = null"
    @editar="editarAcao"
  />
  <Teleport to="body">
    <div v-if="acaoAEditar !== null" class="modal-fundo">
      <div
        class="modal modal--acao-editar"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acao-editar-titulo"
        data-testid="popup-editar-acao"
      >
        <h2 id="acao-editar-titulo">{{ t('contas.editarPosicao') }}</h2>
        <FormPosicao :id="acaoAEditar" modal @guardado="acaoAEditar = null" @cancelar="acaoAEditar = null" />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Saldo disponível (sem o reservado em transferências pendentes), por baixo do saldo. */
.conta-disponivel {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  color: var(--texto-fraco);
  font-size: var(--letra-sm);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.conta-disponivel > span {
  white-space: nowrap;
}

.conta-disponivel b {
  color: var(--texto);
}
</style>
