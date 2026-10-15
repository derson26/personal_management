<script setup lang="ts">
import type { DepositoDesafio, Desafio } from '~/types/dominio'

useHead({ title: 'Desafios — Personal Management' })

const desafios = useRecursos<Desafio>('desafios')
const depositos = useRecursos<DepositoDesafio>('depositos-desafio')

const { data: lista, refresh } = await useFetch<Desafio[]>('/api/recursos/desafios')
const { data: listaDepositos, refresh: refreshDepositos } =
  await useFetch<DepositoDesafio[]>('/api/recursos/depositos-desafio')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const idEmEdicao = ref<number | null>(null)
const mesAtual = mesAnoAtual()

const agora = new Date()

const form = reactive({
  objetivo_final: 0,
  capital_inicial: 0,
  esforco_mensal: 0,
  mes_inicio: agora.getMonth() + 1,
  ano_inicio: agora.getFullYear(),
  mes_fim: agora.getMonth() + 1,
  ano_fim: agora.getFullYear() + 1,
  saldo_acumulado: 0,
})

const depositosPorDesafio = computed(() => {
  const mapa: Record<number, DepositoDesafio[]> = {}
  for (const deposito of listaDepositos.value ?? []) {
    mapa[deposito.id_desafio] = [...(mapa[deposito.id_desafio] ?? []), deposito]
  }
  return mapa
})

const totalDepositado = computed(() => {
  const mapa: Record<number, number> = {}
  for (const deposito of listaDepositos.value ?? []) {
    mapa[deposito.id_desafio] =
      (mapa[deposito.id_desafio] ?? 0) + deposito.valor_a_depositar
  }
  return mapa
})

function progresso(desafio: Desafio): number {
  if (!desafio.objetivo_final) return 0
  return Math.min(100, Math.round((desafio.saldo_acumulado / desafio.objetivo_final) * 100))
}

function mesesDisponiveis(alvo: {
  mes_inicio: number
  ano_inicio: number
  mes_fim: number
  ano_fim: number
}): number {
  return mesesEntre(alvo.mes_inicio, alvo.ano_inicio, alvo.mes_fim, alvo.ano_fim)
}

/** Rascunho do saldo acumulado por desafio (euros), sincronizado com a lista. */
const saldosEdicao = ref<Record<number, number>>({})

watch(
  lista,
  (atual) => {
    const mapa: Record<number, number> = {}
    for (const desafio of atual ?? []) mapa[desafio.id_desafio] = euroDeCentimos(desafio.saldo_acumulado)
    saldosEdicao.value = mapa
  },
  { immediate: true },
)

function limparFormulario() {
  idEmEdicao.value = null
  form.objetivo_final = 0
  form.capital_inicial = 0
  form.esforco_mensal = 0
  form.mes_inicio = agora.getMonth() + 1
  form.ano_inicio = agora.getFullYear()
  form.mes_fim = agora.getMonth() + 1
  form.ano_fim = agora.getFullYear() + 1
  form.saldo_acumulado = 0
}

function editar(desafio: Desafio) {
  idEmEdicao.value = desafio.id_desafio
  form.objetivo_final = euroDeCentimos(desafio.objetivo_final)
  form.capital_inicial = euroDeCentimos(desafio.capital_inicial)
  form.esforco_mensal = euroDeCentimos(desafio.esforco_mensal)
  form.mes_inicio = desafio.mes_inicio
  form.ano_inicio = desafio.ano_inicio
  form.mes_fim = desafio.mes_fim
  form.ano_fim = desafio.ano_fim
  form.saldo_acumulado = euroDeCentimos(desafio.saldo_acumulado)
}

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (paraCentimos(form.objetivo_final) <= 0) {
    erro.value = 'Define um objetivo final maior que zero.'
    return
  }
  if (mesesDisponiveis(form) <= 0) {
    erro.value = 'A data de fim tem de ser depois da data de início.'
    return
  }

  const corpo = {
    objetivo_final: paraCentimos(form.objetivo_final),
    capital_inicial: paraCentimos(form.capital_inicial),
    esforco_mensal: paraCentimos(form.esforco_mensal),
    mes_inicio: Number(form.mes_inicio),
    ano_inicio: Number(form.ano_inicio),
    mes_fim: Number(form.mes_fim),
    ano_fim: Number(form.ano_fim),
    saldo_acumulado: paraCentimos(form.saldo_acumulado),
  }

  aProcessar.value = true
  try {
    if (idEmEdicao.value) {
      await desafios.atualizar(idEmEdicao.value, corpo)
      sucesso.value = 'Desafio atualizado.'
    } else {
      await desafios.criar(corpo)
      sucesso.value = 'Desafio criado.'
    }
    limparFormulario()
    await refresh()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function apagar(desafio: Desafio) {
  if (!confirm('Apagar este desafio e os depósitos planeados?')) return
  erro.value = ''
  sucesso.value = ''
  try {
    for (const deposito of depositosPorDesafio.value[desafio.id_desafio] ?? []) {
      await depositos.remover(deposito.id_deposito_plano_desafio)
    }
    await desafios.remover(desafio.id_desafio)
    await Promise.all([refresh(), refreshDepositos()])
    sucesso.value = 'Desafio apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

/** Atualiza rapidamente o saldo acumulado (progresso real da poupança). */
async function atualizarSaldo(desafio: Desafio) {
  erro.value = ''
  sucesso.value = ''
  const euros = Number(saldosEdicao.value[desafio.id_desafio] ?? 0)
  try {
    await desafios.atualizar(desafio.id_desafio, { saldo_acumulado: paraCentimos(euros) })
    await refresh()
    sucesso.value = 'Saldo atualizado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

// --- depósitos planeados ---------------------------------------------------

const depositoForm = reactive({
  id_desafio: null as number | null,
  mes_ano_pretacao: mesAtual,
  valor: 0,
})

function abrirDeposito(idDesafio: number) {
  depositoForm.id_desafio = idDesafio
  depositoForm.mes_ano_pretacao = mesAtual
  depositoForm.valor = 0
}

async function adicionarDeposito() {
  erro.value = ''
  sucesso.value = ''

  if (!depositoForm.id_desafio) return
  if (paraCentimos(depositoForm.valor) <= 0) {
    erro.value = 'O valor a depositar tem de ser maior que zero.'
    return
  }

  try {
    await depositos.criar({
      id_desafio: depositoForm.id_desafio,
      mes_ano_pretacao: depositoForm.mes_ano_pretacao
        ? inputParaMesAno(depositoForm.mes_ano_pretacao)
        : null,
      valor_a_depositar: paraCentimos(depositoForm.valor),
    })
    depositoForm.id_desafio = null
    await refreshDepositos()
    sucesso.value = 'Depósito planeado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagarDeposito(deposito: DepositoDesafio) {
  erro.value = ''
  sucesso.value = ''
  try {
    await depositos.remover(deposito.id_deposito_plano_desafio)
    await refreshDepositos()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <section>
    <h1>Desafios financeiros</h1>
    <p class="fraco">
      Define um objetivo, o esforço mensal e o horizonte temporal. O progresso compara o saldo
      acumulado com o objetivo final.
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <form class="cartao" @submit.prevent="guardar">
    <h2>{{ idEmEdicao ? 'Editar desafio' : 'Novo desafio' }}</h2>

    <div class="linha">
      <div class="campo">
        <label for="desafio-objetivo">Objetivo final (€)</label>
        <input id="desafio-objetivo" v-model.number="form.objetivo_final" type="number" step="0.01" min="0.01" />
      </div>
      <div class="campo">
        <label for="desafio-capital">Capital inicial (€)</label>
        <input id="desafio-capital" v-model.number="form.capital_inicial" type="number" step="0.01" min="0" />
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="desafio-esforco">Esforço mensal (€)</label>
        <input id="desafio-esforco" v-model.number="form.esforco_mensal" type="number" step="0.01" min="0" />
      </div>
      <div class="campo">
        <label for="desafio-saldo">Saldo acumulado (€)</label>
        <input id="desafio-saldo" v-model.number="form.saldo_acumulado" type="number" step="0.01" min="0" />
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="desafio-mes-inicio">Mês de início</label>
        <select id="desafio-mes-inicio" v-model.number="form.mes_inicio">
          <option v-for="(nome, indice) in MESES" :key="nome" :value="indice + 1">{{ nome }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="desafio-ano-inicio">Ano de início</label>
        <input id="desafio-ano-inicio" v-model.number="form.ano_inicio" type="number" min="2000" max="2100" />
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="desafio-mes-fim">Mês de fim</label>
        <select id="desafio-mes-fim" v-model.number="form.mes_fim">
          <option v-for="(nome, indice) in MESES" :key="nome" :value="indice + 1">{{ nome }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="desafio-ano-fim">Ano de fim</label>
        <input id="desafio-ano-fim" v-model.number="form.ano_fim" type="number" min="2000" max="2100" />
      </div>
    </div>

    <div class="acoes">
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ idEmEdicao ? 'Guardar alterações' : 'Criar desafio' }}
      </button>
      <button v-if="idEmEdicao" class="btn" type="button" @click="limparFormulario">Cancelar</button>
    </div>
  </form>

  <section v-for="desafio in lista" :key="desafio.id_desafio" class="cartao">
    <div class="cartao__topo">
      <h2>Objetivo {{ formatarDinheiro(desafio.objetivo_final, MOEDA_PADRAO) }}</h2>
      <span class="badge">{{ progresso(desafio) }}%</span>
    </div>

    <span class="progresso"><span :style="{ width: `${progresso(desafio)}%` }" /></span>

    <div class="grelha" style="margin-top: 0.75rem">
      <div class="indicador">
        <span class="indicador__rotulo">Saldo acumulado</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.saldo_acumulado, MOEDA_PADRAO) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Capital inicial</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.capital_inicial, MOEDA_PADRAO) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Esforço mensal</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.esforco_mensal, MOEDA_PADRAO) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Prazo</span>
        <span class="indicador__valor">
          {{ MESES[desafio.mes_inicio - 1] }} {{ desafio.ano_inicio }} →
          {{ MESES[desafio.mes_fim - 1] }} {{ desafio.ano_fim }}
        </span>
        <small class="fraco">{{ mesesDisponiveis(desafio) }} meses</small>
      </div>
    </div>

    <h3 style="margin-top: 1rem">Plano de depósitos</h3>
    <ul v-if="depositosPorDesafio[desafio.id_desafio]?.length" class="lista">
      <li
        v-for="deposito in depositosPorDesafio[desafio.id_desafio]"
        :key="deposito.id_deposito_plano_desafio"
        class="item"
      >
        <span class="item__principal">
          <span>{{ deposito.mes_ano_pretacao ? nomeDoMes(deposito.mes_ano_pretacao) : 'sem mês' }}</span>
        </span>
        <span class="item__valor">
          {{ formatarDinheiro(deposito.valor_a_depositar, MOEDA_PADRAO) }}
        </span>
        <button class="btn btn--pequeno btn--perigo" @click="apagarDeposito(deposito)">
          Remover
        </button>
      </li>
    </ul>
    <p v-else class="vazio">Sem depósitos planeados.</p>

    <p v-if="totalDepositado[desafio.id_desafio]" class="fraco">
      Total planeado: {{ formatarDinheiro(totalDepositado[desafio.id_desafio], MOEDA_PADRAO) }}
    </p>

    <form v-if="depositoForm.id_desafio === desafio.id_desafio" style="margin-top: 0.75rem" @submit.prevent="adicionarDeposito">
      <div class="linha">
        <div class="campo">
          <label>Mês da prestação</label>
          <input v-model="depositoForm.mes_ano_pretacao" type="month" />
        </div>
        <div class="campo">
          <label>Valor (€)</label>
          <input v-model.number="depositoForm.valor" type="number" step="0.01" min="0.01" />
        </div>
      </div>
      <div class="acoes">
        <button class="btn btn--primario" type="submit">Adicionar depósito</button>
        <button class="btn" type="button" @click="depositoForm.id_desafio = null">Cancelar</button>
      </div>
    </form>

    <form style="margin-top: 0.75rem" @submit.prevent="atualizarSaldo(desafio)">
      <div class="campo">
        <label>Atualizar saldo acumulado (€)</label>
        <input
          v-model.number="saldosEdicao[desafio.id_desafio]"
          type="number"
          step="0.01"
          min="0"
        />
      </div>
      <div class="acoes">
        <button class="btn btn--pequeno" type="submit">Guardar saldo</button>
        <button class="btn btn--pequeno" type="button" @click="abrirDeposito(desafio.id_desafio)">
          Planear depósito
        </button>
        <button class="btn btn--pequeno" type="button" @click="editar(desafio)">Editar</button>
        <button class="btn btn--pequeno btn--perigo" type="button" @click="apagar(desafio)">
          Apagar
        </button>
      </div>
    </form>
  </section>

  <p v-if="!lista?.length" class="cartao vazio">
    Ainda sem desafios. Cria o primeiro acima (ex.: fundo de emergência, entrada para casa).
  </p>
</template>
