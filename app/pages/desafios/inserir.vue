<script setup lang="ts">
import { ehContaPoupancaOuInvestimento } from '~/utils/dominio'
import type { Conta, Desafio } from '~/types/dominio'

const { t } = useI18n()

const route = useRoute()

const desafios = useRecursos<Desafio>('desafios')

const { data: lista } = useDados<Desafio>('desafios')
const { moedas: valorBaseMoedas } = useValorBase()
const { moedas, siglaDe } = useMoedas()

// Sem contas Poupança/Investimento não há base para simular.
const { data: contasDoDispositivo } = useDados<Conta>('contas')
const temPoupancas = computed(() =>
  (contasDoDispositivo.value ?? []).some(ehContaPoupancaOuInvestimento),
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

/** Moeda pré-selecionada via ?moeda= (ligação a partir da secção Simular). */
const moedaInicial = typeof route.query.moeda === 'string' ? route.query.moeda : 'Euro'

const form = reactive({
  moeda: moedaInicial,
  percentagem: 10,
  data_fim: '',
})

/** Base fixa (snapshot) ao editar; ao criar usa o valor atual. */
const baseFixa = ref(0)
const criadoEm = ref('')

/** Preenche o formulário quando se edita (?id=). */
watch(
  [id, lista],
  () => {
    const registo = (lista.value ?? []).find((desafio) => desafio.id_desafio === id.value)
    if (!registo) return

    form.moeda = registo.moeda
    form.percentagem = registo.percentagem
    form.data_fim = registo.data_fim
    baseFixa.value = registo.valor_base ?? 0
    criadoEm.value = registo.criado_em ?? ''
  },
  { immediate: true },
)

// --- valores calculados em tempo real --------------------------------------
const sigla = computed(() => siglaDe(form.moeda))
const grupoMoeda = computed(
  () => (valorBaseMoedas.value ?? []).find((m) => m.sigla_da_moeda === sigla.value) ?? null,
)
const contas = computed(() => grupoMoeda.value?.contas ?? [])

const base = computed(() => (emEdicao.value ? baseFixa.value : (grupoMoeda.value?.valor_base ?? 0)))

const retorno = computed(() => Math.round(base.value * (form.percentagem / 100)))
const total = computed(() => base.value + retorno.value)

/** Duração: ao criar é a partir de hoje; ao editar é o total entre criação e maturidade. */
const duracao = computed(() => {
  if (!emEdicao.value) return mesesAteData(form.data_fim)
  if (!criadoEm.value || !form.data_fim) return 0
  const [anoI, mesI] = criadoEm.value.slice(0, 7).split('-').map(Number)
  const [anoF, mesF] = form.data_fim.slice(0, 7).split('-').map(Number)
  return mesesEntre(mesI, anoI, mesF, anoF)
})

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!(form.percentagem > 0)) {
    erro.value = t('desafios.erroPercentagem')
    return
  }
  if (!form.data_fim) {
    erro.value = t('desafios.erroDataFim')
    return
  }
  if (duracao.value <= 0) {
    erro.value = t('desafios.erroFuturo')
    return
  }

  // Só pode existir um desafio por moeda.
  const moedaEmUso = (lista.value ?? []).some(
    (desafio) => desafio.sigla_da_moeda === sigla.value && desafio.id_desafio !== id.value,
  )
  if (moedaEmUso) {
    erro.value = t('desafios.erroMoedaExistente')
    return
  }

  const corpo = {
    moeda: form.moeda,
    sigla_da_moeda: sigla.value,
    percentagem: Number(form.percentagem),
    data_fim: form.data_fim,
    valor_base: base.value,
    duracao: duracao.value,
    valor_retorno: retorno.value,
    total_vencimento: total.value,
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
</script>

<template>
  <p v-if="!temPoupancas" class="aviso aviso--info">
    {{ t('desafios.criarContaAntes') }}
    <NuxtLink to="/contas/inserir">{{ t('comum.criarConta') }}</NuxtLink>.
  </p>

  <section v-else class="cartao">
    <h2>{{ emEdicao ? t('desafios.editarSimulacao') : t('desafios.novaSimulacao') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <div class="campo">
        <label for="desafio-moeda">{{ t('comum.moeda') }}</label>
        <select id="desafio-moeda" v-model="form.moeda">
          <option v-for="item in moedas" :key="item.sigla" :value="item.moeda">
            {{ item.moeda }} ({{ item.sigla }})
          </option>
        </select>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="desafio-percentagem">{{ t('desafios.percentagemAlvo') }}</label>
          <input
            id="desafio-percentagem"
            v-model.number="form.percentagem"
            type="number"
            step="0.01"
            min="0.01"
          />
        </div>
        <div class="campo">
          <label for="desafio-data-fim">{{ t('desafios.dataFim') }}</label>
          <input id="desafio-data-fim" v-model="form.data_fim" type="date" :min="dataHoje()" />
        </div>
      </div>

      <div class="grelha" style="margin-top: 0.75rem">
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('comum.poupanca') }}</span>
          <span class="indicador__valor">{{ formatarDinheiro(base, sigla) }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('desafios.duracao') }}</span>
          <span class="indicador__valor">{{ formatarDuracao(duracao) }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('desafios.valorRetorno') }}</span>
          <span class="indicador__valor indicador__valor--ok">
            {{ formatarDinheiro(retorno, sigla) }}
          </span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('desafios.totalVencimento') }}</span>
          <span class="indicador__valor">{{ formatarDinheiro(total, sigla) }}</span>
        </div>
      </div>

      <ul class="lista-base">
        <li v-for="conta in contas" :key="conta.id_conta">
          {{ conta.nome }} {{ formatarDinheiro(conta.base, sigla) }}
        </li>
      </ul>

      <div class="acoes" style="margin-top: 1rem">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('desafios.criarSimulacao') }}
        </button>
        <NuxtLink class="btn" to="/desafios">{{ t('desafios.verSimulacoes') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
