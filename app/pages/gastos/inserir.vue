<script setup lang="ts">
import type { Conta, Gasto, Plano } from '~/types/dominio'

const route = useRoute()

const gastos = useRecursos<Gasto>('gastos')

const { data: planos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: contas } = await useFetch<Conta[]>('/api/recursos/contas')
const { data: listaGastos } = await useFetch<Gasto[]>('/api/recursos/gastos')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

const semPlano = computed(() => !(planos.value ?? []).length)
const semConta = computed(() => !(contas.value ?? []).length)

const form = reactive({
  mes_ano: '',
  id_conta: '' as string | number,
  tipo_de_gasto: 'Necessidade',
  subtipo: 'Alimentação',
  valor: 0,
  descricao: '',
  data: '',
})

/** Valores por omissão + preenchimento quando se edita (?id=). */
watch(
  [id, planos, contas, listaGastos],
  () => {
    if (!form.mes_ano && planos.value?.length) form.mes_ano = planos.value[0].mes_ano
    if (!form.id_conta && contas.value?.length) form.id_conta = contas.value[0].id_conta

    const registo = (listaGastos.value ?? []).find((gasto) => gasto.id_gasto === id.value)
    if (!registo) return

    form.mes_ano = registo.mes_ano
    form.id_conta = registo.id_conta
    form.tipo_de_gasto = registo.tipo_de_gasto
    form.subtipo = registo.subtipo
    form.valor = euroDeCentimos(registo.valor)
    form.descricao = registo.descricao
    form.data = registo.data ?? ''
  },
  { immediate: true },
)

const contaSelecionada = computed(
  () => (contas.value ?? []).find((conta) => conta.id_conta === Number(form.id_conta)) ?? null,
)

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
    data: form.data || null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await gastos.atualizar(id.value, corpo)
    } else {
      await gastos.criar(corpo)
    }
    await navigateTo('/gastos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? 'Editar gasto' : 'Novo gasto' }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semPlano" class="aviso aviso--erro">
      Ainda não existe nenhum plano.
      <NuxtLink to="/planos/inserir">Cria o plano do mês</NuxtLink> antes de registar gastos.
    </p>
    <p v-else-if="semConta" class="aviso aviso--erro">
      Ainda não existe nenhuma conta.
      <NuxtLink to="/contas/inserir">Cria uma conta</NuxtLink> antes de registar gastos.
    </p>

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="gasto-mes">Mês</label>
          <select id="gasto-mes" v-model="form.mes_ano">
            <option value="" disabled>Escolhe o mês</option>
            <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
              {{ nomeDoMes(plano.mes_ano) }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="gasto-conta">Conta</label>
          <select id="gasto-conta" v-model="form.id_conta">
            <option value="" disabled>Escolhe a conta</option>
            <optgroup
              v-for="grupo in agruparContasPorTipo(contas)"
              :key="grupo.tipo"
              :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
            >
              <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }} — {{ conta.iban_id }}
              </option>
            </optgroup>
          </select>
          <SaldoConta :conta="contaSelecionada" />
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
          <input
            id="gasto-valor"
            v-model.number="form.valor"
            type="number"
            step="0.01"
            min="0.01"
          />
        </div>
        <div class="campo">
          <label for="gasto-descricao">Descrição</label>
          <input id="gasto-descricao" v-model="form.descricao" type="text" placeholder="Supermercado" />
        </div>
      </div>

      <div class="campo">
        <label for="gasto-data">Dia (opcional)</label>
        <input id="gasto-data" v-model="form.data" type="date" :max="dataHoje()" />
        <small class="fraco">Se ficares em branco, o movimento conta no dia 1 do mês.</small>
      </div>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || semPlano || semConta"
        >
          {{ aProcessar ? 'A guardar…' : emEdicao ? 'Guardar alterações' : 'Registar gasto' }}
        </button>
        <NuxtLink class="btn" to="/gastos">Ver gastos</NuxtLink>
      </div>
    </form>
  </section>
</template>
