<script setup lang="ts">
import type { Conta, Gasto, Movimento, PosicaoInvestimento, Rendimento } from '~/types/dominio'
import { investir, resgatar, anularTransferencia } from '~/db/cliente'
import { calcularMovimentosProtegidos } from '~/utils/dominio'
import { gerarPdfAnalise, nomeAnalise, type LinhaAnalise } from '~/utils/analise'
import { gerarPdfContas } from '~/utils/pdf-contas'
import { converterParaConta, filtrarAcoes, moedaDaAcao, ordenarAcoes, textoBolsa } from '~/utils/acoes'
import { nomePais } from '~/utils/bolsas'
import { corDoTipoHex, indicadoresContas, tomDaVariacao, tomDoValor } from '~/utils/painel-contas'

const { t, lingua } = useI18n()

const contas = useRecursos<Conta>('contas')
const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')
const movimentos = useRecursos<Movimento>('movimentos')
const gastos = useRecursos<Gasto>('gastos')
const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: lista, refresh, pending } = useDados<Conta>('contas')
const { data: listaPosicoes, refresh: refreshPosicoes } = useDados<PosicaoInvestimento>(
  'posicoes-investimento',
)
const { data: listaMovimentos, refresh: refreshMovimentos } = useDados<Movimento>('movimentos')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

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

function siglaDaConta(idConta: number): string {
  return (lista.value ?? []).find((conta) => conta.id_conta === idConta)?.sigla_da_moeda ?? MOEDA_PADRAO
}

const posicoesPorConta = computed(() => {
  const mapa: Record<number, PosicaoInvestimento[]> = {}
  for (const posicao of listaPosicoes.value ?? []) {
    mapa[posicao.id_conta] = [...(mapa[posicao.id_conta] ?? []), posicao]
  }
  // Ações por ordem alfabética do nome (lista, paginação e PDF).
  for (const id of Object.keys(mapa)) mapa[Number(id)] = ordenarAcoes(mapa[Number(id)]!)
  return mapa
})

// --- atualizar valor atual (carteira de investimento) -----------------------

const atualizandoValorAtual = ref<Conta | null>(null)
/** Erro mostrado dentro do modal aberto (atualizar valor atual, investir, resgatar). */
const erroModal = ref('')
const valorAtualInput = ref(0)

function abrirAtualizarValorAtual(conta: Conta) {
  fecharMenu()
  atualizandoValorAtual.value = conta
  valorAtualInput.value = euroDeCentimos(conta.valor_atual)
  erroModal.value = ''
}

async function guardarValorAtual() {
  const conta = atualizandoValorAtual.value
  // Um toque já está a guardar: ignora os seguintes (evita gravar duas vezes).
  if (!conta || aProcessar.value) return
  erro.value = ''
  sucesso.value = ''
  erroModal.value = ''
  aProcessar.value = true
  try {
    await contas.atualizar(conta.id_conta, { valor_atual: paraCentimos(valorAtualInput.value) })
    await refresh()
    sucesso.value = t('contas.valorAtualAtualizado')
    atualizandoValorAtual.value = null
  } catch (e) {
    erroModal.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

// --- investir em ações -------------------------------------------------------

const investindo = ref<Conta | null>(null)
const valorInvestirInput = ref(0)

function abrirInvestir(conta: Conta) {
  fecharMenu()
  investindo.value = conta
  valorInvestirInput.value = 0
  erroModal.value = ''
}

async function guardarInvestir() {
  const conta = investindo.value
  if (!conta || aProcessar.value) return
  erro.value = ''
  sucesso.value = ''
  erroModal.value = ''
  aProcessar.value = true
  try {
    await investir({
      id_conta: conta.id_conta,
      valor: paraCentimos(valorInvestirInput.value),
      data: dataHoje(),
    })
    await refresh()
    sucesso.value = t('contas.investimentoRegistado')
    investindo.value = null
  } catch (e) {
    erroModal.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

// --- resgatar valor investido ------------------------------------------------

const resgatando = ref<Conta | null>(null)
const valorResgateInput = ref(0)

function abrirResgate(conta: Conta) {
  fecharMenu()
  resgatando.value = conta
  valorResgateInput.value = euroDeCentimos(conta.valor_atual)
  erroModal.value = ''
}

async function guardarResgate() {
  const conta = resgatando.value
  if (!conta || aProcessar.value) return
  erro.value = ''
  sucesso.value = ''
  erroModal.value = ''

  const valor = paraCentimos(valorResgateInput.value)
  if (valor <= 0) {
    erroModal.value = t('contas.erroResgateZero')
    return
  }
  if (valor > conta.valor_atual) {
    erroModal.value = t('contas.erroResgateExcede')
    return
  }

  aProcessar.value = true
  try {
    await resgatar({
      id_conta: conta.id_conta,
      data: dataHoje(),
      valor,
    })
    await refresh()
    sucesso.value = t('contas.valorResgatado')
    resgatando.value = null
  } catch (e) {
    erroModal.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

// --- extrato (movimentos por conta) ------------------------------------------

const extratoAberto = ref<number | null>(null)

const filtroModo = ref<'todos' | 'dia' | 'mes' | 'ano'>('todos')
const filtroDia = ref('')
const filtroMes = ref('')
const filtroAno = ref('')

const OPCOES_FILTRO = computed(() => [
  { valor: 'todos' as const, rotulo: t('comum.todos') },
  { valor: 'dia' as const, rotulo: t('comum.dia') },
  { valor: 'mes' as const, rotulo: t('comum.mes') },
  { valor: 'ano' as const, rotulo: t('comum.ano') },
])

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

/** Movimentos da conta aberta, filtrados por dia/mês/ano. */
const extratoFiltrado = computed(() => {
  const contaId = extratoAberto.value
  if (contaId === null) return []
  const todos = movimentosPorConta.value[contaId] ?? []

  if (filtroModo.value === 'dia' && filtroDia.value) {
    return todos.filter((mov) => mov.data === filtroDia.value)
  }
  if (filtroModo.value === 'mes' && filtroMes.value) {
    return todos.filter((mov) => mov.data.startsWith(filtroMes.value))
  }
  if (filtroModo.value === 'ano' && filtroAno.value) {
    return todos.filter((mov) => mov.data.startsWith(filtroAno.value))
  }
  return todos
})

/** Anos com movimentos, para o filtro por ano. */
const anosDisponiveis = computed(() => {
  const anos = new Set<string>()
  for (const mov of listaMovimentos.value ?? []) {
    if (mov.data) anos.add(mov.data.slice(0, 4))
  }
  return [...anos].sort().reverse()
})

/**
 * Créditos "protegidos": têm, na mesma conta, débitos posteriores que ainda não
 * foram repostos (o "net" dos movimentos seguintes é negativo), pelo que não
 * podem ser apagados nem reduzidos. Ex.: uma transferência para uma conta de
 * investimento fica protegida enquanto parte do valor estiver investida; depois
 * de resgatar (repor o saldo), o net volta a zero e a transferência pode ser
 * apagada.
 */
const movimentosProtegidos = computed(() => calcularMovimentosProtegidos(listaMovimentos.value ?? []))

function ehProtegido(mov: Movimento): boolean {
  return movimentosProtegidos.value.has(mov.id_movimento)
}

function alternarExtrato(idConta: number) {
  extratoAberto.value = extratoAberto.value === idConta ? null : idConta
  paginaExtrato.value = 1
}

// Paginação do extrato (só um extrato aberto de cada vez).
const paginaExtrato = ref(1)
const porPaginaExtrato = ref(10)
const extratoPaginado = computed(() => paginar(extratoFiltrado.value, paginaExtrato.value, porPaginaExtrato.value))
watch([filtroModo, filtroDia, filtroMes, filtroAno], () => {
  paginaExtrato.value = 1
})

// --- ações inseridas (posições) das contas de investimento --------------------

/**
 * Conta cujas ações estão abertas no popup «Ações inseridas» (abre pelo menu
 * «Ações → Ver ações» ou com `/contas?acoes=<id_conta>`). Fica só nesta visita da
 * página; a página e a pesquisa da lista ficam em `useState`.
 */
const acoesAbertas = ref<number | null>(null)
const paginaAcoes = useState('pm.contas.paginaAcoes', () => 1)
const porPaginaAcoes = useState('pm.contas.porPaginaAcoes', () => 5)
/** Pesquisa nas ações abertas: nome do ativo, ISIN ou estratégia. */
const pesquisaAcoes = useState('pm.contas.pesquisaAcoes', () => '')
watch(pesquisaAcoes, (novo, antigo) => {
  if (novo !== antigo) paginaAcoes.value = 1
})
/** Ação (posição) aberta no modal «Ver». */
const acaoAVer = ref<PosicaoInvestimento | null>(null)
/**
 * Ação (posição) aberta no popup «Editar ação». Enquanto o Ver ou o Editar estão
 * abertos, o popup da lista fica escondido; ao fechá-los (ou ao guardar) volta.
 */
const acaoAEditar = ref<number | null>(null)

/** Conta do popup das ações (enquanto está aberto). */
const contaDasAcoes = computed(() =>
  acoesAbertas.value === null ? null : (lista.value ?? []).find((c) => c.id_conta === acoesAbertas.value) ?? null,
)
const popupAcoesVisivel = computed(
  () => !!contaDasAcoes.value && temAcoes(contaDasAcoes.value.id_conta) && !acaoAVer.value && acaoAEditar.value === null,
)

function editarAcao(posicao: Pick<PosicaoInvestimento, 'id_posicao'>) {
  acaoAVer.value = null
  acaoAEditar.value = posicao.id_posicao
}

function fecharAcoes() {
  acoesAbertas.value = null
}

// Escape fecha o popup que estiver por cima (Ver → lista; a edição tem Cancelar).
function aoTeclar(evento: KeyboardEvent) {
  if (evento.key !== 'Escape' || acaoAEditar.value !== null) return
  if (acaoAVer.value) acaoAVer.value = null
  else if (acoesAbertas.value !== null) fecharAcoes()
}
onMounted(() => window.addEventListener('keydown', aoTeclar))
onBeforeUnmount(() => window.removeEventListener('keydown', aoTeclar))

// Com um modal aberto, a página por trás não desliza (o modal ocupa o ecrã).
useBloquearScroll(
  () =>
    !!(
      atualizandoValorAtual.value ||
      investindo.value ||
      resgatando.value ||
      acaoAVer.value ||
      acaoAEditar.value !== null ||
      popupAcoesVisivel.value
    ),
)
const contaDaAcaoAVer = computed(() =>
  acaoAVer.value ? (lista.value ?? []).find((c) => c.id_conta === acaoAVer.value!.id_conta) ?? null : null,
)

/** Texto da estratégia (Manter/Acumular) traduzido, ou «—». */
function textoEstrategia(estrategia: string | null): string {
  return estrategia === 'Manter' || estrategia === 'Acumular' ? t(`contas.estrategia${estrategia}`) : '—'
}

/** Moeda do ativo de uma ação (a da conta nas antigas). */
function siglaDaAcao(posicao: PosicaoInvestimento): string {
  return moedaDaAcao(posicao, siglaDaConta(posicao.id_conta))
}

/** A ação está numa moeda diferente da conta? */
function acaoNoutraMoeda(posicao: PosicaoInvestimento): boolean {
  return siglaDaAcao(posicao) !== siglaDaConta(posicao.id_conta)
}

/**
 * Valor (cêntimos) na moeda do ativo e, se for outra moeda e houver taxa, o
 * convertido para a moeda da conta: «150,00 US$ (≈ 138,00 €)».
 */
function valorDaAcao(centimos: number | null, posicao: PosicaoInvestimento): string {
  if (centimos === null) return '—'
  const texto = formatarDinheiro(centimos, siglaDaAcao(posicao))
  if (!acaoNoutraMoeda(posicao)) return texto
  const convertido = converterParaConta(centimos, posicao.taxa_cambio)
  return convertido === null ? texto : `${texto} (≈ ${formatarDinheiro(convertido, siglaDaConta(posicao.id_conta))})`
}

/** «1 USD = 0,92 EUR» (ou «sem taxa de câmbio»). */
function textoCambio(posicao: PosicaoInvestimento): string {
  if (!posicao.taxa_cambio) return t('contas.semTaxaCambio')
  return `1 ${siglaDaAcao(posicao)} = ${formatarNumero(posicao.taxa_cambio, 6)} ${siglaDaConta(posicao.id_conta)}`
}

/** Ganho/perda se vendesse hoje: (PAQVH − preço médio) × quantidade, em cêntimos (moeda do ativo). */
function resultadoPotencial(posicao: PosicaoInvestimento): number | null {
  if (posicao.preco_medio === null || posicao.preco_venda_hoje === null) return null
  return Math.round((posicao.preco_venda_hoje - posicao.preco_medio) * posicao.quantidade)
}

/** Ganho/perda atual: (último preço − preço médio) × quantidade, em cêntimos (moeda do ativo). */
function resultadoAtual(posicao: PosicaoInvestimento): number | null {
  if (posicao.preco_medio === null || posicao.preco_ultimo === null) return null
  return Math.round((posicao.preco_ultimo - posicao.preco_medio) * posicao.quantidade)
}

/** Variação de preço da ação (último − médio, por unidade), ou `null` sem os dois preços. */
function variacaoDaAcao(posicao: PosicaoInvestimento) {
  return variacaoPreco(posicao.preco_medio, posicao.preco_ultimo)
}

/** «+1,50 US$ (+12,5%)», na moeda do ativo (ou «—»). */
function textoVariacaoAcao(posicao: PosicaoInvestimento): string {
  return textoVariacaoPreco(variacaoDaAcao(posicao), siglaDaAcao(posicao))
}

/** Classe verde/vermelha da variação (nenhuma se for 0 ou não houver). */
function classeVariacao(posicao: PosicaoInvestimento): string {
  const v = variacaoDaAcao(posicao)?.valor ?? 0
  return v > 0 ? 'saldo-conta__valor--positivo' : v < 0 ? 'saldo-conta__valor--negativo' : ''
}

function temAcoes(idConta: number): boolean {
  return (posicoesPorConta.value[idConta]?.length ?? 0) > 0
}

/** Soma das quantidades (unidades) de todas as ações de uma conta. */
function totalUnidades(idConta: number): number {
  return (posicoesPorConta.value[idConta] ?? []).reduce((soma, p) => soma + (p.quantidade || 0), 0)
}

/**
 * PDF das ações (posições) de uma conta de investimento: todas as ações (não só
 * a página visível), com o número de ações e o total de unidades no fim.
 */
async function gerarPdfAcoes(conta: Conta): Promise<Uint8Array> {
  const posicoes = posicoesPorConta.value[conta.id_conta] ?? []
  const vazio = {
    nome: '',
    tipo: '',
    industria: '',
    quantidade: '',
    data: '',
    isin: '',
    moeda: '',
    precoMedio: '',
    ultimo: '',
    variacao: '',
    paqvh: '',
    estrategia: '',
    capitalizacao: '',
    bolsa: '',
  }
  const linhas: LinhaAnalise[] = posicoes.map((p) => ({
    nome: p.nome || p.ticker,
    tipo: p.tipo,
    industria: p.industria || '—',
    quantidade: formatarNumero(p.quantidade, 4),
    data: p.data_compra ? formatarData(p.data_compra) : '—',
    isin: p.isin || '—',
    moeda: acaoNoutraMoeda(p) ? `${siglaDaAcao(p)} (${textoCambio(p)})` : siglaDaAcao(p),
    precoMedio: valorDaAcao(p.preco_medio, p),
    ultimo: valorDaAcao(p.preco_ultimo, p),
    variacao: variacaoDaAcao(p) ? `${setaVariacao(variacaoDaAcao(p)!.valor)} ${textoVariacaoAcao(p)}` : '—',
    paqvh: valorDaAcao(p.preco_venda_hoje, p),
    estrategia: textoEstrategia(p.estrategia),
    capitalizacao: p.capitalizacao || '—',
    // País e bolsa numa só coluna (o A4 na horizontal já vai cheio).
    bolsa: [p.pais ? nomePais(p.pais, lingua.value) : '', textoBolsa(p)].filter(Boolean).join(' · ') || '—',
  }))
  const total = formatarNumero(totalUnidades(conta.id_conta), 4)
  linhas.push(vazio, {
    ...vazio,
    nome: `${t('comum.total')} (${posicoes.length})`,
    quantidade: `${total} ${t('contas.unidades')}`,
    _negrito: '1',
  })
  // Carteira da conta (tabela própria, no fim): Carteira de Investimento, Valor
  // Atual da Carteira e a variação (com a seta) numa linha, os valores por baixo.
  const carteira = resumoCarteira(conta)
  const seccaoCarteira = {
    titulo: t('contas.carteiraDaConta'),
    colunas: [
      { rotulo: t('contas.valorInvestido'), chave: 'investido', alinharDireita: true },
      { rotulo: t('contas.valorAtual'), chave: 'atual', alinharDireita: true },
      { rotulo: t('contas.variacao'), chave: 'variacao', alinharDireita: true },
    ],
    linhas: [{
      investido: formatarDinheiro(carteira.investido, conta.sigla_da_moeda),
      atual: formatarDinheiro(carteira.atual, conta.sigla_da_moeda),
      variacao: `${setaVariacao(carteira.variacao.valor)} ${textoVariacaoPreco(carteira.variacao, conta.sigla_da_moeda)}`,
    }],
  }
  const iban = ibanVisivel(conta)
  return await gerarPdfAnalise(
    `${t('contas.acoesInseridas')} - ${conta.nome}`,
    [
      { rotulo: t('contas.nomeAtivo'), chave: 'nome', peso: 2.8, alinharDireita: false },
      { rotulo: t('contas.tipoProduto'), chave: 'tipo', peso: 1.1, alinharDireita: false },
      { rotulo: t('contas.industria'), chave: 'industria', peso: 2, alinharDireita: false },
      { rotulo: t('contas.quantidade'), chave: 'quantidade', peso: 1.1, alinharDireita: true },
      { rotulo: t('contas.dataDeCompra'), chave: 'data', peso: 1.1, alinharDireita: true },
      { rotulo: t('contas.isin'), chave: 'isin', peso: 1.3, alinharDireita: true },
      { rotulo: t('comum.moeda'), chave: 'moeda', peso: 1.3, alinharDireita: false },
      { rotulo: t('contas.precoMedio'), chave: 'precoMedio', peso: 1.5, alinharDireita: true },
      { rotulo: t('contas.precoUltimo'), chave: 'ultimo', peso: 1.5, alinharDireita: true },
      { rotulo: t('contas.variacaoPreco'), chave: 'variacao', peso: 1.9, alinharDireita: true },
      { rotulo: t('contas.paqvhCurto'), chave: 'paqvh', peso: 1.5, alinharDireita: true },
      { rotulo: t('contas.estrategia'), chave: 'estrategia', peso: 1.1, alinharDireita: false },
      { rotulo: t('contas.capitalizacao'), chave: 'capitalizacao', peso: 1.1, alinharDireita: false },
      { rotulo: `${t('contas.pais')} · ${t('contas.bolsa')}`, chave: 'bolsa', peso: 1.6, alinharDireita: false },
    ],
    linhas,
    `${conta.nome}${iban ? ` · ${iban}` : ''} · ${conta.moeda} · ${posicoes.length} · ${t('contas.totalUnidades', { quantidade: total })}`,
    // Nome do ativo, indústria e títulos das colunas sempre completos; com as
    // colunas da estratégia, o A4 fica na horizontal.
    { quebrarLinhas: true, paisagem: true, seccoes: [seccaoCarteira] },
  )
}

function abrirAcoes(idConta: number) {
  fecharMenu()
  acoesAbertas.value = idConta
  paginaAcoes.value = 1
  pesquisaAcoes.value = ''
}

/** Ações da conta aberta que correspondem à pesquisa (já por ordem alfabética). */
const acoesFiltradas = computed(() => {
  const id = acoesAbertas.value
  if (id === null) return []
  return filtrarAcoes(posicoesPorConta.value[id] ?? [], pesquisaAcoes.value, textoEstrategia)
})

const acoesPaginadas = computed(() => paginar(acoesFiltradas.value, paginaAcoes.value, porPaginaAcoes.value))

// Ao apagar a última ação, a lista fecha (só depois de as ações estarem carregadas).
watch(posicoesPorConta, () => {
  if (listaPosicoes.value === null) return
  if (acoesAbertas.value !== null && !temAcoes(acoesAbertas.value)) acoesAbertas.value = null
  // A página pode ter deixado de existir (ex.: depois de apagar ações).
  const paginas = Math.max(1, Math.ceil(acoesFiltradas.value.length / (porPaginaAcoes.value || Infinity)))
  if (paginaAcoes.value > paginas) paginaAcoes.value = paginas
})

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

// --- menu de ações da conta --------------------------------------------------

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

function limparFiltro() {
  filtroModo.value = 'todos'
  filtroDia.value = ''
  filtroMes.value = ''
  filtroAno.value = ''
}

/** Link para ver/editar um movimento (ou a origem, se for gasto/rendimento). */
function linkMovimento(mov: Movimento): string {
  const min = ehProtegido(mov) ? `&min=${mov.valor}` : ''
  if (mov.origem === 'Gasto') return `/gastos/inserir?id=${mov.origem_id}`
  if (mov.origem === 'Rendimento') return `/rendimentos/inserir?id=${mov.origem_id}${min}`
  return `/contas/movimento-inserir?id=${mov.id_movimento}${min}`
}

/** Nome da conta contraparte de uma transferência (ou null). */
function nomeContraparte(mov: Movimento): string | null {
  if (mov.id_conta_contraparte == null) return null
  return nomeDaConta.value(mov.id_conta_contraparte)
}

async function apagarMovimento(mov: Movimento) {
  fecharMenu()
  if (ehProtegido(mov)) return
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
  try {
    if (mov.origem === 'Gasto') {
      await gastos.remover(mov.origem_id as number)
    } else if (mov.origem === 'Rendimento') {
      await rendimentos.remover(mov.origem_id as number)
    } else if (ehTransferencia) {
      await anularTransferencia(mov.id_movimento)
    } else {
      await movimentos.remover(mov.id_movimento)
    }
    await refreshMovimentos()
    await refresh()
    sucesso.value = t('contas.apagado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

/** Motivo (texto) para a conta não se poder apagar, ou '' (regra do servidor: `regras-apagar.ts`). */
function bloqueioApagar(conta: Conta): string {
  const motivo = bloqueioApagarConta(conta.id_conta, listaMovimentos.value ?? [], listaPosicoes.value ?? [])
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
          </span>
          <div class="acoes">
            <button class="btn btn--pequeno" @click="alternarExtrato(conta.id_conta)">
              {{ extratoAberto === conta.id_conta ? t('comum.fechar') : t('contas.extrato') }}
            </button>
            <div class="menu-acoes">
              <button
                class="btn btn--pequeno"
                :class="{ 'filtros__item--ativo': menuAbertoId === conta.id_conta }"
                @click="alternarMenu(conta.id_conta)"
              >
                {{ t('contas.acoes') }} ▾
              </button>
              <Teleport to="body">
              <div v-if="menuAbertoId === conta.id_conta" class="menu-fundo" @click.self="fecharMenu">
              <div class="menu__lista" role="menu" data-testid="menu-acoes-conta">
                <div class="menu__cabecalho">
                  <span class="menu__titulo">
                    {{ conta.nome }}
                    <small>
                      {{ conta.subtipo_de_conta ?? TITULOS_TIPO[conta.tipo_de_conta] }} · {{ conta.moeda }}
                    </small>
                  </span>
                  <button class="menu__fechar" :aria-label="t('comum.fechar')" @click="fecharMenu">✕</button>
                </div>
                <NuxtLink :to="`/contas/inserir?id=${conta.id_conta}`">{{ t('comum.editar') }}</NuxtLink>
                <template v-if="ehContaInvestimento(conta)">
                  <NuxtLink
                    v-if="(conta.valor_investido ?? 0) > 0"
                    :to="`/contas/inserir?tipo=Investimento&id_conta=${conta.id_conta}`"
                  >
                    {{ t('contas.inserirAcoes') }}
                  </NuxtLink>
                  <span
                    v-else
                    class="menu__desabilitado"
                    :title="t('contas.atualizarPrimeiroInvestido')"
                  >
                    {{ t('contas.inserirAcoes') }}
                  </span>
                  <button
                    data-testid="ver-acoes"
                    :disabled="!temAcoes(conta.id_conta)"
                    :title="temAcoes(conta.id_conta) ? '' : t('contas.semAcoesParaVer')"
                    @click="abrirAcoes(conta.id_conta)"
                  >
                    {{ t('contas.verAcoes') }}
                  </button>
                  <NuxtLink
                    v-if="temAcoes(conta.id_conta)"
                    data-testid="transferir-acoes"
                    :to="`/contas/transferir-acoes?id_conta=${conta.id_conta}`"
                  >
                    {{ t('contas.transferirAcoes') }}
                  </NuxtLink>
                  <span v-else class="menu__desabilitado" :title="t('contas.semAcoesParaVer')">
                    {{ t('contas.transferirAcoes') }}
                  </span>
                </template>
                <NuxtLink
                  v-else
                  :to="`/contas/movimentar?operacao=deposito&id_conta=${conta.id_conta}`"
                >
                  {{ t('contas.depositar') }}
                </NuxtLink>
                <template v-if="conta.tipo_de_conta === 'Ordem'">
                  <NuxtLink
                    v-if="(conta.valor ?? 0) > 0"
                    data-testid="levantar"
                    :to="`/contas/movimentar?operacao=levantamento&id_conta=${conta.id_conta}`"
                  >
                    {{ simboloDeMoeda(conta.sigla_da_moeda) }} {{ t('contas.levantamento') }}
                  </NuxtLink>
                  <span v-else class="menu__desabilitado" :title="t('contas.semSaldoLevantar')">
                    {{ simboloDeMoeda(conta.sigla_da_moeda) }} {{ t('contas.levantamento') }}
                  </span>
                </template>
                <button
                  v-if="ehContaInvestimento(conta)"
                  :disabled="(conta.valor ?? 0) <= 0"
                  :title="(conta.valor ?? 0) <= 0 ? t('contas.semSaldoInvestir') : ''"
                  @click="abrirInvestir(conta)"
                >
                  {{ simboloDeMoeda(conta.sigla_da_moeda) }} {{ t('contas.investirReforcar') }}
                </button>
                <button
                  v-if="ehContaInvestimento(conta)"
                  :disabled="(conta.valor_investido ?? 0) <= 0"
                  :title="(conta.valor_investido ?? 0) <= 0 ? t('contas.investirPrimeiro') : ''"
                  @click="abrirAtualizarValorAtual(conta)"
                >
                  {{ simboloDeMoeda(conta.sigla_da_moeda) }} {{ t('contas.atualizarValorAtual') }}
                </button>
                <button
                  v-if="ehContaInvestimento(conta)"
                  :disabled="(conta.valor_atual ?? 0) <= 0"
                  :title="(conta.valor_atual ?? 0) <= 0 ? t('contas.atualizarPrimeiroAtual') : ''"
                  @click="abrirResgate(conta)"
                >
                  {{ simboloDeMoeda(conta.sigla_da_moeda) }} {{ t('contas.resgatarValor') }}
                </button>
                <template v-if="conta.tipo_de_conta !== 'Refeição'">
                  <NuxtLink
                    v-if="(conta.valor ?? 0) > 0"
                    :to="`/contas/movimentar?operacao=transferencia&origem=${conta.id_conta}`"
                  >
                    {{ simboloDeMoeda(conta.sigla_da_moeda) }} {{ t('contas.transferir') }}
                  </NuxtLink>
                  <span v-else class="menu__desabilitado" :title="t('contas.semSaldoTransferir')">
                    {{ simboloDeMoeda(conta.sigla_da_moeda) }} {{ t('contas.transferir') }}
                  </span>
                </template>
                <button
                  class="menu__perigo"
                  data-testid="apagar-conta"
                  :disabled="!!bloqueioApagar(conta)"
                  :title="bloqueioApagar(conta)"
                  @click="apagar(conta)"
                >
                  {{ t('comum.apagar') }}
                </button>
                <small v-if="bloqueioApagar(conta)" class="menu__nota" data-testid="apagar-conta-bloqueado">
                  {{ bloqueioApagar(conta) }}
                </small>
              </div>
              </div>
              </Teleport>
            </div>
          </div>

          <div v-if="extratoAberto === conta.id_conta" class="extrato">
            <div class="extrato__barra">
              <NuxtLink
                class="btn btn--pequeno btn--primario"
                :to="`/contas/movimento-inserir?id_conta=${conta.id_conta}`"
              >
                {{ t('contas.novoMovimento') }}
              </NuxtLink>

              <div class="filtros">
                <button
                  v-for="opcao in OPCOES_FILTRO"
                  :key="opcao.valor"
                  class="btn btn--pequeno"
                  :class="{ 'filtros__item--ativo': filtroModo === opcao.valor }"
                  @click="filtroModo = opcao.valor"
                >
                  {{ opcao.rotulo }}
                </button>
              </div>
            </div>

            <div v-if="filtroModo !== 'todos'" class="extrato__filtro">
              <input v-if="filtroModo === 'dia'" v-model="filtroDia" type="date" />
              <MesAnoInput v-else-if="filtroModo === 'mes'" v-model="filtroMes" />
              <select v-else-if="filtroModo === 'ano'" v-model="filtroAno">
                <option value="" disabled>{{ t('contas.escolherAno') }}</option>
                <option v-for="ano in anosDisponiveis" :key="ano" :value="ano">{{ ano }}</option>
              </select>
              <button class="btn btn--pequeno" @click="limparFiltro">{{ t('comum.limpar') }}</button>
            </div>

            <ul v-if="extratoFiltrado.length" class="lista">
              <li v-for="mov in extratoPaginado" :key="mov.id_movimento" class="item" data-testid="movimento">
                <span class="item__principal">
                  <span>
                    {{ mov.descricao || mov.tipo_operacao }}
                    <span v-if="mov.origem" class="badge">{{ mov.origem }}</span>
                  </span>
                  <small>
                    {{ mov.tipo_operacao }} · {{ formatarData(mov.data) }}
                    <span
                      v-if="formatarHoraUtc(mov.criado_em)"
                      data-testid="movimento-hora"
                      :title="t('contas.registadoEm', { quando: formatarDataHoraUtc(mov.criado_em) })"
                    >{{ formatarHoraUtc(mov.criado_em) }}</span>
                    <template v-if="nomeContraparte(mov)">
                      · {{ mov.valor >= 0 ? t('contas.recebidoDe') : t('contas.enviadoPara') }}
                      {{ nomeContraparte(mov) }}
                    </template>
                    · {{ t('comum.saldo') }}
                    {{ formatarDinheiro(mov.saldo_apos, siglaDaConta(mov.id_conta)) }}
                  </small>
                </span>
                <span
                  class="item__valor"
                  :class="mov.valor >= 0 ? 'item__valor--credito' : 'item__valor--debito'"
                >
                  {{ formatarDinheiro(mov.valor, siglaDaConta(mov.id_conta)) }}
                </span>
                <div class="acoes">
                  <div class="menu-acoes">
                    <button
                      class="btn btn--pequeno"
                      :class="{ 'filtros__item--ativo': menuMovimentoId === mov.id_movimento }"
                      @click="alternarMenuMovimento(mov.id_movimento)"
                    >
                      {{ t('contas.acoes') }} ▾
                    </button>
                    <Teleport to="body">
                    <div v-if="menuMovimentoId === mov.id_movimento" class="menu-fundo" @click.self="fecharMenu">
                    <div class="menu__lista" role="menu">
                      <div class="menu__cabecalho">
                        <span class="menu__titulo">
                          {{ mov.descricao || mov.tipo_operacao }}
                          <small>{{ conta.nome }} · {{ formatarData(mov.data) }} {{ formatarHoraUtc(mov.criado_em) }}</small>
                        </span>
                        <button class="menu__fechar" :aria-label="t('comum.fechar')" @click="fecharMenu">✕</button>
                      </div>
                      <NuxtLink :to="linkMovimento(mov)">{{ t('comum.ver') }}</NuxtLink>
                      <NuxtLink :to="linkMovimento(mov)">{{ t('comum.editar') }}</NuxtLink>
                      <button
                        class="menu__perigo"
                        :disabled="ehProtegido(mov)"
                        :title="ehProtegido(mov) ? t('contas.depositoProtegido') : ''"
                        @click="apagarMovimento(mov)"
                      >
                        {{ t('comum.apagar') }}
                      </button>
                    </div>
                    </div>
                    </Teleport>
                  </div>
                </div>
              </li>
            </ul>
            <p v-else class="vazio">{{ t('contas.semMovimentos') }}</p>
            <Paginacao
              :id="`extrato-por-pagina-${conta.id_conta}`"
              v-model:pagina="paginaExtrato"
              v-model:por-pagina="porPaginaExtrato"
              :total="extratoFiltrado.length"
            />
          </div>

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

  <!-- Modal: atualizar valor atual -->
  <Teleport to="body">
  <div
    v-if="atualizandoValorAtual"
    class="modal-fundo"
    @click.self="!aProcessar && (atualizandoValorAtual = null)"
  >
    <form class="modal" role="dialog" aria-modal="true" data-testid="valor-atual-modal" @submit.prevent="guardarValorAtual">
      <h2>{{ t('contas.atualizarValorAtual') }}</h2>
      <p class="fraco">{{ atualizandoValorAtual.nome }}</p>
      <div class="campo">
        <label for="valor-atual-input">
          {{ t('contas.valorAtualSigla', { sigla: atualizandoValorAtual.sigla_da_moeda }) }}
        </label>
        <CampoNumero
          id="valor-atual-input"
          v-model="valorAtualInput"
        />
      </div>
      <p v-if="erroModal" class="aviso aviso--erro">{{ erroModal }}</p>
      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar" :aria-busy="aProcessar">
          {{ aProcessar ? t('comum.aGuardar') : t('comum.salvar') }}
        </button>
        <button class="btn" type="button" :disabled="aProcessar" @click="atualizandoValorAtual = null">{{ t('comum.cancelar') }}</button>
      </div>
    </form>
  </div>

  </Teleport>

  <!-- Modal: atualizar valor investido -->
  <Teleport to="body">
  <div v-if="investindo" class="modal-fundo" @click.self="!aProcessar && (investindo = null)">
    <form class="modal" role="dialog" aria-modal="true" @submit.prevent="guardarInvestir">
      <h2>{{ t('contas.atualizarValorInvestido') }}</h2>
      <p class="fraco">{{ investindo.nome }}</p>
      <div class="campo">
        <label for="valor-investir-input">
          {{ t('contas.montanteInvestir', { sigla: investindo.sigla_da_moeda }) }}
        </label>
        <CampoNumero
          id="valor-investir-input"
          v-model="valorInvestirInput"
          min="0.01"
        />
        <span class="tom--positivo disponivel-investir" data-testid="disponivel-investir">
          {{ t('contas.disponivelInvestir', { valor: formatarDinheiro(investindo.valor, investindo.sigla_da_moeda) }) }}
        </span>
        <small class="fraco">
          {{ t('contas.descricaoInvestir') }}
        </small>
      </div>
      <p v-if="erroModal" class="aviso aviso--erro">{{ erroModal }}</p>
      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar" :aria-busy="aProcessar">
          {{ aProcessar ? t('comum.aGuardar') : t('contas.atualizarValorInvestido') }}
        </button>
        <button class="btn" type="button" :disabled="aProcessar" @click="investindo = null">{{ t('comum.cancelar') }}</button>
      </div>
    </form>
  </div>

  </Teleport>

  <!-- Modal: resgatar valor investido -->
  <Teleport to="body">
  <div v-if="resgatando" class="modal-fundo" @click.self="!aProcessar && (resgatando = null)">
    <form class="modal" role="dialog" aria-modal="true" @submit.prevent="guardarResgate">
      <h2>{{ t('contas.resgatarValor') }}</h2>
      <p class="fraco">{{ resgatando.nome }}</p>

      <div class="grelha grelha--categorias" style="margin-bottom: 0.75rem">
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('contas.valorInvestido') }}</span>
          <span class="indicador__valor">
            {{ formatarDinheiro(resgatando.valor_investido, resgatando.sigla_da_moeda) }}
          </span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('contas.valorAtual') }}</span>
          <span class="indicador__valor">
            {{ formatarDinheiro(resgatando.valor_atual, resgatando.sigla_da_moeda) }}
          </span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('contas.variacao') }}</span>
          <span
            class="indicador__valor"
            :class="
              resgatando.valor_atual - resgatando.valor_investido >= 0
                ? 'indicador__valor--ok'
                : 'indicador__valor--erro'
            "
          >
            {{ setaVariacao(resgatando.valor_atual - resgatando.valor_investido) }}
            {{ formatarDinheiro(Math.abs(resgatando.valor_atual - resgatando.valor_investido), resgatando.sigla_da_moeda) }}
          </span>
        </div>
      </div>

      <div class="campo">
        <label for="valor-resgate-input">
          {{ t('contas.valorResgatar', { sigla: resgatando.sigla_da_moeda }) }}
        </label>
        <CampoNumero
          id="valor-resgate-input"
          v-model="valorResgateInput"
          min="0.01"
          :max="euroDeCentimos(resgatando.valor_atual)"
        />
        <small class="fraco">
          {{ t('contas.maximoResgate', { valor: formatarDinheiro(resgatando.valor_atual, resgatando.sigla_da_moeda) }) }}
          {{ t('contas.resgatarParteTotal') }}
        </small>
      </div>

      <p v-if="erroModal" class="aviso aviso--erro">{{ erroModal }}</p>
      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar" :aria-busy="aProcessar">
          {{ aProcessar ? t('comum.aGuardar') : t('contas.resgatar') }}
        </button>
        <button class="btn" type="button" :disabled="aProcessar" @click="resgatando = null">{{ t('comum.cancelar') }}</button>
      </div>
    </form>
  </div>
  </Teleport>
  <!-- Popup: ações inseridas de uma conta de investimento (cabeçalho fixo) -->
  <Teleport to="body">
    <div v-if="popupAcoesVisivel && contaDasAcoes" class="modal-fundo" @click.self="fecharAcoes">
      <div
        class="modal modal--acoes"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acoes-popup-titulo"
        data-testid="popup-acoes"
      >
        <div class="modal__cabecalho-fixo" data-testid="cabecalho-acoes">
          <small class="fraco">{{ contaDasAcoes.nome }}</small>
          <div class="extrato__barra">
            <h3 id="acoes-popup-titulo" style="margin: 0">
              {{ t('contas.acoesInseridas') }}
              <span class="badge" data-testid="total-acoes">{{ posicoesPorConta[contaDasAcoes.id_conta]?.length ?? 0 }}</span>
              <small class="fraco" data-testid="total-unidades">
                · {{ t('contas.totalUnidades', { quantidade: formatarNumero(totalUnidades(contaDasAcoes.id_conta), 4) }) }}
              </small>
            </h3>
            <div class="acoes">
              <BotoesPdf
                :gerar="() => gerarPdfAcoes(contaDasAcoes!)"
                :nome="nomeAnalise(`acoes-${contaDasAcoes.id_conta}`)"
              />
              <button class="btn btn--pequeno" type="button" data-testid="fechar-acoes" @click="fecharAcoes">
                {{ t('comum.fechar') }}
              </button>
            </div>
          </div>
          <div class="extrato__filtro">
            <input
              v-model="pesquisaAcoes"
              type="search"
              data-testid="pesquisa-acoes"
              :aria-label="t('contas.pesquisarAcoes')"
              :placeholder="t('contas.pesquisarAcoes')"
            />
            <button v-if="pesquisaAcoes" class="btn btn--pequeno" type="button" @click="pesquisaAcoes = ''">
              {{ t('comum.limpar') }}
            </button>
          </div>
        </div>
        <p v-if="!acoesFiltradas.length" class="fraco" data-testid="acoes-sem-resultados">
          {{ t('contas.semAcoesPesquisa') }}
        </p>
        <ul v-else class="lista" data-testid="lista-acoes">
          <li
            v-for="posicao in acoesPaginadas"
            :key="posicao.id_posicao"
            class="item"
            data-testid="acao"
          >
            <span class="item__principal">
              <span>
                {{ posicao.nome || posicao.ticker }}
                <span class="badge">{{ posicao.tipo }}</span>
                <span v-if="acaoNoutraMoeda(posicao)" class="badge" data-testid="acao-moeda">
                  {{ siglaDaAcao(posicao) }}
                </span>
              </span>
              <small v-if="acaoNoutraMoeda(posicao)" class="fraco" data-testid="acao-cambio">
                {{ t('contas.taxaCambio') }}: {{ textoCambio(posicao) }}
              </small>
              <small>
                <template v-if="posicao.industria">{{ posicao.industria }} · </template>
                {{ formatarNumero(posicao.quantidade, 4) }} {{ t('contas.unidades') }}
              </small>
              <small v-if="posicao.pais || textoBolsa(posicao)" class="fraco" data-testid="acao-bolsa">
                <template v-if="posicao.pais">{{ t('contas.pais') }}: {{ nomePais(posicao.pais, lingua) }}</template>
                <template v-if="posicao.pais && textoBolsa(posicao)"> · </template>
                <template v-if="textoBolsa(posicao)">{{ t('contas.bolsa') }}: {{ textoBolsa(posicao) }}</template>
              </small>
              <small
                v-if="
                  posicao.preco_medio !== null ||
                  posicao.preco_ultimo !== null ||
                  posicao.preco_venda_hoje !== null ||
                  posicao.estrategia ||
                  posicao.capitalizacao
                "
                data-testid="acao-estrategia"
              >
                <template v-if="posicao.preco_medio !== null">
                  {{ t('contas.precoMedio') }}: {{ valorDaAcao(posicao.preco_medio, posicao) }} ·
                </template>
                <template v-if="posicao.preco_ultimo !== null">
                  <span data-testid="acao-preco-ultimo-lista">{{ t('contas.precoUltimo') }}: {{ valorDaAcao(posicao.preco_ultimo, posicao) }}</span> ·
                </template>
                <template v-if="variacaoDaAcao(posicao)">
                  <span data-testid="acao-variacao-lista">
                    {{ t('contas.variacaoPreco') }}:
                    <span :class="classeVariacao(posicao)">{{ textoVariacaoAcao(posicao) }}</span>
                  </span> ·
                </template>
                <template v-if="posicao.preco_venda_hoje !== null">
                  {{ t('contas.paqvhCurto') }}: {{ valorDaAcao(posicao.preco_venda_hoje, posicao) }} ·
                </template>
                <span v-if="posicao.estrategia" class="badge">{{ textoEstrategia(posicao.estrategia) }}</span>
                <span v-if="posicao.capitalizacao" class="badge" data-testid="acao-capitalizacao">{{ posicao.capitalizacao }}</span>
              </small>
            </span>
            <div class="acoes">
              <button
                class="btn btn--pequeno"
                type="button"
                data-testid="ver-acao"
                @click="acaoAVer = posicao"
              >
                {{ t('comum.ver') }}
              </button>
              <button
                class="btn btn--pequeno"
                type="button"
                data-testid="editar-acao"
                @click="editarAcao(posicao)"
              >
                {{ t('comum.editar') }}
              </button>
              <NuxtLink
                class="btn btn--pequeno"
                :to="`/contas/transferir-acoes?id_conta=${contaDasAcoes.id_conta}&id_posicao=${posicao.id_posicao}`"
              >
                {{ t('contas.transferir') }}
              </NuxtLink>
              <button class="btn btn--pequeno btn--perigo" @click="apagarPosicao(posicao)">
                {{ t('comum.remover') }}
              </button>
            </div>
          </li>
        </ul>
        <Paginacao
          :id="`acoes-por-pagina-${contaDasAcoes.id_conta}`"
          v-model:pagina="paginaAcoes"
          v-model:por-pagina="porPaginaAcoes"
          :total="acoesFiltradas.length"
        />
      </div>
    </div>
  </Teleport>
  <!-- Modal: ver ação (posição) -->
  <Teleport to="body">
    <div v-if="acaoAVer" class="modal-fundo" @click.self="acaoAVer = null">
      <div
        class="modal modal--detalhe"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acao-detalhe-titulo"
        data-testid="acao-detalhe"
      >
        <h2 id="acao-detalhe-titulo">{{ t('contas.detalheAcao') }}</h2>
        <dl class="detalhe">
          <div class="detalhe__linha">
            <dt>{{ t('contas.nomeAtivo') }}</dt>
            <dd>{{ acaoAVer.nome || acaoAVer.ticker }}</dd>
          </div>
          <div v-if="acaoAVer.nome && acaoAVer.ticker && acaoAVer.ticker !== acaoAVer.nome" class="detalhe__linha">
            <dt>{{ t('contas.ticker') }}</dt>
            <dd>{{ acaoAVer.ticker }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.tipoProduto') }}</dt>
            <dd><span class="badge">{{ acaoAVer.tipo }}</span></dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.industria') }}</dt>
            <dd>{{ acaoAVer.industria || '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.quantidade') }}</dt>
            <dd>{{ formatarNumero(acaoAVer.quantidade, 4) }} {{ t('contas.unidades') }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.dataDeCompra') }}</dt>
            <dd>{{ acaoAVer.data_compra ? formatarData(acaoAVer.data_compra) : '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.isin') }}</dt>
            <dd>{{ acaoAVer.isin || '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.moedaAtivo') }}</dt>
            <dd data-testid="acao-moeda-detalhe">{{ siglaDaAcao(acaoAVer) }}</dd>
          </div>
          <div v-if="acaoNoutraMoeda(acaoAVer)" class="detalhe__linha">
            <dt>{{ t('contas.taxaCambio') }}</dt>
            <dd data-testid="acao-cambio-detalhe">{{ textoCambio(acaoAVer) }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.precoMedio') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-preco-medio">{{ valorDaAcao(acaoAVer.preco_medio, acaoAVer) }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.precoUltimo') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-preco-ultimo">{{ valorDaAcao(acaoAVer.preco_ultimo, acaoAVer) }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt :title="t('contas.variacaoPrecoAjuda')">{{ t('contas.variacaoPreco') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-variacao" :class="classeVariacao(acaoAVer)">{{ textoVariacaoAcao(acaoAVer) }}</dd>
          </div>
          <div v-if="resultadoAtual(acaoAVer) !== null" class="detalhe__linha">
            <dt>{{ t('contas.resultadoAtual') }}</dt>
            <dd
              data-testid="acao-resultado-atual"
              :class="resultadoAtual(acaoAVer)! >= 0 ? 'saldo-conta__valor--positivo' : 'saldo-conta__valor--negativo'"
            >
              {{ valorDaAcao(resultadoAtual(acaoAVer), acaoAVer) }}
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt :title="t('contas.paqvh')">{{ t('contas.paqvh') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-paqvh">{{ valorDaAcao(acaoAVer.preco_venda_hoje, acaoAVer) }}</dd>
          </div>
          <div v-if="resultadoPotencial(acaoAVer) !== null" class="detalhe__linha">
            <dt>{{ t('contas.resultadoPotencial') }}</dt>
            <dd
              data-testid="acao-resultado-potencial"
              :class="resultadoPotencial(acaoAVer)! >= 0 ? 'saldo-conta__valor--positivo' : 'saldo-conta__valor--negativo'"
            >
              {{ valorDaAcao(resultadoPotencial(acaoAVer), acaoAVer) }}
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.estrategia') }}</dt>
            <dd data-testid="acao-estrategia-detalhe">
              <span v-if="acaoAVer.estrategia" class="badge">{{ textoEstrategia(acaoAVer.estrategia) }}</span>
              <template v-else>—</template>
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.capitalizacao') }}</dt>
            <dd data-testid="acao-capitalizacao-detalhe">
              <span v-if="acaoAVer.capitalizacao" class="badge">{{ acaoAVer.capitalizacao }}</span>
              <template v-else>—</template>
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.paisCotacao') }}</dt>
            <dd data-testid="acao-pais">{{ acaoAVer.pais ? nomePais(acaoAVer.pais, lingua) : '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.bolsaNome') }}</dt>
            <dd data-testid="acao-bolsa-nome">{{ acaoAVer.bolsa_nome || '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.bolsaCodigo') }}</dt>
            <dd data-testid="acao-bolsa-codigo">{{ acaoAVer.bolsa_codigo || '—' }}</dd>
          </div>
          <div v-if="contaDaAcaoAVer" class="detalhe__linha">
            <dt>{{ t('contas.contaInvestimento') }}</dt>
            <dd>
              {{ contaDaAcaoAVer.nome }}<template v-if="ibanVisivel(contaDaAcaoAVer)"> · {{ ibanVisivel(contaDaAcaoAVer) }}</template>
              · {{ contaDaAcaoAVer.sigla_da_moeda }}
            </dd>
          </div>
        </dl>
        <div class="acoes">
          <button class="btn" type="button" @click="acaoAVer = null">{{ t('comum.fechar') }}</button>
          <NuxtLink
            class="btn"
            :to="`/contas/transferir-acoes?id_conta=${acaoAVer.id_conta}&id_posicao=${acaoAVer.id_posicao}`"
          >
            {{ t('contas.transferir') }}
          </NuxtLink>
          <button class="btn btn--primario" type="button" data-testid="editar-acao-detalhe" @click="editarAcao(acaoAVer)">
            {{ t('comum.editar') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
  <!-- Popup: editar ação (ao guardar ou cancelar volta ao popup das ações) -->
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
