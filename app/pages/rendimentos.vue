<script setup lang="ts">
import type { Conta, Plano, Rendimento } from '~/types/dominio'

useHead({ title: 'Rendimentos — Personal Management' })

const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: planos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: contas, refresh: refreshContas } = await useFetch<Conta[]>('/api/recursos/contas')

const filtroMes = ref('')
const filtroConta = ref('')
const filtroTipo = ref('')

const { data: lista, refresh } = await useFetch<Rendimento[]>('/api/recursos/rendimentos', {
  query: {
    mes_ano: filtroMes,
    id_conta: filtroConta,
    tipo_de_rendimento: filtroTipo,
  },
})

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const idEmEdicao = ref<number | null>(null)

const form = reactive({
  mes_ano: '',
  id_conta: '' as string | number,
  tipo_de_rendimento: 'Salario',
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

const total = computed(() => (lista.value ?? []).reduce((soma, item) => soma + item.valor, 0))
const sigla = computed(() => contas.value?.[0]?.sigla_da_moeda ?? MOEDA_PADRAO)

function limparFormulario() {
  idEmEdicao.value = null
  form.tipo_de_rendimento = 'Salario'
  form.valor = 0
  form.descricao = ''
}

function editar(rendimento: Rendimento) {
  idEmEdicao.value = rendimento.id_rendimento
  form.mes_ano = rendimento.mes_ano
  form.id_conta = rendimento.id_conta
  form.tipo_de_rendimento = rendimento.tipo_de_rendimento
  form.valor = euroDeCentimos(rendimento.valor)
  form.descricao = rendimento.descricao
}

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!form.mes_ano) {
    erro.value = 'Escolhe o mês do rendimento.'
    return
  }
  if (!contaSelecionada.value) {
    erro.value = 'Escolhe a conta a creditar.'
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
    tipo_de_rendimento: form.tipo_de_rendimento,
    valor: paraCentimos(form.valor),
    descricao: form.descricao.trim() || form.tipo_de_rendimento,
  }

  aProcessar.value = true
  try {
    if (idEmEdicao.value) {
      await rendimentos.atualizar(idEmEdicao.value, corpo)
      sucesso.value = 'Rendimento atualizado.'
    } else {
      await rendimentos.criar(corpo)
      sucesso.value = 'Rendimento registado.'
    }
    limparFormulario()
    await Promise.all([refresh(), refreshContas()])
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function apagar(rendimento: Rendimento) {
  if (!confirm(`Apagar o rendimento “${rendimento.descricao}”?`)) return
  erro.value = ''
  sucesso.value = ''
  try {
    await rendimentos.remover(rendimento.id_rendimento)
    await Promise.all([refresh(), refreshContas()])
    sucesso.value = 'Rendimento apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <section>
    <h1>Rendimentos</h1>
    <p class="fraco">
      Cada rendimento credita a conta escolhida. Reverter um rendimento é recusado se deixar a conta
      com saldo negativo.
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <form class="cartao" @submit.prevent="guardar">
    <h2>{{ idEmEdicao ? 'Editar rendimento' : 'Novo rendimento' }}</h2>

    <div class="linha">
      <div class="campo">
        <label for="rend-mes">Mês</label>
        <select id="rend-mes" v-model="form.mes_ano" required>
          <option value="" disabled>Escolhe o mês</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="rend-conta">Conta</label>
        <select id="rend-conta" v-model="form.id_conta" required>
          <option value="" disabled>Escolhe a conta</option>
          <option v-for="conta in contas" :key="conta.id_conta" :value="conta.id_conta">
            {{ conta.nome }} — {{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}
          </option>
        </select>
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="rend-tipo">Tipo</label>
        <select id="rend-tipo" v-model="form.tipo_de_rendimento">
          <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ tipo }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="rend-valor">Valor (€)</label>
        <input id="rend-valor" v-model.number="form.valor" type="number" step="0.01" min="0.01" />
      </div>
    </div>

    <div class="campo">
      <label for="rend-descricao">Descrição</label>
      <input id="rend-descricao" v-model="form.descricao" type="text" placeholder="Salário mensal" />
    </div>

    <div class="acoes">
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ idEmEdicao ? 'Guardar alterações' : 'Registar rendimento' }}
      </button>
      <button v-if="idEmEdicao" class="btn" type="button" @click="limparFormulario">Cancelar</button>
    </div>
  </form>

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Rendimentos registados</h2>
      <span class="item__valor item__valor--credito">
        Total: {{ formatarDinheiro(total, sigla) }}
      </span>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="filtro-rend-mes">Filtrar por mês</label>
        <select id="filtro-rend-mes" v-model="filtroMes">
          <option value="">Todos</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-rend-conta">Filtrar por conta</label>
        <select id="filtro-rend-conta" v-model="filtroConta">
          <option value="">Todas</option>
          <option v-for="conta in contas" :key="conta.id_conta" :value="conta.id_conta">
            {{ conta.nome }}
          </option>
        </select>
      </div>
    </div>

    <div class="campo">
      <label for="filtro-rend-tipo">Filtrar por tipo</label>
      <select id="filtro-rend-tipo" v-model="filtroTipo">
        <option value="">Todos</option>
        <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>

    <ul v-if="lista?.length" class="lista">
      <li v-for="rendimento in lista" :key="rendimento.id_rendimento" class="item">
        <span class="item__principal">
          <span>{{ rendimento.descricao }}</span>
          <small>
            {{ rendimento.tipo_de_rendimento }} · {{ nomeDoMes(rendimento.mes_ano) }} ·
            {{ nomeDaConta(rendimento.id_conta) }}
          </small>
        </span>
        <span class="item__valor item__valor--credito">
          {{ formatarDinheiro(rendimento.valor, rendimento.sigla_da_moeda) }}
        </span>
        <span class="acoes">
          <button class="btn btn--pequeno" @click="editar(rendimento)">Editar</button>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(rendimento)">Apagar</button>
        </span>
      </li>
    </ul>
    <p v-else class="vazio">Sem rendimentos para estes filtros.</p>
  </section>
</template>
