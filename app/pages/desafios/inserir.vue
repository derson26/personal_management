<script setup lang="ts">
import type { DepositoDesafio, Desafio } from '~/types/dominio'

const route = useRoute()

const desafios = useRecursos<Desafio>('desafios')
const depositos = useRecursos<DepositoDesafio>('depositos-desafio')

const { data: lista } = await useFetch<Desafio[]>('/api/recursos/desafios')
const { data: listaDepositos, refresh: refreshDepositos } = await useFetch<DepositoDesafio[]>(
  '/api/recursos/depositos-desafio',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const mesAtual = mesAnoAtual()
const agora = new Date()

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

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

/** Preenche o formulário quando se edita (?id=). */
watch(
  [id, lista],
  () => {
    const registo = (lista.value ?? []).find((desafio) => desafio.id_desafio === id.value)
    if (!registo) return

    form.objetivo_final = euroDeCentimos(registo.objetivo_final)
    form.capital_inicial = euroDeCentimos(registo.capital_inicial)
    form.esforco_mensal = euroDeCentimos(registo.esforco_mensal)
    form.mes_inicio = registo.mes_inicio
    form.ano_inicio = registo.ano_inicio
    form.mes_fim = registo.mes_fim
    form.ano_fim = registo.ano_fim
    form.saldo_acumulado = euroDeCentimos(registo.saldo_acumulado)
  },
  { immediate: true },
)

function mesesDisponiveis(alvo: {
  mes_inicio: number
  ano_inicio: number
  mes_fim: number
  ano_fim: number
}): number {
  return mesesEntre(alvo.mes_inicio, alvo.ano_inicio, alvo.mes_fim, alvo.ano_fim)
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
    if (id.value !== null) {
      await desafios.atualizar(id.value, corpo)
    } else {
      await desafios.criar(corpo)
    }
    await navigateTo('/desafios')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

// --- depósitos planeados (só em modo de edição) ----------------------------

const depositoForm = reactive({
  mes_ano_pretacao: mesAtual,
  valor: 0,
})

const depositosDoDesafio = computed(() =>
  (listaDepositos.value ?? []).filter((deposito) => deposito.id_desafio === id.value),
)

const totalPendente = computed(() =>
  depositosDoDesafio.value
    .filter((deposito) => !deposito.realizado)
    .reduce((soma, deposito) => soma + deposito.valor_a_depositar, 0),
)

const totalRealizado = computed(() =>
  depositosDoDesafio.value
    .filter((deposito) => deposito.realizado)
    .reduce((soma, deposito) => soma + deposito.valor_a_depositar, 0),
)

async function adicionarDeposito() {
  erro.value = ''
  sucesso.value = ''

  if (id.value === null) return
  if (paraCentimos(depositoForm.valor) <= 0) {
    erro.value = 'O valor a depositar tem de ser maior que zero.'
    return
  }

  try {
    await depositos.criar({
      id_desafio: id.value,
      mes_ano_pretacao: depositoForm.mes_ano_pretacao
        ? inputParaMesAno(depositoForm.mes_ano_pretacao)
        : null,
      valor_a_depositar: paraCentimos(depositoForm.valor),
    })
    depositoForm.valor = 0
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

async function marcarRealizado(deposito: DepositoDesafio) {
  erro.value = ''
  sucesso.value = ''
  try {
    await depositos.atualizar(deposito.id_deposito_plano_desafio, { realizado: 1 })
    await refreshDepositos()
    sucesso.value = 'Depósito marcado como realizado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function desfazerRealizado(deposito: DepositoDesafio) {
  erro.value = ''
  sucesso.value = ''
  try {
    await depositos.atualizar(deposito.id_deposito_plano_desafio, { realizado: 0 })
    await refreshDepositos()
    sucesso.value = 'Depósito reposto como pendente.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? 'Editar desafio' : 'Novo desafio' }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="desafio-objetivo">Objetivo final (€)</label>
          <input
            id="desafio-objetivo"
            v-model.number="form.objetivo_final"
            type="number"
            step="0.01"
            min="0.01"
          />
        </div>
        <div class="campo">
          <label for="desafio-capital">Capital inicial (€)</label>
          <input
            id="desafio-capital"
            v-model.number="form.capital_inicial"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="desafio-esforco">Esforço mensal (€)</label>
          <input
            id="desafio-esforco"
            v-model.number="form.esforco_mensal"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
        <div class="campo">
          <label for="desafio-saldo">Saldo acumulado (€)</label>
          <input
            id="desafio-saldo"
            v-model.number="form.saldo_acumulado"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="desafio-mes-inicio">Mês de início</label>
          <select id="desafio-mes-inicio" v-model.number="form.mes_inicio">
            <option v-for="(nome, indice) in MESES" :key="nome" :value="indice + 1">
              {{ nome }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="desafio-ano-inicio">Ano de início</label>
          <input
            id="desafio-ano-inicio"
            v-model.number="form.ano_inicio"
            type="number"
            min="2000"
            max="2100"
          />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="desafio-mes-fim">Mês de fim</label>
          <select id="desafio-mes-fim" v-model.number="form.mes_fim">
            <option v-for="(nome, indice) in MESES" :key="nome" :value="indice + 1">
              {{ nome }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="desafio-ano-fim">Ano de fim</label>
          <input
            id="desafio-ano-fim"
            v-model.number="form.ano_fim"
            type="number"
            min="2000"
            max="2100"
          />
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ aProcessar ? 'A guardar…' : emEdicao ? 'Guardar alterações' : 'Criar desafio' }}
        </button>
        <NuxtLink class="btn" to="/desafios">Ver desafios</NuxtLink>
      </div>
    </form>
  </section>

  <section v-if="emEdicao" id="depositos" class="cartao">
    <h2>Plano de depósitos</h2>

    <ul v-if="depositosDoDesafio.length" class="lista">
      <li
        v-for="deposito in depositosDoDesafio"
        :key="deposito.id_deposito_plano_desafio"
        class="item"
      >
        <span class="item__principal">
          <span>
            {{ deposito.mes_ano_pretacao ? nomeDoMes(deposito.mes_ano_pretacao) : 'sem mês' }}
            <span class="badge" :class="deposito.realizado ? 'badge--ativo' : 'badge--anterior'">
              {{ deposito.realizado ? '✓ realizado' : 'pendente' }}
            </span>
          </span>
        </span>
        <span class="item__valor">
          {{ formatarDinheiro(deposito.valor_a_depositar, MOEDA_PADRAO) }}
        </span>
        <div class="acoes">
          <button
            v-if="!deposito.realizado"
            class="btn btn--pequeno"
            @click="marcarRealizado(deposito)"
          >
            Realizar
          </button>
          <button v-else class="btn btn--pequeno" @click="desfazerRealizado(deposito)">
            Desfazer
          </button>
          <button class="btn btn--pequeno btn--perigo" @click="apagarDeposito(deposito)">
            Remover
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="vazio">Sem depósitos planeados.</p>

    <p v-if="totalPendente" class="fraco">
      Total pendente: {{ formatarDinheiro(totalPendente, MOEDA_PADRAO) }}
    </p>
    <p v-if="totalRealizado" class="fraco">
      Total realizado: {{ formatarDinheiro(totalRealizado, MOEDA_PADRAO) }}
    </p>

    <form style="margin-top: 0.75rem" @submit.prevent="adicionarDeposito">
      <div class="linha">
        <div class="campo">
          <label for="deposito-mes">Mês da prestação</label>
          <input id="deposito-mes" v-model="depositoForm.mes_ano_pretacao" type="month" />
        </div>
        <div class="campo">
          <label for="deposito-valor">Valor (€)</label>
          <input
            id="deposito-valor"
            v-model.number="depositoForm.valor"
            type="number"
            step="0.01"
            min="0.01"
          />
        </div>
      </div>
      <div class="acoes">
        <button class="btn btn--primario" type="submit">Adicionar depósito</button>
      </div>
    </form>
  </section>
</template>
