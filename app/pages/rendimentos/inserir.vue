<script setup lang="ts">
import type { Conta, Plano, Rendimento } from '~/types/dominio'

const { t } = useI18n()

const route = useRoute()

const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaRendimentos } = useDados<Rendimento>('rendimentos')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

/** Para onde voltar depois de criar (quando encaminhado com ?return=). */
const retorno = computed(() => (typeof route.query.return === 'string' ? route.query.return : ''))

// Pré-requisito: criar um rendimento requer uma conta e um plano ativo.
const { carregado, garantir } = usePrerequisitos()

watch(
  carregado,
  async (pronto) => {
    if (!pronto || emEdicao.value) return
    await garantir('rendimento')
  },
  { immediate: true },
)

// O plano Ativo controla os rendimentos: só ele pode ser escolhido (o servidor também o exige).
const semPlano = computed(() => !(planos.value ?? []).some((plano) => plano.estado === 'Ativo'))
const semConta = computed(() => !(contas.value ?? []).length)

const form = reactive({
  mes_ano: '',
  id_conta: '' as string | number,
  tipo_de_rendimento: 'Salario',
  valor: 0,
  descricao: '',
  data: '',
})

// Moeda escolhida nas páginas: a conta por omissão é dessa moeda.
const { sigla: siglaAtiva } = useMoedaAtiva()

/** Valores por omissão + preenchimento quando se edita (?id=). */
watch(
  [id, planos, contas, listaRendimentos],
  () => {
    if (!form.id_conta && contas.value?.length) {
      const daMoeda = contas.value.find((c) => c.sigla_da_moeda === siglaAtiva.value)
      form.id_conta = (daMoeda ?? contas.value[0]!).id_conta
    }

    const registo = (listaRendimentos.value ?? []).find(
      (item) => item.id_rendimento === id.value,
    )
    if (!registo) return

    form.mes_ano = registo.mes_ano
    form.id_conta = registo.id_conta
    form.tipo_de_rendimento = registo.tipo_de_rendimento
    form.valor = euroDeCentimos(registo.valor)
    form.descricao = registo.descricao
    form.data = registo.data ?? ''
  },
  { immediate: true },
)

const contaSelecionada = computed(
  () => (contas.value ?? []).find((conta) => conta.id_conta === Number(form.id_conta)) ?? null,
)

/**
 * O rendimento entra no plano do mês na moeda da conta (há um plano por mês e
 * por moeda): os meses disponíveis são os dos planos dessa moeda.
 */
const siglaConta = computed(() => contaSelecionada.value?.sigla_da_moeda ?? siglaAtiva.value)
const planosDaConta = computed(() => (planos.value ?? []).filter((p) => p.sigla_da_moeda === siglaConta.value))

// Ao mudar de conta (e de moeda), o mês passa para o plano Ativo dessa moeda.
watch(
  [siglaConta, planos],
  () => {
    if (planosDaConta.value.some((p) => p.mes_ano === form.mes_ano)) return
    form.mes_ano = planosDaConta.value.find((plano) => plano.estado === 'Ativo')?.mes_ano ?? ''
  },
  { immediate: true },
)

/** Mínimo permitido (em cêntimos) quando o rendimento está protegido (?min=). */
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

  if (!form.mes_ano) {
    erro.value = t('rendimentos.erroMes')
    return
  }
  if (!contaSelecionada.value) {
    erro.value = t('rendimentos.erroContaCreditar')
    return
  }
  if (paraCentimos(form.valor) <= 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  if (protegido.value && paraCentimos(form.valor) < minCentimos.value!) {
    erro.value = t('comum.erroValorInferior', {
      valor: formatarDinheiro(minCentimos.value!, contaSelecionada.value.sigla_da_moeda),
    })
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
    data: form.data || null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await rendimentos.atualizar(id.value, corpo)
    } else {
      await rendimentos.criar(corpo)
    }
    await navigateTo(retorno.value || '/rendimentos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? t('rendimentos.editarRendimento') : t('rendimentos.novoRendimento') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semPlano" class="aviso aviso--erro">
      {{ t('comum.semPlano') }}
      <NuxtLink to="/planos/inserir">{{ t('comum.criarPlanoMes') }}</NuxtLink>
      {{ t('rendimentos.antesRegistar') }}
    </p>
    <p v-else-if="semConta" class="aviso aviso--erro">
      {{ t('comum.semConta') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink>
      {{ t('rendimentos.antesRegistar') }}
    </p>

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="rend-mes">{{ t('comum.mes') }}</label>
          <select id="rend-mes" v-model="form.mes_ano">
            <option value="" disabled>{{ t('comum.escolherMes') }}</option>
            <option
              v-for="plano in planosDaConta"
              :key="plano.id_plano"
              :value="plano.mes_ano"
              :disabled="plano.estado !== 'Ativo'"
            >
              {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }}){{ plano.estado !== 'Ativo' ? ` — ${plano.estado}` : '' }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="rend-conta">{{ t('comum.conta') }}</label>
          <select id="rend-conta" v-model="form.id_conta">
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
            <optgroup
              v-for="grupo in agruparContasPorTipo(contas)"
              :key="grupo.tipo"
              :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
            >
              <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }} ({{ conta.sigla_da_moeda }})
              </option>
            </optgroup>
          </select>
          <SaldoConta :conta="contaSelecionada" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="rend-tipo">{{ t('comum.tipo') }}</label>
          <select id="rend-tipo" v-model="form.tipo_de_rendimento">
            <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="rend-valor">{{ t('comum.valorEuro') }}</label>
          <input id="rend-valor" v-model.number="form.valor" type="number" step="0.01" :min="minEuro" />
          <small v-if="protegido" class="fraco">{{ t('rendimentos.protegidoMovimento') }}</small>
        </div>
      </div>

      <div class="campo">
        <label for="rend-descricao">{{ t('comum.descricao') }}</label>
        <input
          id="rend-descricao"
          v-model="form.descricao"
          type="text"
          :placeholder="t('rendimentos.placeholderSalario')"
        />
      </div>

      <div class="campo">
        <label for="rend-data">{{ t('comum.diaOpcional') }}</label>
        <input id="rend-data" v-model="form.data" type="date" :max="dataHoje()" />
        <small class="fraco">{{ t('comum.diaBranco') }}</small>
      </div>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || semPlano || semConta"
        >
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('rendimentos.registarRendimento') }}
        </button>
        <NuxtLink class="btn" to="/rendimentos">{{ t('rendimentos.verRendimentos') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
