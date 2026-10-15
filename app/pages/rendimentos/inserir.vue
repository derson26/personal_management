<script setup lang="ts">
import type { Conta, Plano, Rendimento } from '~/types/dominio'

const route = useRoute()

const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: planos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: contas } = await useFetch<Conta[]>('/api/recursos/contas')
const { data: listaRendimentos } = await useFetch<Rendimento[]>('/api/recursos/rendimentos')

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
  tipo_de_rendimento: 'Salario',
  valor: 0,
  descricao: '',
})

/** Valores por omissão + preenchimento quando se edita (?id=). */
watch(
  [id, planos, contas, listaRendimentos],
  () => {
    if (!form.mes_ano && planos.value?.length) form.mes_ano = planos.value[0].mes_ano
    if (!form.id_conta && contas.value?.length) form.id_conta = contas.value[0].id_conta

    const registo = (listaRendimentos.value ?? []).find(
      (item) => item.id_rendimento === id.value,
    )
    if (!registo) return

    form.mes_ano = registo.mes_ano
    form.id_conta = registo.id_conta
    form.tipo_de_rendimento = registo.tipo_de_rendimento
    form.valor = euroDeCentimos(registo.valor)
    form.descricao = registo.descricao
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
    if (id.value !== null) {
      await rendimentos.atualizar(id.value, corpo)
    } else {
      await rendimentos.criar(corpo)
    }
    await navigateTo('/rendimentos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? 'Editar rendimento' : 'Novo rendimento' }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semPlano" class="aviso aviso--erro">
      Ainda não existe nenhum plano.
      <NuxtLink to="/planos/inserir">Cria o plano do mês</NuxtLink> antes de registar rendimentos.
    </p>
    <p v-else-if="semConta" class="aviso aviso--erro">
      Ainda não existe nenhuma conta.
      <NuxtLink to="/contas/inserir">Cria uma conta</NuxtLink> antes de registar rendimentos.
    </p>

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="rend-mes">Mês</label>
          <select id="rend-mes" v-model="form.mes_ano">
            <option value="" disabled>Escolhe o mês</option>
            <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
              {{ nomeDoMes(plano.mes_ano) }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="rend-conta">Conta</label>
          <select id="rend-conta" v-model="form.id_conta">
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
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || semPlano || semConta"
        >
          {{ aProcessar ? 'A guardar…' : emEdicao ? 'Guardar alterações' : 'Registar rendimento' }}
        </button>
        <NuxtLink class="btn" to="/rendimentos">Ver rendimentos</NuxtLink>
      </div>
    </form>
  </section>
</template>
