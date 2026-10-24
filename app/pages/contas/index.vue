<script setup lang="ts">
import type { Conta, Gasto, Movimento, PosicaoInvestimento, Rendimento } from '~/types/dominio'

const contas = useRecursos<Conta>('contas')
const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')
const movimentos = useRecursos<Movimento>('movimentos')
const gastos = useRecursos<Gasto>('gastos')
const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: lista, refresh } = await useFetch<Conta[]>('/api/recursos/contas')
const { data: listaPosicoes, refresh: refreshPosicoes } = await useFetch<PosicaoInvestimento[]>(
  '/api/recursos/posicoes-investimento',
)
const { data: listaMovimentos, refresh: refreshMovimentos } = await useFetch<Movimento[]>(
  '/api/recursos/movimentos',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

/** Ordem de apresentação das categorias de conta. */
const ORDEM_TIPOS = ['Ordem', 'Poupança', 'Investimento', 'Refeição']

/** Título de cada categoria de conta. */
const TITULOS_TIPO: Record<string, string> = {
  Ordem: 'Conta à Ordem',
  Poupança: 'Conta Poupança',
  Investimento: 'Conta Poupança Investimento',
  Refeição: 'Conta Refeição',
}

/** Total por tipo de conta (0 quando não existem contas dessa categoria). */
const totalPorTipo = computed(() => {
  const totais: Record<string, number> = {}
  for (const tipo of ORDEM_TIPOS) totais[tipo] = 0
  for (const conta of lista.value ?? []) {
    totais[conta.tipo_de_conta] = (totais[conta.tipo_de_conta] ?? 0) + conta.valor
  }
  return totais
})

const totalGeral = computed(() =>
  (lista.value ?? []).reduce((soma, conta) => soma + conta.valor, 0),
)

/** Moeda de apresentação: a mais comum entre as contas (ou EUR por omissão). */
const sigla = computed(() => {
  const contas = lista.value ?? []
  if (!contas.length) return MOEDA_PADRAO
  const contagem: Record<string, number> = {}
  for (const conta of contas) {
    contagem[conta.sigla_da_moeda] = (contagem[conta.sigla_da_moeda] ?? 0) + 1
  }
  return Object.entries(contagem).sort((a, b) => b[1] - a[1])[0][0]
})

/** Contas agrupadas por tipo. */
const contasPorTipo = computed(() => {
  const mapa: Record<string, Conta[]> = {}
  for (const conta of lista.value ?? []) {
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
  return mapa
})

// --- atualizar valor atual (carteira de investimento) -----------------------

const atualizandoValorAtual = ref<Conta | null>(null)
const valorAtualInput = ref(0)

function abrirAtualizarValorAtual(conta: Conta) {
  fecharMenu()
  atualizandoValorAtual.value = conta
  valorAtualInput.value = euroDeCentimos(conta.valor_atual)
}

async function guardarValorAtual() {
  const conta = atualizandoValorAtual.value
  if (!conta) return
  erro.value = ''
  sucesso.value = ''
  aProcessar.value = true
  try {
    await contas.atualizar(conta.id_conta, { valor_atual: paraCentimos(valorAtualInput.value) })
    await refresh()
    sucesso.value = 'Valor atual atualizado.'
    atualizandoValorAtual.value = null
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

// --- investir em ações -------------------------------------------------------

const investindo = ref<Conta | null>(null)
const valorInvestirInput = ref(0)
const erroInvestir = ref('')

function abrirInvestir(conta: Conta) {
  fecharMenu()
  investindo.value = conta
  valorInvestirInput.value = 0
  erroInvestir.value = ''
}

async function guardarInvestir() {
  const conta = investindo.value
  if (!conta) return
  erro.value = ''
  sucesso.value = ''
  erroInvestir.value = ''
  aProcessar.value = true
  try {
    await $fetch('/api/investir', {
      method: 'POST',
      body: {
        id_conta: conta.id_conta,
        valor: paraCentimos(valorInvestirInput.value),
        data: dataHoje(),
      },
    })
    await refresh()
    sucesso.value = 'Investimento registado.'
    investindo.value = null
  } catch (e) {
    erroInvestir.value = mensagemDeErro(e)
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
}

async function guardarResgate() {
  const conta = resgatando.value
  if (!conta) return
  erro.value = ''
  sucesso.value = ''

  const valor = paraCentimos(valorResgateInput.value)
  if (valor <= 0) {
    erro.value = 'O valor a resgatar tem de ser maior que zero.'
    return
  }
  if (valor > conta.valor_atual) {
    erro.value = 'O valor a resgatar não pode exceder o valor atual.'
    return
  }

  aProcessar.value = true
  try {
    await $fetch('/api/resgatar', {
      method: 'POST',
      body: {
        id_conta: conta.id_conta,
        data: dataHoje(),
        valor,
      },
    })
    await refresh()
    sucesso.value = 'Valor investido resgatado.'
    resgatando.value = null
  } catch (e) {
    erro.value = mensagemDeErro(e)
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

/** Movimentos agrupados por conta, ordenados do mais recente para o mais antigo. */
const movimentosPorConta = computed(() => {
  const mapa: Record<number, Movimento[]> = {}
  for (const mov of listaMovimentos.value ?? []) {
    mapa[mov.id_conta] = [...(mapa[mov.id_conta] ?? []), mov]
  }
  for (const chave of Object.keys(mapa)) {
    mapa[Number(chave)].sort((a, b) =>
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
const movimentosProtegidos = computed(() => {
  const porConta = new Map<number, Movimento[]>()
  for (const mov of listaMovimentos.value ?? []) {
    porConta.set(mov.id_conta, [...(porConta.get(mov.id_conta) ?? []), mov])
  }

  const protegidos = new Set<number>()
  for (const movs of porConta.values()) {
    // Ordena pela ordem de inserção (id = ordem do registo).
    const ordenados = [...movs].sort((a, b) => a.id_movimento - b.id_movimento)
    // Percorre do fim para o início, acumulando o net dos movimentos seguintes.
    let netPosterior = 0
    for (let i = ordenados.length - 1; i >= 0; i--) {
      const mov = ordenados[i]
      if (mov.valor > 0 && netPosterior < 0) protegidos.add(mov.id_movimento)
      netPosterior += mov.valor
    }
  }
  return protegidos
})

function ehProtegido(mov: Movimento): boolean {
  return movimentosProtegidos.value.has(mov.id_movimento)
}

function alternarExtrato(idConta: number) {
  extratoAberto.value = extratoAberto.value === idConta ? null : idConta
}

// --- menu de ações da conta --------------------------------------------------

const menuAbertoId = ref<number | null>(null)
const menuMovimentoId = ref<number | null>(null)

function alternarMenu(idConta: number) {
  menuMovimentoId.value = null
  menuAbertoId.value = menuAbertoId.value === idConta ? null : idConta
}

function alternarMenuMovimento(idMovimento: number) {
  menuAbertoId.value = null
  menuMovimentoId.value = menuMovimentoId.value === idMovimento ? null : idMovimento
}

function fecharMenu() {
  menuAbertoId.value = null
  menuMovimentoId.value = null
}

function aoClicarFora(evento: MouseEvent) {
  const alvo = evento.target as HTMLElement | null
  if (alvo && !alvo.closest('.menu-acoes')) fecharMenu()
}

onMounted(() => document.addEventListener('click', aoClicarFora))
onBeforeUnmount(() => document.removeEventListener('click', aoClicarFora))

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

async function apagarMovimento(mov: Movimento) {
  fecharMenu()
  if (ehProtegido(mov)) return
  const rotulo = mov.descricao || mov.tipo_operacao
  const alvo =
    mov.origem === 'Gasto' ? 'gasto' : mov.origem === 'Rendimento' ? 'rendimento' : 'movimento'
  if (!(await confirmar(`Apagar o ${alvo} “${rotulo}”?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    if (mov.origem === 'Gasto') {
      await gastos.remover(mov.origem_id as number)
    } else if (mov.origem === 'Rendimento') {
      await rendimentos.remover(mov.origem_id as number)
    } else {
      await movimentos.remover(mov.id_movimento)
    }
    await refreshMovimentos()
    await refresh()
    sucesso.value = 'Apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagar(conta: Conta) {
  fecharMenu()
  if (!(await confirmar(`Apagar a conta “${conta.nome}”?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await contas.remover(conta.id_conta)
    await refresh()
    sucesso.value = 'Conta apagada.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagarPosicao(posicao: PosicaoInvestimento) {
  if (!(await confirmar(`Remover a posição “${posicao.ticker}”?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await posicoes.remover(posicao.id_posicao)
    await refreshPosicoes()
    sucesso.value = 'Posição removida.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

/** Seta direcional da variação: ↑ positivo, ↓ negativo, → neutro. */
function setaVariacao(valor: number): string {
  if (valor > 0) return '↑'
  if (valor < 0) return '↓'
  return '→'
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Resumo por categoria</h2>
    </div>

    <div class="grelha grelha--categorias">
      <div v-for="tipo in ORDEM_TIPOS" :key="tipo" class="indicador">
        <span class="indicador__rotulo">{{ tipo }}</span>
        <span class="indicador__valor">{{ formatarDinheiro(totalPorTipo[tipo] ?? 0, sigla) }}</span>
      </div>
    </div>

    <div class="resumo-total">
      <span class="indicador__rotulo">Total geral</span>
      <span class="resumo-total__valor">{{ formatarDinheiro(totalGeral, sigla) }}</span>
    </div>
  </section>

  <section class="cartao">
    <div v-for="tipo in ORDEM_TIPOS" :key="tipo" class="grupo-contas">
      <h2>{{ TITULOS_TIPO[tipo] }}</h2>

      <ul v-if="contasPorTipo[tipo]?.length" class="lista">
        <li v-for="conta in contasPorTipo[tipo]" :key="conta.id_conta" class="item">
          <span class="item__principal">
            <span>
              {{ conta.nome }}
              <span v-if="conta.subtipo_de_conta" class="badge">{{ conta.subtipo_de_conta }}</span>
            </span>
            <small>
              {{ conta.iban_id }} · {{ conta.moeda }}
              <template v-if="conta.tipo_de_conta === 'Poupança' && conta.id_conta_mae">
                · ligada a {{ nomeDaConta(conta.id_conta_mae) }}
              </template>
            </small>
          </span>
          <span class="item__valor">{{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}</span>
          <div class="acoes">
            <button class="btn btn--pequeno" @click="alternarExtrato(conta.id_conta)">
              {{ extratoAberto === conta.id_conta ? 'Fechar' : 'Extrato' }}
            </button>
            <div class="menu-acoes">
              <button
                class="btn btn--pequeno"
                :class="{ 'filtros__item--ativo': menuAbertoId === conta.id_conta }"
                @click="alternarMenu(conta.id_conta)"
              >
                Ações ▾
              </button>
              <div v-if="menuAbertoId === conta.id_conta" class="menu__lista">
                <NuxtLink :to="`/contas/inserir?id=${conta.id_conta}`">Editar</NuxtLink>
                <template v-if="ehContaInvestimento(conta)">
                  <NuxtLink
                    v-if="(conta.valor_investido ?? 0) > 0"
                    :to="`/contas/inserir?tipo=Investimento&id_conta=${conta.id_conta}`"
                  >
                    Inserir ações
                  </NuxtLink>
                  <span
                    v-else
                    class="menu__desabilitado"
                    title="Atualiza primeiro o valor investido"
                  >
                    Inserir ações
                  </span>
                </template>
                <NuxtLink
                  v-else
                  :to="`/contas/movimentar?operacao=deposito&id_conta=${conta.id_conta}`"
                >
                  Depositar
                </NuxtLink>
                <button
                  v-if="ehContaInvestimento(conta)"
                  :disabled="(conta.valor ?? 0) <= 0"
                  :title="(conta.valor ?? 0) <= 0 ? 'Sem saldo para investir' : ''"
                  @click="abrirInvestir(conta)"
                >
                  {{ simboloDeMoeda(conta.sigla_da_moeda) }} Investir / Reforçar Investimento
                </button>
                <button
                  v-if="ehContaInvestimento(conta)"
                  :disabled="(conta.valor_investido ?? 0) <= 0"
                  :title="(conta.valor_investido ?? 0) <= 0 ? 'Investe primeiro para atualizar o valor atual' : ''"
                  @click="abrirAtualizarValorAtual(conta)"
                >
                  {{ simboloDeMoeda(conta.sigla_da_moeda) }} Atualizar valor atual
                </button>
                <button
                  v-if="ehContaInvestimento(conta)"
                  :disabled="(conta.valor_atual ?? 0) <= 0"
                  :title="(conta.valor_atual ?? 0) <= 0 ? 'Atualiza primeiro o valor atual' : ''"
                  @click="abrirResgate(conta)"
                >
                  {{ simboloDeMoeda(conta.sigla_da_moeda) }} Resgatar valor investido
                </button>
                <template v-if="conta.tipo_de_conta !== 'Refeição'">
                  <NuxtLink
                    v-if="(conta.valor ?? 0) > 0"
                    :to="`/contas/movimentar?operacao=transferencia&origem=${conta.id_conta}`"
                  >
                    {{ simboloDeMoeda(conta.sigla_da_moeda) }} Transferir
                  </NuxtLink>
                  <span v-else class="menu__desabilitado" title="Sem saldo para transferir">
                    {{ simboloDeMoeda(conta.sigla_da_moeda) }} Transferir
                  </span>
                </template>
                <button class="menu__perigo" @click="apagar(conta)">Apagar</button>
              </div>
            </div>
          </div>

          <div v-if="extratoAberto === conta.id_conta" class="extrato">
            <div class="extrato__barra">
              <NuxtLink
                class="btn btn--pequeno btn--primario"
                :to="`/contas/movimento-inserir?id_conta=${conta.id_conta}`"
              >
                Novo movimento
              </NuxtLink>

              <div class="filtros">
                <button
                  v-for="opcao in [
                    { valor: 'todos', rotulo: 'Todos' },
                    { valor: 'dia', rotulo: 'Dia' },
                    { valor: 'mes', rotulo: 'Mês' },
                    { valor: 'ano', rotulo: 'Ano' },
                  ]"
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
              <input v-else-if="filtroModo === 'mes'" v-model="filtroMes" type="month" />
              <select v-else-if="filtroModo === 'ano'" v-model="filtroAno">
                <option value="" disabled>Escolhe o ano</option>
                <option v-for="ano in anosDisponiveis" :key="ano" :value="ano">{{ ano }}</option>
              </select>
              <button class="btn btn--pequeno" @click="limparFiltro">Limpar</button>
            </div>

            <ul v-if="extratoFiltrado.length" class="lista">
              <li v-for="mov in extratoFiltrado" :key="mov.id_movimento" class="item">
                <span class="item__principal">
                  <span>
                    {{ mov.descricao || mov.tipo_operacao }}
                    <span v-if="mov.origem" class="badge">{{ mov.origem }}</span>
                  </span>
                  <small>
                    {{ mov.tipo_operacao }} · {{ formatarData(mov.data) }} · saldo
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
                      Ações ▾
                    </button>
                    <div v-if="menuMovimentoId === mov.id_movimento" class="menu__lista">
                      <NuxtLink :to="linkMovimento(mov)">Ver</NuxtLink>
                      <NuxtLink :to="linkMovimento(mov)">Editar</NuxtLink>
                      <button
                        class="menu__perigo"
                        :disabled="ehProtegido(mov)"
                        :title="ehProtegido(mov) ? 'Há gastos posteriores que dependem deste depósito' : ''"
                        @click="apagarMovimento(mov)"
                      >
                        Apagar
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            </ul>
            <p v-else class="vazio">Sem movimentos nesta conta.</p>
          </div>

          <div v-if="ehContaInvestimento(conta)" class="extrato">
            <ul v-if="posicoesPorConta[conta.id_conta]?.length" class="lista">
              <li
                v-for="posicao in posicoesPorConta[conta.id_conta]"
                :key="posicao.id_posicao"
                class="item"
              >
                <span class="item__principal">
                  <span>
                    {{ posicao.ticker }}
                    <span class="badge">{{ posicao.tipo }}</span>
                  </span>
                  <small>
                    <template v-if="posicao.nome">{{ posicao.nome }} · </template>
                    <template v-if="posicao.industria">{{ posicao.industria }} · </template>
                    {{ formatarNumero(posicao.quantidade, 4) }} un
                  </small>
                </span>
                <div class="acoes">
                  <NuxtLink
                    class="btn btn--pequeno"
                    :to="`/contas/posicao-inserir?id=${posicao.id_posicao}`"
                  >
                    Editar
                  </NuxtLink>
                  <button class="btn btn--pequeno btn--perigo" @click="apagarPosicao(posicao)">
                    Remover
                  </button>
                </div>
              </li>
            </ul>
            <p v-else class="vazio">Sem posições nesta conta.</p>

            <div class="grelha" style="margin-top: 0.75rem">
              <div class="indicador">
                <span class="indicador__rotulo">Valor investido</span>
                <span class="indicador__valor">
                  {{ formatarDinheiro(conta.valor_investido, conta.sigla_da_moeda) }}
                </span>
              </div>
              <div class="indicador">
                <span class="indicador__rotulo">Valor atual</span>
                <span class="indicador__valor">
                  {{ formatarDinheiro(conta.valor_atual, conta.sigla_da_moeda) }}
                </span>
              </div>
              <div class="indicador">
                <span class="indicador__rotulo">Variação</span>
                <span
                  class="indicador__valor"
                  :class="
                    conta.valor_atual - conta.valor_investido >= 0
                      ? 'indicador__valor--ok'
                      : 'indicador__valor--erro'
                  "
                >
                  {{ setaVariacao(conta.valor_atual - conta.valor_investido) }}
                  {{ formatarDinheiro(conta.valor_atual - conta.valor_investido, conta.sigla_da_moeda) }}
                </span>
              </div>
            </div>
          </div>
        </li>
      </ul>
      <p v-else class="vazio">Sem contas deste tipo.</p>
    </div>
  </section>

  <!-- Modal: atualizar valor atual -->
  <div
    v-if="atualizandoValorAtual"
    class="modal-fundo"
    @click.self="atualizandoValorAtual = null"
  >
    <div class="modal">
      <h2>Atualizar valor atual</h2>
      <p class="fraco">{{ atualizandoValorAtual.nome }}</p>
      <div class="campo">
        <label for="valor-atual-input">
          Valor atual ({{ atualizandoValorAtual.sigla_da_moeda }})
        </label>
        <input
          id="valor-atual-input"
          v-model.number="valorAtualInput"
          type="number"
          step="0.01"
        />
      </div>
      <div class="acoes">
        <button class="btn btn--primario" type="button" @click="guardarValorAtual">
          Guardar
        </button>
        <button class="btn" type="button" @click="atualizandoValorAtual = null">Cancelar</button>
      </div>
    </div>
  </div>

  <!-- Modal: atualizar valor investido -->
  <div v-if="investindo" class="modal-fundo" @click.self="investindo = null">
    <div class="modal">
      <h2>Atualizar valor investido</h2>
      <p class="fraco">{{ investindo.nome }}</p>
      <div class="campo">
        <label for="valor-investir-input">
          Montante a investir ({{ investindo.sigla_da_moeda }})
        </label>
        <input
          id="valor-investir-input"
          v-model.number="valorInvestirInput"
          type="number"
          step="0.01"
          min="0.01"
        />
        <small class="fraco">
          Este valor é retirado do valor líquido e acrescentado ao valor investido.
        </small>
      </div>
      <p v-if="erroInvestir" class="aviso aviso--erro">{{ erroInvestir }}</p>
      <div class="acoes">
        <button class="btn btn--primario" type="button" @click="guardarInvestir">
          Atualizar valor investido
        </button>
        <button class="btn" type="button" @click="investindo = null">Cancelar</button>
      </div>
    </div>
  </div>

  <!-- Modal: resgatar valor investido -->
  <div v-if="resgatando" class="modal-fundo" @click.self="resgatando = null">
    <div class="modal">
      <h2>Resgatar valor investido</h2>
      <p class="fraco">{{ resgatando.nome }}</p>

      <div class="grelha grelha--categorias" style="margin-bottom: 0.75rem">
        <div class="indicador">
          <span class="indicador__rotulo">Valor investido</span>
          <span class="indicador__valor">
            {{ formatarDinheiro(resgatando.valor_investido, resgatando.sigla_da_moeda) }}
          </span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">Valor atual</span>
          <span class="indicador__valor">
            {{ formatarDinheiro(resgatando.valor_atual, resgatando.sigla_da_moeda) }}
          </span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">Variação</span>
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
          Valor a resgatar ({{ resgatando.sigla_da_moeda }})
        </label>
        <input
          id="valor-resgate-input"
          v-model.number="valorResgateInput"
          type="number"
          step="0.01"
          min="0.01"
          :max="euroDeCentimos(resgatando.valor_atual)"
        />
        <small class="fraco">
          Máximo: {{ formatarDinheiro(resgatando.valor_atual, resgatando.sigla_da_moeda) }}.
          Podes resgatar uma parte ou a totalidade do valor atual.
        </small>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="button" @click="guardarResgate">Resgatar</button>
        <button class="btn" type="button" @click="resgatando = null">Cancelar</button>
      </div>
    </div>
  </div>
</template>
