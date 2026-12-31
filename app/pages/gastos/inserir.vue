<script setup lang="ts">
import type { Conta, EstadoLancamento, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { calcularPlanos, chavePlano, percentagensPorPlano, transferenciasPoupancaPorMes } from '~/utils/plano'

const { t } = useI18n()

const route = useRoute()

const gastos = useRecursos<Gasto>('gastos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')
const { data: listaGastos } = useDados<Gasto>('gastos')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: listaRendimentos } = useDados<Rendimento>('rendimentos')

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

const semPlano = computed(() => !(planos.value ?? []).some((plano) => plano.estado === 'Ativo'))
const semConta = computed(() => !(contas.value ?? []).length)

const form = reactive({
  /** «MM-AAAA|SIGLA» */
  plano: '',
  id_conta: '' as string | number,
  tipo_de_gasto: 'Necessidade',
  subtipo: 'Alimentação',
  valor: 0,
  descricao: '',
  data: '',
  /** «Pendente»: conta para o plano, mas só debita a conta ao passar a «Efetuado». */
  estado: 'Efetuado' as EstadoLancamento,
  /** Só ao inserir: cria também o lembrete, ligado ao registo. */
  lembrete: false,
})

// Um gasto pendente pode ter uma data futura (prevista); efetuado, no máximo hoje.
watch(
  () => form.estado,
  (estado) => {
    if (estado === 'Efetuado' && form.data > dataHoje()) form.data = dataHoje()
  },
)

// Moeda escolhida nas páginas: o plano por omissão é dessa moeda.
const { sigla: siglaAtiva } = useMoedaAtiva()

/** Valores por omissão + preenchimento quando se edita (?id=). */
watch(
  [id, planos, contas, listaGastos],
  () => {
    const registo = (listaGastos.value ?? []).find((gasto) => gasto.id_gasto === id.value)
    if (!registo) return

    form.plano = `${registo.mes_ano}|${registo.sigla_da_moeda}`
    form.id_conta = registo.id_conta
    form.tipo_de_gasto = registo.tipo_de_gasto
    form.subtipo = registo.subtipo
    form.valor = euroDeCentimos(registo.valor)
    form.descricao = registo.descricao
    form.data = registo.data ?? ''
    form.estado = registo.estado ?? 'Efetuado'
  },
  { immediate: true },
)

/**
 * Tipos no seletor: sem Poupança (já não se inserem gastos de Poupança). Ao editar um
 * gasto antigo de Poupança, o tipo dele continua na lista para não o alterar sem querer.
 */
const tiposDeGasto = computed<string[]>(() =>
  form.tipo_de_gasto === 'Poupanca' && emEdicao.value
    ? [...TIPOS_DE_GASTO_INSERIR, 'Poupanca']
    : [...TIPOS_DE_GASTO_INSERIR],
)

const contaSelecionada = computed(
  () => (contas.value ?? []).find((conta) => conta.id_conta === Number(form.id_conta)) ?? null,
)

/**
 * Subtipos que se podem escolher: numa conta Refeição só «Alimentação» (os
 * cartões de refeição são só para alimentação; o servidor aplica a mesma regra).
 */
const ehContaRefeicao = computed(() => contaSelecionada.value?.tipo_de_conta === 'Refeição')
const subtiposDeGasto = computed(() => subtiposDeGastoParaConta(contaSelecionada.value?.tipo_de_conta))
watch(
  subtiposDeGasto,
  (lista) => {
    if (!lista.includes(form.subtipo)) form.subtipo = lista[0] ?? form.subtipo
  },
  { immediate: true },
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

/** O gasto que está a ser editado (o seu valor antigo volta a ficar disponível). */
const gastoOriginal = computed(
  () => (listaGastos.value ?? []).find((gasto) => gasto.id_gasto === id.value) ?? null,
)

/**
 * Valor disponível na categoria escolhida do plano (o mesmo cálculo do painel;
 * o servidor aplica a mesma regra). null quando o plano não tem percentagens.
 */
const disponivelNoPlano = computed(() => {
  const resumo = calcularPlanos(
    planos.value ?? [],
    listaPercentagens.value ?? [],
    listaRendimentos.value ?? [],
    listaGastos.value ?? [],
    transferenciasPoupancaPorMes(listaMovimentos.value ?? [], contas.value ?? []),
  )[form.plano]
  const categoria = resumo?.categorias.find((c) => c.tipo === form.tipo_de_gasto)
  if (!categoria) return null
  const original = gastoOriginal.value
  const devolvido =
    original &&
    chavePlano(original.mes_ano, original.sigla_da_moeda) === form.plano &&
    original.tipo_de_gasto === form.tipo_de_gasto
      ? original.valor
      : 0
  return categoria.restante + devolvido
})

const planoInativo = computed(() => !!planoEscolhido.value && planoEscolhido.value.estado !== 'Ativo')
const semPercentagens = computed(() => !!planoEscolhido.value && disponivelNoPlano.value === null)
const excedePlano = computed(
  () => disponivelNoPlano.value !== null && paraCentimos(form.valor) > disponivelNoPlano.value,
)

/**
 * Reforço adicional: quando o valor passa o disponível de Necessidade ou Lazer,
 * a falta (valor − disponível) aparece num campo só de leitura. Ao carregar em
 * «Registar gasto», um popup pede para aceitar o reforço (ou, sem fundo de
 * maneio para ele, avisa que não há fundos). Aceite, o gasto é gravado com esse
 * reforço (o servidor soma-o ao reforço da categoria, com histórico, na mesma
 * transação); recusado, o valor volta a 0 e o campo desaparece.
 */
const categoriaReforcavel = computed(() => form.tipo_de_gasto === 'Necessidade' || form.tipo_de_gasto === 'Lazer')
const reforcoAdicional = computed(() => {
  if (planoInativo.value || !categoriaReforcavel.value || disponivelNoPlano.value === null) return 0
  return Math.max(0, paraCentimos(form.valor) - Math.max(0, disponivelNoPlano.value))
})
/** O reforço aceite (plano, categoria e o máximo aceite, em cêntimos). */
const reforcoAceite = ref<{ chave: string; valor: number } | null>(null)
const chaveReforco = computed(() => `${form.plano}|${form.tipo_de_gasto}`)
const reforcoEstaAceite = computed(
  () =>
    reforcoAdicional.value > 0 &&
    reforcoAceite.value?.chave === chaveReforco.value &&
    reforcoAdicional.value <= reforcoAceite.value.valor,
)
/**
 * Fundo de maneio para o reforço (como em /planos/reforcar): saldo das contas à
 * Ordem e carteiras físicas na moeda do plano − reforços que o plano já tem.
 */
const fundosParaReforco = computed(() => {
  const saldo = (contas.value ?? [])
    .filter((conta) => ehContaCorrente(conta) && conta.sigla_da_moeda === siglaPlano.value)
    .reduce((soma, conta) => soma + conta.valor, 0)
  const perc = percentagensPorPlano(listaPercentagens.value ?? [])[form.plano]
  return saldo - (perc?.reforco_necessidade ?? 0) - (perc?.reforco_lazer ?? 0)
})
const semFundosParaReforco = computed(() => reforcoAdicional.value > Math.max(0, fundosParaReforco.value))

/**
 * Popups do registo (só ao carregar em «Registar gasto»): `reforco` pede para
 * aceitar o reforço adicional; `semFundos` avisa que não há fundos para ele.
 */
const popup = ref<'' | 'reforco' | 'semFundos'>('')
useBloquearScroll(computed(() => !!popup.value))

/** Aceitar: o reforço fica aceite e o gasto é registado. */
function aceitarReforco() {
  reforcoAceite.value = { chave: chaveReforco.value, valor: reforcoAdicional.value }
  popup.value = ''
  void guardar()
}

/** Recusar: o valor volta a 0 e o campo do reforço desaparece. */
function recusarReforco() {
  popup.value = ''
  reforcoAceite.value = null
  form.valor = 0
}

/** Editar: fecha o popup sem mexer no valor e volta ao campo do valor. */
function editarValor() {
  popup.value = ''
  void nextTick(() => {
    const campo = document.getElementById('gasto-valor') as HTMLInputElement | null
    campo?.focus()
    campo?.select()
  })
}

function fecharPopup() {
  if (popup.value === 'reforco') recusarReforco()
  else popup.value = ''
}

function aoEscapePopup(evento: KeyboardEvent) {
  if (evento.key === 'Escape' && popup.value) fecharPopup()
}
onMounted(() => window.addEventListener('keydown', aoEscapePopup))
onBeforeUnmount(() => window.removeEventListener('keydown', aoEscapePopup))

/** Dados do gasto como o formulário os envia (null sem plano ou conta). */
const corpoGasto = computed(() => {
  const plano = planoEscolhido.value
  const conta = contaSelecionada.value
  if (!plano || !conta) return null
  return {
    mes_ano: plano.mes_ano,
    id_conta: Number(form.id_conta),
    moeda: conta.moeda,
    sigla_da_moeda: conta.sigla_da_moeda,
    tipo_de_gasto: form.tipo_de_gasto,
    subtipo: form.subtipo,
    valor: paraCentimos(form.valor),
    descricao: form.descricao.trim() || form.subtipo,
    data: form.data || null,
    estado: form.estado,
  }
})

/**
 * Ao editar, mudar só o estado (e a data) não mexe no orçamento: é aceite mesmo que
 * o plano já não seja o Ativo (a mesma regra do servidor).
 */
const soMudaEstado = computed(() => {
  const original = gastoOriginal.value
  const corpo = corpoGasto.value
  if (!original || !corpo || corpo.estado === (original.estado ?? 'Efetuado')) return false
  return (Object.keys(corpo) as (keyof typeof corpo)[]).every(
    (campo) => campo === 'estado' || campo === 'data' || corpo[campo] === original[campo],
  )
})

const bloqueadoPeloPlano = computed(
  () =>
    !soMudaEstado.value &&
    (planoInativo.value ||
      semPercentagens.value ||
      (excedePlano.value && !categoriaReforcavel.value)),
)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!planoEscolhido.value) {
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
  if (bloqueadoPeloPlano.value) return
  // Reforço adicional: sem fundos avisa; senão pede para aceitar antes de registar.
  if (reforcoAdicional.value > 0 && !reforcoEstaAceite.value && !soMudaEstado.value) {
    popup.value = semFundosParaReforco.value ? 'semFundos' : 'reforco'
    return
  }

  const corpo = corpoGasto.value!

  aProcessar.value = true
  try {
    const extra = reforcoEstaAceite.value ? { reforcoAdicional: reforcoAceite.value!.valor } : {}
    const idEditar = id.value
    await comOperacao(
      t('gastos.aRegistar'),
      () => (idEditar !== null ? gastos.atualizar(idEditar, corpo, extra) : gastos.criar(corpo, { ...extra, lembrete: form.lembrete })),
      t(idEditar !== null ? 'gastos.atualizadoSucesso' : 'gastos.registadoSucesso'),
    )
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
          <select id="gasto-mes" v-model="form.plano">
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
          <label for="gasto-conta">{{ t('comum.conta') }}</label>
          <select id="gasto-conta" v-model="form.id_conta">
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
            <optgroup
              v-for="grupo in agruparContasPorTipo(contasDoPlano)"
              :key="grupo.tipo"
              :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
            >
              <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }}<template v-if="ibanVisivel(conta)"> — {{ ibanVisivel(conta) }}</template> ({{ conta.sigla_da_moeda }})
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
          <label for="gasto-tipo">{{ t('comum.tipo') }}</label>
          <select id="gasto-tipo" v-model="form.tipo_de_gasto">
            <option v-for="tipo in tiposDeGasto" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="gasto-subtipo">{{ t('comum.subtipo') }}</label>
          <select id="gasto-subtipo" v-model="form.subtipo">
            <option v-for="subtipo in subtiposDeGasto" :key="subtipo" :value="subtipo">
              {{ subtipo }}
            </option>
          </select>
          <small v-if="ehContaRefeicao" class="fraco" data-testid="subtipo-refeicao">
            {{ t('gastos.subtipoRefeicao') }}
          </small>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="gasto-valor">{{ t('comum.valorEuro') }}</label>
          <CampoNumero
            id="gasto-valor"
            v-model="form.valor"
            min="0.01"
          />
          <small
            v-if="disponivelNoPlano !== null && planoEscolhido"
            class="fraco"
            data-testid="disponivel-plano"
            :style="excedePlano ? 'color: var(--erro); font-weight: 600;' : ''"
          >
            {{
              t('gastos.disponivelNoPlano', {
                valor: formatarDinheiro(Math.max(0, disponivelNoPlano), planoEscolhido.sigla_da_moeda),
              })
            }}
          </small>
        </div>
        <div v-if="reforcoAdicional > 0 && planoEscolhido" class="campo" data-testid="reforco-adicional-campo">
          <label for="gasto-reforco-adicional">{{ t('gastos.reforcoAdicional') }}</label>
          <input
            id="gasto-reforco-adicional"
            class="campo--calculado"
            type="text"
            readonly
            tabindex="-1"
            :value="formatarDinheiro(reforcoAdicional, planoEscolhido.sigla_da_moeda)"
            data-testid="reforco-adicional"
          />
          <small class="fraco">
            {{ reforcoEstaAceite ? t('gastos.reforcoAdicionalAceite') : t('gastos.reforcoAdicionalNota') }}
          </small>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="gasto-descricao">{{ t('comum.descricao') }}</label>
          <input id="gasto-descricao" v-model="form.descricao" type="text" placeholder="Supermercado" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="gasto-data">{{ t('comum.diaOpcional') }}</label>
          <input
            id="gasto-data"
            v-model="form.data"
            type="date"
            :max="form.estado === 'Pendente' ? undefined : dataHoje()"
          />
          <small class="fraco">{{ t('comum.diaBranco') }}</small>
        </div>
        <CampoEstado id="gasto-estado" v-model="form.estado" :nota="t('gastos.pendenteNota')" />
      </div>

      <div v-if="!emEdicao" class="linha">
        <CampoLembrete id="gasto-lembrete" v-model="form.lembrete" />
      </div>

      <p v-if="planoInativo && !soMudaEstado" class="aviso aviso--erro">{{ t('gastos.planoNaoAtivo') }}</p>
      <p v-else-if="semPercentagens" class="aviso aviso--erro">
        {{ t('planos.semPercentagensDefinidas') }}
        <NuxtLink :to="`/planos/inserir?plano=${encodeURIComponent(form.plano)}`">{{ t('planos.definePercentagens') }}</NuxtLink>
        {{ t('comum.primeiro') }}.
      </p>
      <p v-else-if="excedePlano && !categoriaReforcavel" class="aviso aviso--erro" data-testid="excede-plano">
        {{ t('gastos.excedePlano') }}
        <NuxtLink to="/planos/reforcar">{{ t('gastos.reforcarPlano') }}</NuxtLink>.
      </p>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || semPlano || semConta || semContaNaMoeda || bloqueadoPeloPlano"
        >
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('gastos.registarGasto') }}
        </button>
        <NuxtLink class="btn" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
      </div>
    </form>

    <Teleport to="body">
      <div v-if="popup === 'reforco'" class="modal-fundo" data-testid="popup-reforco" @click.self="recusarReforco">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="reforco-titulo">
          <h2 id="reforco-titulo">{{ t('gastos.reforcoPopupTitulo') }}</h2>
          <p class="modal__texto" data-testid="popup-reforco-texto">
            {{
              t('gastos.reforcoPopupTexto', {
                valor: formatarDinheiro(paraCentimos(form.valor), siglaPlano),
                categoria: form.tipo_de_gasto,
                disponivel: formatarDinheiro(Math.max(0, disponivelNoPlano ?? 0), siglaPlano),
                reforco: formatarDinheiro(reforcoAdicional, siglaPlano),
              })
            }}
          </p>
          <div class="acoes">
            <button class="btn" type="button" data-testid="reforco-recusar" @click="recusarReforco">
              {{ t('gastos.reforcoRecusar') }}
            </button>
            <button class="btn" type="button" data-testid="reforco-editar" @click="editarValor">
              {{ t('gastos.reforcoEditar') }}
            </button>
            <button class="btn btn--primario" type="button" data-testid="reforco-aceitar" @click="aceitarReforco">
              {{ t('gastos.reforcoAceitarRegistar') }}
            </button>
          </div>
        </div>
      </div>
      <div v-else-if="popup === 'semFundos'" class="modal-fundo" data-testid="popup-sem-fundos" @click.self="fecharPopup">
        <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="sem-fundos-titulo">
          <h2 id="sem-fundos-titulo">{{ t('gastos.semFundosTitulo') }}</h2>
          <p class="modal__texto" data-testid="popup-sem-fundos-texto">
            {{
              t('gastos.semFundosTexto', {
                reforco: formatarDinheiro(reforcoAdicional, siglaPlano),
                categoria: form.tipo_de_gasto,
                fundos: formatarDinheiro(Math.max(0, fundosParaReforco), siglaPlano),
              })
            }}
          </p>
          <div class="acoes">
            <button class="btn" type="button" data-testid="sem-fundos-editar" @click="editarValor">
              {{ t('gastos.reforcoEditar') }}
            </button>
            <button class="btn btn--primario" type="button" data-testid="sem-fundos-fechar" @click="fecharPopup">
              {{ t('comum.fechar') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
