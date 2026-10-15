<script setup lang="ts">
import type { Conta, Gasto, Plano } from '~/types/dominio'

useHead({ title: 'Gastos — Personal Management' })

const gastos = useRecursos<Gasto>('gastos')

const { data: planos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: contas, refresh: refreshContas } = await useFetch<Conta[]>('/api/recursos/contas')

const filtroMes = ref('')
const filtroConta = ref('')
const filtroTipo = ref('')

const { data: lista, refresh } = await useFetch<Gasto[]>('/api/recursos/gastos', {
  query: {
    mes_ano: filtroMes,
    id_conta: filtroConta,
    tipo_de_gasto: filtroTipo,
  },
})

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const idEmEdicao = ref<number | null>(null)

const form = reactive({
  mes_ano: '',
  id_conta: '' as string | number,
  tipo_de_gasto: 'Necessidade',
  subtipo: 'Alimentação',
  valor: 0,
  descricao: '',
})

watchEffect(() => {
  if (!form.mes_ano && planos.value?.length) form.mes_ano = planos.value[0].mes_ano
  if (!form.id_conta && contas.value?.length) form.id_conta = contas.value[0].id_conta
  if (!filtroMes.value && planos.value?.length) filtroMes.value = planos.value[0].mes_ano
})

const contaSelecionada = computed(
  () => contas.value?.find((conta) => conta.id_conta === Number(form.id_conta)) ?? null,
)

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

const total = computed(() => (lista.value ?? []).reduce((soma, gasto) => soma + gasto.valor, 0))
const sigla = computed(() => contas.value?.[0]?.sigla_da_moeda ?? MOEDA_PADRAO)

function limparFormulario() {
  idEmEdicao.value = null
  form.tipo_de_gasto = 'Necessidade'
  form.subtipo = 'Alimentação'
  form.valor = 0
  form.descricao = ''
}

function editar(gasto: Gasto) {
  idEmEdicao.value = gasto.id_gasto
  form.mes_ano = gasto.mes_ano
  form.id_conta = gasto.id_conta
  form.tipo_de_gasto = gasto.tipo_de_gasto
  form.subtipo = gasto.subtipo
  form.valor = euroDeCentimos(gasto.valor)
  form.descricao = gasto.descricao
}

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!form.mes_ano) {
    erro.value = 'Escolhe o mês do gasto.'
    return
  }
  if (!contaSelecionada.value) {
    erro.value = 'Escolhe a conta a debitar.'
    return
  }
  if (paraCentimos(form.valor) <= 0) {
    erro.value = 'O valor tem de ser maior que zero.'
    return
  }

  const corpo = {
    mes_ano: form.mes_ano,
    id_conta: Number(form.id_conta),
    moeda: contaSelecionada.value.moeda,
    sigla_da_moeda: contaSelecionada.value.sigla_da_moeda,
    tipo_de_gasto: form.tipo_de_gasto,
    subtipo: form.subtipo,
    valor: paraCentimos(form.valor),
    descricao: form.descricao.trim() || form.subtipo,
  }

  aProcessar.value = true
  try {
    if (idEmEdicao.value) {
      await gastos.atualizar(idEmEdicao.value, corpo)
      sucesso.value = 'Gasto atualizado.'
    } else {
      await gastos.criar(corpo)
      sucesso.value = 'Gasto registado.'
    }
    limparFormulario()
    await Promise.all([refresh(), refreshContas()])
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function apagar(gasto: Gasto) {
  if (!confirm(`Apagar o gasto “${gasto.descricao}”? O valor volta para a conta.`)) return
  erro.value = ''
  sucesso.value = ''
  try {
    await gastos.remover(gasto.id_gasto)
    await Promise.all([refresh(), refreshContas()])
    sucesso.value = 'Gasto apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <section>
    <h1>Gastos</h1>
    <p class="fraco">
      Cada gasto debita a conta escolhida. Se o saldo não chegar, a base de dados recusa a operação.
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <form class="cartao" @submit.prevent="guardar">
    <h2>{{ idEmEdicao ? 'Editar gasto' : 'Novo gasto' }}</h2>

    <div class="linha">
      <div class="campo">
        <label for="gasto-mes">Mês</label>
        <select id="gasto-mes" v-model="form.mes_ano" required>
          <option value="" disabled>Escolhe o mês</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="gasto-conta">Conta</label>
        <select id="gasto-conta" v-model="form.id_conta" required>
          <option value="" disabled>Escolhe a conta</option>
          <option v-for="conta in contas" :key="conta.id_conta" :value="conta.id_conta">
            {{ conta.nome }} — {{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}
          </option>
        </select>
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="gasto-tipo">Tipo</label>
        <select id="gasto-tipo" v-model="form.tipo_de_gasto">
          <option v-for="tipo in TIPOS_DE_GASTO" :key="tipo" :value="tipo">{{ tipo }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="gasto-subtipo">Subtipo</label>
        <select id="gasto-subtipo" v-model="form.subtipo">
          <option v-for="subtipo in SUBTIPOS_DE_GASTO" :key="subtipo" :value="subtipo">
            {{ subtipo }}
          </option>
        </select>
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="gasto-valor">Valor (€)</label>
        <input id="gasto-valor" v-model.number="form.valor" type="number" step="0.01" min="0.01" />
      </div>
      <div class="campo">
        <label for="gasto-descricao">Descrição</label>
        <input id="gasto-descricao" v-model="form.descricao" type="text" placeholder="Supermercado" />
      </div>
    </div>

    <div class="acoes">
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ idEmEdicao ? 'Guardar alterações' : 'Registar gasto' }}
      </button>
      <button v-if="idEmEdicao" class="btn" type="button" @click="limparFormulario">Cancelar</button>
    </div>
  </form>

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Movimentos</h2>
      <span class="item__valor item__valor--debito">
        Total: {{ formatarDinheiro(total, sigla) }}
      </span>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="filtro-mes">Filtrar por mês</label>
        <select id="filtro-mes" v-model="filtroMes">
          <option value="">Todos</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-conta">Filtrar por conta</label>
        <select id="filtro-conta" v-model="filtroConta">
          <option value="">Todas</option>
          <option v-for="conta in contas" :key="conta.id_conta" :value="conta.id_conta">
            {{ conta.nome }}
          </option>
        </select>
      </div>
    </div>

    <div class="campo">
      <label for="filtro-tipo">Filtrar por tipo</label>
      <select id="filtro-tipo" v-model="filtroTipo">
        <option value="">Todos</option>
        <option v-for="tipo in TIPOS_DE_GASTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>

    <ul v-if="lista?.length" class="lista">
      <li v-for="gasto in lista" :key="gasto.id_gasto" class="item">
        <span class="item__principal">
          <span>{{ gasto.descricao }}</span>
          <small>
            <span class="badge" :class="CLASSE_TIPO_GASTO[gasto.tipo_de_gasto]">
              {{ gasto.tipo_de_gasto }}
            </span>
            {{ gasto.subtipo }} · {{ nomeDoMes(gasto.mes_ano) }} · {{ nomeDaConta(gasto.id_conta) }}
          </small>
        </span>
        <span class="item__valor item__valor--debito">
          {{ formatarDinheiro(gasto.valor, gasto.sigla_da_moeda) }}
        </span>
        <span class="acoes">
          <button class="btn btn--pequeno" @click="editar(gasto)">Editar</button>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(gasto)">Apagar</button>
        </span>
      </li>
    </ul>
    <p v-else class="vazio">Sem gastos para estes filtros.</p>
  </section>
</template>
