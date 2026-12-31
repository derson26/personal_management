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
  /** «MM-AAAA|SIGLA» */
  plano: '',
  id_conta: '' as string | number,
  tipo_de_rendimento: 'Salario',
  /** Só no tipo «Por Categoria»: Necessidade, Lazer ou Poupanca. */
  categoria: '',
  valor: 0,
  descricao: '',
  data: '',
  /** Só ao inserir: cria também o lembrete, ligado ao registo. */
  lembrete: false,
})

// Moeda escolhida nas páginas: o plano por omissão é dessa moeda.
const { sigla: siglaAtiva } = useMoedaAtiva()

/** Valores por omissão + preenchimento quando se edita (?id=). */
watch(
  [id, planos, contas, listaRendimentos],
  () => {
    const registo = (listaRendimentos.value ?? []).find(
      (item) => item.id_rendimento === id.value,
    )
    if (!registo) return

    form.plano = `${registo.mes_ano}|${registo.sigla_da_moeda}`
    form.id_conta = registo.id_conta
    form.tipo_de_rendimento = registo.tipo_de_rendimento
    form.categoria = registo.categoria ?? ''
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
 * Plano escolhido («MM-AAAA|SIGLA»): o campo do mês mostra os planos de todas as
 * moedas (há um plano por mês e por moeda). As contas que se podem escolher são
 * as da moeda desse plano.
 */
const planoEscolhido = computed(() => (planos.value ?? []).find((p) => p.id_plano === form.plano) ?? null)
const siglaPlano = computed(() => planoEscolhido.value?.sigla_da_moeda ?? '')
const contasDoPlano = computed(() => (contas.value ?? []).filter((c) => c.sigla_da_moeda === siglaPlano.value))
const semContaNaMoeda = computed(() => !!planoEscolhido.value && !contasDoPlano.value.length)

// Por omissão: o plano Ativo da moeda escolhida nas páginas (ou outro plano Ativo).
watch(
  [planos, siglaAtiva],
  () => {
    if (form.plano) return
    const ativos = (planos.value ?? []).filter((p) => p.estado === 'Ativo')
    form.plano = (ativos.find((p) => p.sigla_da_moeda === siglaAtiva.value) ?? ativos[0])?.id_plano ?? ''
  },
  { immediate: true },
)

// Ao mudar de plano (e de moeda), a conta passa para uma conta dessa moeda.
watch(
  [siglaPlano, contas],
  () => {
    if (contasDoPlano.value.some((c) => c.id_conta === Number(form.id_conta))) return
    form.id_conta = contasDoPlano.value[0]?.id_conta ?? ''
  },
  { immediate: true },
)

/** «Por Categoria»: o rendimento não é repartido; reforça só a categoria escolhida. */
const porCategoria = computed(() => form.tipo_de_rendimento === TIPO_RENDIMENTO_POR_CATEGORIA)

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

  if (!planoEscolhido.value) {
    erro.value = t('rendimentos.erroMes')
    return
  }
  if (!contaSelecionada.value) {
    erro.value = t('rendimentos.erroContaCreditar')
    return
  }
  if (porCategoria.value && !form.categoria) {
    erro.value = t('rendimentos.erroCategoria')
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
    mes_ano: planoEscolhido.value.mes_ano,
    id_conta: Number(form.id_conta),
    moeda: contaSelecionada.value.moeda,
    sigla_da_moeda: contaSelecionada.value.sigla_da_moeda,
    tipo_de_rendimento: form.tipo_de_rendimento,
    categoria: porCategoria.value ? form.categoria : null,
    valor: paraCentimos(form.valor),
    descricao: form.descricao.trim() || rotuloTipoRendimento(form.tipo_de_rendimento, t),
    data: form.data || null,
  }

  aProcessar.value = true
  try {
    const idEditar = id.value
    await comOperacao(
      t('rendimentos.aRegistar'),
      () => (idEditar !== null ? rendimentos.atualizar(idEditar, corpo) : rendimentos.criar(corpo, { lembrete: form.lembrete })),
      t(idEditar !== null ? 'rendimentos.atualizadoSucesso' : 'rendimentos.registadoSucesso'),
    )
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
          <select id="rend-mes" v-model="form.plano">
            <option value="" disabled>{{ t('comum.escolherMes') }}</option>
            <option
              v-for="plano in planos"
              :key="plano.id_plano"
              :value="plano.id_plano"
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
              v-for="grupo in agruparContasPorTipo(contasDoPlano)"
              :key="grupo.tipo"
              :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
            >
              <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }} ({{ conta.sigla_da_moeda }})
              </option>
            </optgroup>
          </select>
          <SaldoConta :conta="contaSelecionada" />
          <p v-if="semContaNaMoeda" class="aviso aviso--erro" data-testid="sem-conta-moeda">
            {{ t('comum.semContaNaMoeda', { moeda: siglaPlano }) }}
            <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink>
          </p>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="rend-tipo">{{ t('comum.tipo') }}</label>
          <select id="rend-tipo" v-model="form.tipo_de_rendimento">
            <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ rotuloTipoRendimento(tipo, t) }}</option>
          </select>
        </div>
        <div v-if="porCategoria" class="campo">
          <label for="rend-categoria">{{ t('rendimentos.categoria') }}</label>
          <select id="rend-categoria" v-model="form.categoria" required>
            <option value="" disabled>{{ t('rendimentos.escolherCategoria') }}</option>
            <option v-for="categoria in CATEGORIAS_RENDIMENTO" :key="categoria" :value="categoria">
              {{ t(CHAVE_CATEGORIA[categoria]!) }}
            </option>
          </select>
          <small class="fraco">{{ t('rendimentos.categoriaAjuda') }}</small>
        </div>
        <div class="campo">
          <label for="rend-valor">{{ t('comum.valorEuro') }}</label>
          <CampoNumero id="rend-valor" v-model="form.valor" :min="minEuro" />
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

      <CampoLembrete v-if="!emEdicao" id="rend-lembrete" v-model="form.lembrete" />

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || semPlano || semConta || semContaNaMoeda"
        >
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('rendimentos.registarRendimento') }}
        </button>
        <NuxtLink class="btn" to="/rendimentos">{{ t('rendimentos.verRendimentos') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
