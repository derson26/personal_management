<script setup lang="ts">
import type { Conta, Movimento } from '~/types/dominio'

const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.movimentoTitulo')} — Personal Management`) })

const route = useRoute()

const movimentos = useRecursos<Movimento>('movimentos')

const { data: contas } = useDados<Conta>('contas')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const idContaInicial = computed(() => (route.query.id_conta ? Number(route.query.id_conta) : null))
const emEdicao = computed(() => id.value !== null)

const form = reactive({
  id_conta: '' as string | number,
  tipo_operacao: 'Transferência',
  data: dataHoje(),
  descricao: '',
  valor: 0,
  sentido: 'entrada' as 'entrada' | 'saida',
})

/** Sentido sugerido a partir do tipo de operação (quando é inequívoco). */
const SENTIDO_POR_OPERACAO: Record<string, 'entrada' | 'saida'> = {
  Depósito: 'entrada',
  Juros: 'entrada',
  Levantamento: 'saida',
  Pagamento: 'saida',
  'Débito Direto': 'saida',
  Comissão: 'saida',
}

const semConta = computed(() => !(contas.value ?? []).length)

/** Preenche o formulário quando se edita (?id=). */
watch(
  [id, idContaInicial, contas, listaMovimentos],
  () => {
    if (idContaInicial.value !== null) {
      form.id_conta = idContaInicial.value
    } else if (!form.id_conta && contas.value?.length) {
      form.id_conta = contas.value[0]!.id_conta
    }

    const registo = (listaMovimentos.value ?? []).find((mov) => mov.id_movimento === id.value)
    if (!registo) return

    form.id_conta = registo.id_conta
    form.tipo_operacao = registo.tipo_operacao
    form.data = registo.data
    form.descricao = registo.descricao ?? ''
    form.valor = euroDeCentimos(Math.abs(registo.valor))
    form.sentido = registo.valor < 0 ? 'saida' : 'entrada'
  },
  { immediate: true },
)

function aoMudarOperacao() {
  const sugerido = SENTIDO_POR_OPERACAO[form.tipo_operacao]
  if (sugerido) form.sentido = sugerido
}

const contaSelecionada = computed(
  () => (contas.value ?? []).find((conta) => conta.id_conta === Number(form.id_conta)) ?? null,
)
const sigla = computed(() => contaSelecionada.value?.sigla_da_moeda ?? MOEDA_PADRAO)

const valorComSinal = computed(() => {
  const centimos = paraCentimos(form.valor)
  return form.sentido === 'saida' ? -centimos : centimos
})

const saldoApos = computed(() => (contaSelecionada.value?.valor ?? 0) + valorComSinal.value)

/** Mínimo permitido (em cêntimos) quando o movimento está protegido (?min=). */
const minCentimos = computed(() => {
  const bruto = route.query.min
  const n = typeof bruto === 'string' && bruto !== '' ? Number(bruto) : NaN
  return Number.isFinite(n) ? n : null
})
const protegido = computed(() => minCentimos.value !== null)
const minEuro = computed(() =>
  minCentimos.value !== null ? euroDeCentimos(minCentimos.value) : 0.01,
)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!form.id_conta) {
    erro.value = t('contas.erroEscolherConta')
    return
  }
  if (!form.data) {
    erro.value = t('contas.erroDataMovimento')
    return
  }
  if (paraCentimos(form.valor) <= 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  if (protegido.value && paraCentimos(form.valor) < minCentimos.value!) {
    erro.value = t('comum.erroValorInferior', {
      valor: formatarDinheiro(minCentimos.value!, sigla.value),
    })
    return
  }

  const corpo = {
    id_conta: Number(form.id_conta),
    tipo_operacao: form.tipo_operacao,
    data: form.data,
    descricao: form.descricao.trim(),
    valor: valorComSinal.value,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await movimentos.atualizar(id.value, corpo)
    } else {
      await movimentos.criar(corpo)
    }
    // Volta a `/contas` na conta do movimento, com o extrato aberto.
    await navigateTo(`/contas?conta=${corpo.id_conta}&extrato=1`)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? t('contas.editarMovimento') : t('contas.novoMovimento') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semConta" class="aviso aviso--erro">
      {{ t('comum.semConta') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink>
      {{ t('comum.primeiro') }}.
    </p>

    <form @submit.prevent="guardar">
      <div class="campo">
        <label for="movimento-conta">{{ t('comum.conta') }}</label>
        <select id="movimento-conta" v-model="form.id_conta">
          <option value="" disabled>{{ t('comum.escolherConta') }}</option>
          <optgroup
            v-for="grupo in agruparContasPorTipo(contas)"
            :key="grupo.tipo"
            :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
          >
            <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }}
            </option>
          </optgroup>
        </select>
        <SaldoConta :conta="contaSelecionada" />
      </div>

      <div class="linha">
        <div class="campo">
          <label for="movimento-operacao">{{ t('contas.tipoOperacao') }}</label>
          <select id="movimento-operacao" v-model="form.tipo_operacao" @change="aoMudarOperacao">
            <option v-for="tipo in TIPOS_OPERACAO" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="movimento-data">{{ t('comum.data') }}</label>
          <input id="movimento-data" v-model="form.data" type="date" :max="dataHoje()" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="movimento-sentido">{{ t('contas.sentido') }}</label>
          <select id="movimento-sentido" v-model="form.sentido" :disabled="protegido">
            <option value="entrada">{{ t('contas.entrada') }}</option>
            <option value="saida">{{ t('contas.saida') }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="movimento-valor">{{ t('comum.valorSigla', { sigla }) }}</label>
          <CampoNumero
            id="movimento-valor"
            v-model="form.valor"
            :min="minEuro"
            placeholder="10,00"
          />
          <small v-if="protegido" class="fraco">
            {{ t('contas.depositoProtegidoMovimento') }}
          </small>
        </div>
      </div>

      <div class="campo">
        <label for="movimento-descricao">{{ t('comum.descricaoOpcional') }}</label>
        <input
          id="movimento-descricao"
          v-model="form.descricao"
          type="text"
          :placeholder="t('contas.placeholderMovimento')"
        />
      </div>

      <div v-if="contaSelecionada" class="cartao" style="margin: 0 0 0.75rem; box-shadow: none; background: var(--fundo-3)">
        <div class="grelha">
          <div class="indicador">
            <span class="indicador__rotulo">{{ t('contas.saldoAtual') }}</span>
            <span class="indicador__valor">{{ formatarDinheiro(contaSelecionada.valor, sigla) }}</span>
          </div>
          <div class="indicador">
            <span class="indicador__rotulo">{{ t('contas.saldoApos') }}</span>
            <span
              class="indicador__valor"
              :class="saldoApos >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'"
            >
              {{ formatarDinheiro(saldoApos, sigla) }}
            </span>
          </div>
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar || semConta">
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('contas.registarMovimento') }}
        </button>
        <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
