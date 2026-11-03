<script setup lang="ts">
import type { Conta, Gasto, Plano } from '~/types/dominio'

const { t } = useI18n()

const route = useRoute()

const gastos = useRecursos<Gasto>('gastos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaGastos } = useDados<Gasto>('gastos')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

/** Para onde voltar depois de criar (quando encaminhado com ?return=). */
const retorno = computed(() => (typeof route.query.return === 'string' ? route.query.return : ''))

// Pré-requisito: criar um gasto requer uma conta e um plano ativo.
const { carregado, garantir } = usePrerequisitos()

watch(
  carregado,
  async (pronto) => {
    if (!pronto || emEdicao.value) return
    await garantir('gasto')
  },
  { immediate: true },
)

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
    if (!form.mes_ano && planos.value?.length) form.mes_ano = planos.value[0]!.mes_ano
    if (!form.id_conta && contas.value?.length) form.id_conta = contas.value[0]!.id_conta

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
    erro.value = t('gastos.erroMes')
    return
  }
  if (!contaSelecionada.value) {
    erro.value = t('gastos.erroContaDebitar')
    return
  }
  if (paraCentimos(form.valor) <= 0) {
    erro.value = t('comum.erroValorZero')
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
    await navigateTo(retorno.value || '/gastos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? t('gastos.editarGasto') : t('gastos.novoGasto') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semPlano" class="aviso aviso--erro">
      {{ t('comum.semPlano') }}
      <NuxtLink to="/planos/inserir">{{ t('comum.criarPlanoMes') }}</NuxtLink>
      {{ t('gastos.antesRegistar') }}
    </p>
    <p v-else-if="semConta" class="aviso aviso--erro">
      {{ t('comum.semConta') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink>
      {{ t('gastos.antesRegistar') }}
    </p>

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="gasto-mes">{{ t('comum.mes') }}</label>
          <select id="gasto-mes" v-model="form.mes_ano">
            <option value="" disabled>{{ t('comum.escolherMes') }}</option>
            <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
              {{ nomeDoMes(plano.mes_ano) }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="gasto-conta">{{ t('comum.conta') }}</label>
          <select id="gasto-conta" v-model="form.id_conta">
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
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
          <label for="gasto-tipo">{{ t('comum.tipo') }}</label>
          <select id="gasto-tipo" v-model="form.tipo_de_gasto">
            <option v-for="tipo in TIPOS_DE_GASTO" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="gasto-subtipo">{{ t('comum.subtipo') }}</label>
          <select id="gasto-subtipo" v-model="form.subtipo">
            <option v-for="subtipo in SUBTIPOS_DE_GASTO" :key="subtipo" :value="subtipo">
              {{ subtipo }}
            </option>
          </select>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="gasto-valor">{{ t('comum.valorEuro') }}</label>
          <input
            id="gasto-valor"
            v-model.number="form.valor"
            type="number"
            step="0.01"
            min="0.01"
          />
        </div>
        <div class="campo">
          <label for="gasto-descricao">{{ t('comum.descricao') }}</label>
          <input id="gasto-descricao" v-model="form.descricao" type="text" placeholder="Supermercado" />
        </div>
      </div>

      <div class="campo">
        <label for="gasto-data">{{ t('comum.diaOpcional') }}</label>
        <input id="gasto-data" v-model="form.data" type="date" :max="dataHoje()" />
        <small class="fraco">{{ t('comum.diaBranco') }}</small>
      </div>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || semPlano || semConta"
        >
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('gastos.registarGasto') }}
        </button>
        <NuxtLink class="btn" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
