<script setup lang="ts">
import type { Conta, EstadoLancamento, Movimento, TaxaCambio, TransferenciaPendente } from '~/types/dominio'
import { taxaEntre } from '~/utils/cambios'
import { efetuarTransferencia, levantamento as levantar, transferencia as transferir } from '~/db/cliente'

const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.depositoTransferenciaTitulo')} — Personal Management`) })

const route = useRoute()

const movimentos = useRecursos<Movimento>('movimentos')
const { data: contas, refresh: refreshContas } = useDados<Conta>('contas')

const erro = ref('')
const aProcessar = ref(false)

type TipoOperacao = 'deposito' | 'transferencia' | 'levantamento'
const operacao = ref<TipoOperacao>(
  route.query.operacao === 'transferencia' || route.query.operacao === 'levantamento'
    ? route.query.operacao
    : 'deposito',
)

const deposito = reactive({
  id_conta: '' as string | number,
  data: dataHoje(),
  valor: 0,
  descricao: '',
})

const transferencia = reactive({
  id_conta_origem: '' as string | number,
  id_conta_destino: '' as string | number,
  data: dataHoje(),
  valor: 0,
  taxa: 0,
  /** Quanto vale 1 unidade da moeda de origem na moeda de destino (só entre moedas diferentes). */
  cambio: null as number | null,
  descricao: '',
  /** «Pendente»: fica guardada sem mexer nos saldos, até passar a «Efetuado». */
  estado: 'Efetuado' as EstadoLancamento,
})

// Uma transferência pendente pode ter data futura (prevista); efetuada, no máximo hoje.
watch(
  () => transferencia.estado,
  (estado) => {
    if (estado === 'Efetuado' && transferencia.data > dataHoje()) transferencia.data = dataHoje()
  },
)

// Editar uma transferência pendente (`?operacao=transferencia&pendente=<id>`).
const transferenciasPendentes = useRecursos<TransferenciaPendente>('transferencias-pendentes')
const { data: listaPendentes } = useDados<TransferenciaPendente>('transferencias-pendentes')
const idPendente = computed(() => (route.query.pendente ? Number(route.query.pendente) : null))
const pendenteEmEdicao = computed(
  () => (listaPendentes.value ?? []).find((p) => p.id_pendente === idPendente.value) ?? null,
)

const levantamento = reactive({
  id_conta: '' as string | number,
  id_conta_destino: '' as string | number,
  data: dataHoje(),
  valor: 0,
  taxa: 0,
  descricao: '',
})

/** Só as contas à Ordem permitem levantamentos. */
const contasLevantamento = computed(() =>
  (contas.value ?? []).filter((conta) => conta.tipo_de_conta === 'Ordem'),
)

const contaLevantamento = computed(() =>
  contasLevantamento.value.find((c) => c.id_conta === Number(levantamento.id_conta)),
)

/** Carteiras físicas / bolso que podem receber o levantamento: as da moeda da conta à Ordem. */
const carteirasLevantamento = computed(() =>
  (contas.value ?? []).filter(
    (c) => c.tipo_de_conta === 'Carteira' && c.sigla_da_moeda === contaLevantamento.value?.sigla_da_moeda,
  ),
)

const carteiraLevantamento = computed(() =>
  carteirasLevantamento.value.find((c) => c.id_conta === Number(levantamento.id_conta_destino)),
)

// Ao mudar de conta à Ordem, mantém a carteira se continuar válida; senão escolhe a primeira.
watch(
  carteirasLevantamento,
  (lista) => {
    if (!lista.some((c) => c.id_conta === Number(levantamento.id_conta_destino))) {
      levantamento.id_conta_destino = lista[0]?.id_conta ?? ''
    }
  },
  { immediate: true },
)

/** Valor + taxa (em cêntimos) que sai da conta; e o saldo que fica. */
const totalLevantamento = computed(
  () => Math.max(paraCentimos(levantamento.valor || 0), 0) + Math.max(paraCentimos(levantamento.taxa || 0), 0),
)
// O disponível não conta o que está reservado em transferências pendentes.
const { disponivel } = useReservado()
const disponivelLevantar = computed(() => (contaLevantamento.value ? disponivel(contaLevantamento.value) : 0))
const saldoAposLevantamento = computed(() => disponivelLevantar.value - totalLevantamento.value)

const semConta = computed(() => !(contas.value ?? []).length)

/** Contas que podem ser origem de uma transferência (todas menos Refeição). */
const contasOrigem = computed(() =>
  (contas.value ?? []).filter((conta) => conta.tipo_de_conta !== 'Refeição'),
)

/**
 * Moedas diferentes só entre contas à Ordem (com taxa de câmbio); nos outros
 * casos o destino tem de ser da mesma moeda da origem.
 */
function moedaPermitida(origem: Conta, destino: Conta): boolean {
  return (
    origem.sigla_da_moeda === destino.sigla_da_moeda ||
    (origem.tipo_de_conta === 'Ordem' && destino.tipo_de_conta === 'Ordem')
  )
}

/** Destinos válidos para uma dada conta de origem. */
function destinosDe(conta: Conta): Conta[] {
  return destinosPorTipo(conta).filter((destino) => moedaPermitida(conta, destino))
}

function destinosPorTipo(conta: Conta): Conta[] {
  // Poupança só transfere para a conta à Ordem associada (conta mãe).
  if (conta.tipo_de_conta === 'Poupança') {
    const mae = (contas.value ?? []).find((c) => c.id_conta === conta.id_conta_mae)
    return mae ? [mae] : []
  }
  // Ordem e Carteira física: contas à Ordem, carteiras e corretoras (Investimento
  // independente); a Ordem também para as Poupanças (incluindo investimento)
  // ligadas a ela (conta mãe). A carteira não tem Poupanças ligadas.
  if (ehContaCorrente(conta)) {
    return (contas.value ?? []).filter(
      (c) =>
        c.id_conta !== conta.id_conta &&
        (ehContaCorrente(c) ||
          c.tipo_de_conta === 'Investimento' ||
          c.id_conta_mae === conta.id_conta),
    )
  }
  // Investimento: todas excepto ela mesma e Refeição.
  return (contas.value ?? []).filter(
    (c) => c.id_conta !== conta.id_conta && c.tipo_de_conta !== 'Refeição',
  )
}

const contaOrigemSelecionada = computed(() =>
  (contas.value ?? []).find((c) => c.id_conta === Number(transferencia.id_conta_origem)),
)

const contaDestinoSelecionada = computed(() =>
  (contas.value ?? []).find((c) => c.id_conta === Number(transferencia.id_conta_destino)),
)

/** Origem e destino em moedas diferentes: pede a taxa de câmbio. */
const comCambio = computed(
  () =>
    !!contaOrigemSelecionada.value &&
    !!contaDestinoSelecionada.value &&
    contaOrigemSelecionada.value.sigla_da_moeda !== contaDestinoSelecionada.value.sigla_da_moeda,
)

const siglaOrigem = computed(() => contaOrigemSelecionada.value?.sigla_da_moeda ?? MOEDA_PADRAO)

// Câmbios do utilizador (`/cambios`): a taxa entre as duas moedas é preenchida
// automaticamente; se ainda não existir, o servidor guarda a que for usada.
const { data: taxas } = useDados<TaxaCambio>('taxas-cambio')
const parCambio = computed(() =>
  comCambio.value ? `${contaOrigemSelecionada.value!.sigla_da_moeda}|${contaDestinoSelecionada.value!.sigla_da_moeda}` : '',
)
const cambioGuardado = computed(() =>
  comCambio.value
    ? taxaEntre(taxas.value, contaOrigemSelecionada.value!.sigla_da_moeda, contaDestinoSelecionada.value!.sigla_da_moeda)
    : null,
)
let ultimoParCambio = ''
watch(
  [parCambio, cambioGuardado],
  () => {
    if (!parCambio.value) {
      ultimoParCambio = ''
      return
    }
    // Outro par de moedas: usa o câmbio guardado (ou limpa o campo).
    if (parCambio.value !== ultimoParCambio) {
      ultimoParCambio = parCambio.value
      transferencia.cambio = cambioGuardado.value
      return
    }
    // Os câmbios chegaram depois: preenche se o campo estiver vazio.
    if (!(Number(transferencia.cambio) > 0) && cambioGuardado.value) transferencia.cambio = cambioGuardado.value
  },
  { immediate: true },
)

// Preenche o formulário com a transferência pendente (com as contas já carregadas).
let preenchida: number | null = null
watch(
  [pendenteEmEdicao, contas],
  ([p, lista]) => {
    if (!p || !lista?.length || preenchida === p.id_pendente) return
    preenchida = p.id_pendente
    operacao.value = 'transferencia'
    Object.assign(transferencia, {
      id_conta_origem: p.id_conta_origem,
      id_conta_destino: p.id_conta_destino,
      data: p.data,
      valor: euroDeCentimos(p.valor),
      taxa: euroDeCentimos(p.taxa),
      cambio: p.cambio,
      descricao: p.descricao,
      estado: 'Pendente',
    })
    // O câmbio é o da transferência: o par não conta como «outro par de moedas».
    ultimoParCambio = parCambio.value
  },
  { immediate: true },
)

/** Valor que entra na conta de destino (em cêntimos), já convertido. */
const valorConvertido = computed(() => {
  const cambio = Number(transferencia.cambio)
  if (!comCambio.value || !Number.isFinite(cambio) || cambio <= 0) return 0
  return Math.round(paraCentimos(transferencia.valor) * cambio)
})

const contaDeposito = computed(() =>
  (contas.value ?? []).find((c) => c.id_conta === Number(deposito.id_conta)),
)

const contasDestino = computed(() => {
  const origem = contaOrigemSelecionada.value
  return origem ? destinosDe(origem) : []
})

/** Todas as contas visíveis no select de destino (mostradas mesmo quando `disabled`). */
const contasDestinoTodas = computed(() =>
  (contas.value ?? []).filter((c) => c.tipo_de_conta !== 'Refeição'),
)

/** IDs das contas que são destinos válidos para a origem selecionada. */
const destinosValidos = computed(() => new Set(contasDestino.value.map((c) => c.id_conta)))

function destinoPermitido(conta: Conta): boolean {
  return destinosValidos.value.has(conta.id_conta)
}

const semContaTransferencia = computed(
  () => !contasOrigem.value.some((conta) => destinosDe(conta).length > 0),
)

/** Pré-selecção a partir dos atalhos (?operacao=deposito&id_conta=… / ?operacao=transferencia&origem=…). */
watch(
  contas,
  () => {
    const lista = contas.value ?? []
    if (!lista.length) return

    const idConta = route.query.id_conta ? Number(route.query.id_conta) : null
    const origemQuery = route.query.origem ? Number(route.query.origem) : null

    if (!deposito.id_conta) {
      deposito.id_conta = idConta ?? lista[0]!.id_conta
    }
    if (!levantamento.id_conta) {
      const valida = idConta !== null && contasLevantamento.value.some((c) => c.id_conta === idConta)
      levantamento.id_conta = (valida ? idConta : contasLevantamento.value[0]?.id_conta) ?? ''
    }
    if (!transferencia.id_conta_origem) {
      const origemValida =
        origemQuery !== null && contasOrigem.value.some((c) => c.id_conta === origemQuery)
      transferencia.id_conta_origem =
        (origemValida ? origemQuery : contasOrigem.value[0]?.id_conta) ?? ''
    }
    if (!transferencia.id_conta_destino) {
      transferencia.id_conta_destino = contasDestino.value[0]?.id_conta ?? ''
    }
  },
  { immediate: true },
)

/** Quando a origem muda, garante que o destino continua válido. */
watch(
  () => transferencia.id_conta_origem,
  () => {
    const validas = contasDestino.value
    const atual = Number(transferencia.id_conta_destino)
    if (!validas.some((c) => c.id_conta === atual)) {
      transferencia.id_conta_destino = validas[0]?.id_conta ?? ''
    }
  },
)

const sigla = computed(() => {
  const conta = (contas.value ?? []).find(
    (c) => c.id_conta === Number(deposito.id_conta),
  )
  return conta?.sigla_da_moeda ?? MOEDA_PADRAO
})

async function guardarDeposito() {
  erro.value = ''

  if (!deposito.id_conta) {
    erro.value = t('contas.erroEscolherConta')
    return
  }
  if (!deposito.data) {
    erro.value = t('comum.erroData')
    return
  }
  const valorCentimos = paraCentimos(deposito.valor)
  if (valorCentimos === 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  // Valor negativo = acerto (debitar uma conta com saldo a mais). Valor positivo
  // = depósito normal.
  const negativo = valorCentimos < 0

  aProcessar.value = true
  try {
    const corpo = {
      id_conta: Number(deposito.id_conta),
      tipo_operacao: negativo ? 'Acerto' : 'Depósito',
      data: deposito.data,
      descricao: deposito.descricao.trim() || (negativo ? 'Acerto' : 'Depósito'),
      valor: valorCentimos,
    } as const
    await comOperacao(t('contas.aRegistar'), () => movimentos.criar(corpo), t('contas.depositoRegistado'))
    deposito.valor = 0
    deposito.descricao = ''
    await refreshContas()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function guardarLevantamento() {
  erro.value = ''

  const conta = contaLevantamento.value
  if (!conta) {
    erro.value = t('contas.erroEscolherConta')
    return
  }
  const carteira = carteiraLevantamento.value
  if (!carteira) {
    erro.value = t('erros.levantamentoCarteira')
    return
  }
  if (!levantamento.data) {
    erro.value = t('comum.erroData')
    return
  }
  const valor = paraCentimos(levantamento.valor || 0)
  const taxa = paraCentimos(levantamento.taxa || 0)
  if (valor <= 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  if (taxa < 0) {
    erro.value = t('contas.erroTaxaLevantamentoNegativa')
    return
  }
  if (valor + taxa > disponivelLevantar.value) {
    erro.value = t('contas.erroLevantamentoSaldo')
    return
  }

  aProcessar.value = true
  try {
    const corpo = {
      id_conta: conta.id_conta,
      id_conta_destino: carteira.id_conta,
      data: levantamento.data,
      valor,
      taxa,
      descricao: levantamento.descricao.trim(),
    }
    await comOperacao(t('contas.aRegistar'), () => levantar(corpo), t('contas.levantamentoRegistado'))
    levantamento.valor = 0
    levantamento.taxa = 0
    levantamento.descricao = ''
    await refreshContas()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function guardarTransferencia() {
  erro.value = ''

  if (!transferencia.id_conta_origem || !transferencia.id_conta_destino) {
    erro.value = t('contas.erroOrigemDestino')
    return
  }
  if (Number(transferencia.id_conta_origem) === Number(transferencia.id_conta_destino)) {
    erro.value = t('contas.erroOrigemIgualDestino')
    return
  }
  if (!transferencia.data) {
    erro.value = t('comum.erroData')
    return
  }
  // Só transferências que já aconteceram (o servidor também recusa datas futuras).
  const pendente = transferencia.estado === 'Pendente'
  if (!pendente && transferencia.data > dataHoje()) {
    erro.value = t('erros.dataFutura')
    return
  }
  if (paraCentimos(transferencia.valor) <= 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  if (paraCentimos(transferencia.taxa) < 0) {
    erro.value = t('contas.erroTaxaNegativa')
    return
  }
  if (comCambio.value && !(Number(transferencia.cambio) > 0)) {
    erro.value = t('contas.erroCambio')
    return
  }

  const idEditar = pendenteEmEdicao.value?.id_pendente ?? null
  aProcessar.value = true
  try {
    const corpo = {
      id_conta_origem: Number(transferencia.id_conta_origem),
      id_conta_destino: Number(transferencia.id_conta_destino),
      data: transferencia.data,
      descricao: transferencia.descricao.trim(),
      valor: paraCentimos(transferencia.valor),
      taxa: paraCentimos(transferencia.taxa),
      ...(comCambio.value ? { cambio: Number(transferencia.cambio) } : {}),
    }
    if (idEditar !== null) {
      await comOperacao(
        t(pendente ? 'comum.aGuardar' : 'contas.aTransferir'),
        () => (pendente ? transferenciasPendentes.atualizar(idEditar, corpo) : efetuarTransferencia(idEditar, corpo)),
        t(pendente ? 'contas.pendenteAtualizada' : 'contas.transferenciaEfetuada'),
      )
      await navigateTo(pendente ? '/contas/pendentes' : '/contas')
      return
    }
    await comOperacao(
      t(pendente ? 'comum.aGuardar' : 'contas.aTransferir'),
      () => (pendente ? transferenciasPendentes.criar(corpo) : transferir(corpo)),
      t(pendente ? 'contas.pendenteRegistada' : 'contas.transferenciaRegistada'),
    )
    transferencia.estado = 'Efetuado'
    transferencia.valor = 0
    transferencia.taxa = 0
    transferencia.descricao = ''
    await refreshContas()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ pendenteEmEdicao ? t('contas.editarPendente') : t('contas.depositoTransferenciaTitulo') }}</h2>

    <Avisos :erro="erro" />

    <p v-if="semConta" class="aviso aviso--erro">
      {{ t('comum.semConta') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink> {{ t('comum.primeiro') }}.
    </p>

    <template v-else>
      <div v-if="idPendente === null" class="filtros" style="margin-bottom: 1rem">
        <button
          class="btn"
          :class="{ 'filtros__item--ativo': operacao === 'deposito' }"
          @click="operacao = 'deposito'"
        >
          {{ t('contas.deposito') }}
        </button>
        <button
          class="btn"
          :class="{ 'filtros__item--ativo': operacao === 'transferencia' }"
          @click="operacao = 'transferencia'"
        >
          {{ t('contas.transferencia') }}
        </button>
        <button
          class="btn"
          data-testid="separador-levantamento"
          :class="{ 'filtros__item--ativo': operacao === 'levantamento' }"
          @click="operacao = 'levantamento'"
        >
          {{ t('contas.levantamento') }}
        </button>
      </div>

      <form v-if="operacao === 'deposito'" @submit.prevent="guardarDeposito">
        <div class="campo">
          <label for="dep-conta">{{ t('contas.contaCreditar') }}</label>
          <select id="dep-conta" v-model="deposito.id_conta">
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
          <SaldoConta :conta="contaDeposito" />
        </div>

        <div class="linha">
          <div class="campo">
            <label for="dep-data">{{ t('comum.data') }}</label>
            <input id="dep-data" v-model="deposito.data" type="date" :max="dataHoje()" />
          </div>
          <div class="campo">
            <label for="dep-valor">{{ t('comum.valorSigla', { sigla }) }}</label>
            <CampoNumero id="dep-valor" v-model="deposito.valor" placeholder="10,00" />
            <small class="fraco">{{ t('contas.descricaoAcerto') }}</small>
          </div>
        </div>

        <div class="campo">
          <label for="dep-descricao">{{ t('comum.descricaoOpcional') }}</label>
          <input id="dep-descricao" v-model="deposito.descricao" type="text" :placeholder="t('contas.placeholderDeposito')" />
        </div>

        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aProcessar">
            {{ aProcessar ? t('contas.aRegistar') : t('contas.registarDeposito') }}
          </button>
          <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
        </div>
      </form>

      <form v-else-if="operacao === 'levantamento'" data-testid="form-levantamento" @submit.prevent="guardarLevantamento">
        <p v-if="!contasLevantamento.length" class="aviso aviso--info">
          {{ t('contas.semContaOrdemLevantamento') }}
        </p>

        <template v-else>
          <div class="campo">
            <label for="lev-conta">{{ t('contas.contaLevantar') }}</label>
            <select id="lev-conta" v-model="levantamento.id_conta">
              <option value="" disabled>{{ t('comum.escolherConta') }}</option>
              <option v-for="conta in contasLevantamento" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }}
              </option>
            </select>
          </div>

          <div class="campo">
            <label for="lev-carteira">{{ t('contas.carteiraDestino') }}</label>
            <select id="lev-carteira" v-model="levantamento.id_conta_destino" :disabled="!carteirasLevantamento.length">
              <option value="" disabled>{{ t('comum.escolherConta') }}</option>
              <option v-for="conta in carteirasLevantamento" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }}
              </option>
            </select>
            <SaldoConta :conta="carteiraLevantamento" />
          </div>

          <p
            v-if="contaLevantamento && !carteirasLevantamento.length"
            class="aviso aviso--erro"
            data-testid="levantamento-sem-carteira"
          >
            {{ t('contas.semCarteiraLevantamento', { moeda: contaLevantamento.sigla_da_moeda }) }}
            <NuxtLink to="/contas/inserir?tipo=Carteira">{{ t('contas.criarCarteira') }}</NuxtLink>.
          </p>

          <p v-if="contaLevantamento" class="aviso aviso--info" style="margin-bottom: 1rem" data-testid="levantamento-disponivel">
            {{ t('contas.valorDisponivelLevantar') }}:
            <strong>{{ formatarDinheiro(disponivelLevantar, contaLevantamento.sigla_da_moeda) }}</strong>
          </p>

          <div class="linha">
            <div class="campo">
              <label for="lev-valor">{{ t('contas.valorLevantar') }}</label>
              <CampoNumero id="lev-valor" v-model="levantamento.valor" min="0.01" placeholder="10,00" />
            </div>
            <div class="campo">
              <label for="lev-taxa">{{ t('contas.taxaLevantamento') }}</label>
              <CampoNumero id="lev-taxa" v-model="levantamento.taxa" min="0" placeholder="0,00" />
            </div>
          </div>

          <p v-if="contaLevantamento && totalLevantamento > 0" class="fraco" data-testid="levantamento-resumo">
            {{ t('contas.totalDebitar') }}:
            <strong>{{ formatarDinheiro(totalLevantamento, contaLevantamento.sigla_da_moeda) }}</strong>
            · {{ t('contas.saldoAposLevantamento') }}:
            <strong :class="{ 'saldo-conta__valor--negativo': saldoAposLevantamento < 0 }">
              {{ formatarDinheiro(saldoAposLevantamento, contaLevantamento.sigla_da_moeda) }}
            </strong>
          </p>

          <div class="linha">
            <div class="campo">
              <label for="lev-data">{{ t('comum.data') }}</label>
              <input id="lev-data" v-model="levantamento.data" type="date" :max="dataHoje()" />
            </div>
            <div class="campo">
              <label for="lev-descricao">{{ t('comum.descricaoOpcional') }}</label>
              <input id="lev-descricao" v-model="levantamento.descricao" type="text" :placeholder="t('contas.placeholderLevantamento')" />
            </div>
          </div>
        </template>

        <div class="acoes">
          <button
            class="btn btn--primario"
            type="submit"
            :disabled="aProcessar || !contaLevantamento || !carteiraLevantamento || saldoAposLevantamento < 0"
          >
            {{ aProcessar ? t('contas.aRegistar') : t('contas.registarLevantamento') }}
          </button>
          <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
        </div>
      </form>

      <form v-else @submit.prevent="guardarTransferencia">
        <p v-if="semContaTransferencia" class="aviso aviso--info">
          {{ t('contas.semContaTransferencia') }}
          <NuxtLink to="/contas/inserir">{{ t('contas.criarOutraConta') }}</NuxtLink>.
        </p>

        <div class="linha">
          <div class="campo">
            <label for="trans-origem">{{ t('contas.contaOrigem') }}</label>
            <select id="trans-origem" v-model="transferencia.id_conta_origem">
              <option value="" disabled>{{ t('comum.escolherConta') }}</option>
              <optgroup
                v-for="grupo in agruparContasPorTipo(contasOrigem)"
                :key="grupo.tipo"
                :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
              >
                <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
                  {{ conta.nome }}
                </option>
              </optgroup>
            </select>
            <SaldoConta :conta="contaOrigemSelecionada" :exceto-pendente="idPendente" />
          </div>
          <div class="campo">
            <label for="trans-destino">{{ t('contas.contaDestino') }}</label>
            <select id="trans-destino" v-model="transferencia.id_conta_destino">
              <option value="" disabled>{{ t('comum.escolherConta') }}</option>
              <optgroup
                v-for="grupo in agruparContasPorTipo(contasDestinoTodas)"
                :key="grupo.tipo"
                :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
              >
                <option
                  v-for="conta in grupo.contas"
                  :key="conta.id_conta"
                  :value="conta.id_conta"
                  :disabled="!destinoPermitido(conta)"
                >
                  {{ conta.nome }}
                </option>
              </optgroup>
            </select>
            <SaldoConta :conta="contaDestinoSelecionada" />
          </div>
        </div>

        <div class="linha">
          <div class="campo">
            <label for="trans-data">{{ t('comum.data') }}</label>
            <input id="trans-data" v-model="transferencia.data" type="date" :max="transferencia.estado === 'Pendente' ? undefined : dataHoje()" />
          </div>
          <div class="campo">
            <label for="trans-valor">{{ t('comum.valorSigla', { sigla: siglaOrigem }) }}</label>
            <CampoNumero id="trans-valor" v-model="transferencia.valor" min="0.01" placeholder="10,00" />
          </div>
        </div>

        <div v-if="comCambio && contaOrigemSelecionada && contaDestinoSelecionada" class="campo" data-testid="trans-cambio">
          <label for="trans-cambio-valor">
            {{
              t('contas.cambioRotulo', {
                origem: contaOrigemSelecionada.sigla_da_moeda,
                destino: contaDestinoSelecionada.sigla_da_moeda,
              })
            }}
          </label>
          <CampoNumero
            id="trans-cambio-valor"
            v-model="transferencia.cambio"
            min="0"
            :placeholder="t('contas.cambioPlaceholder')"
          />
          <small class="fraco">
            {{
              t('contas.cambioAjuda', {
                origem: contaOrigemSelecionada.sigla_da_moeda,
                destino: contaDestinoSelecionada.sigla_da_moeda,
              })
            }}
          </small>
          <small v-if="cambioGuardado === null" class="fraco" data-testid="trans-cambio-novo">
            {{ t('cambios.seraGuardado') }}
          </small>
          <small v-else-if="Number(transferencia.cambio) === cambioGuardado" class="fraco" data-testid="trans-cambio-guardado">
            {{ t('cambios.preenchido') }}
          </small>
          <p class="aviso aviso--info" data-testid="trans-cambio-resumo">
            {{
              t('contas.cambioResumo', {
                debito: formatarDinheiro(paraCentimos(transferencia.valor), contaOrigemSelecionada.sigla_da_moeda),
                origem: contaOrigemSelecionada.nome,
                credito: formatarDinheiro(valorConvertido, contaDestinoSelecionada.sigla_da_moeda),
                destino: contaDestinoSelecionada.nome,
              })
            }}
          </p>
        </div>

        <div class="campo">
          <label for="trans-taxa">{{ t('contas.taxaTransferenciaSigla', { sigla: siglaOrigem }) }}</label>
          <CampoNumero
            id="trans-taxa"
            v-model="transferencia.taxa"
            min="0"
            placeholder="0,00"
          />
          <small class="fraco">
            {{ t('contas.taxaDescricao') }}
          </small>
        </div>

        <div class="campo">
          <label for="trans-descricao">{{ t('comum.descricaoOpcional') }}</label>
          <input id="trans-descricao" v-model="transferencia.descricao" type="text" :placeholder="t('contas.placeholderTransferencia')" />
        </div>

        <CampoEstado id="trans-estado" v-model="transferencia.estado" :nota="t('contas.pendenteNota')" />

        <div class="acoes">
          <button
            class="btn btn--primario"
            type="submit"
            :disabled="aProcessar || semContaTransferencia || (idPendente !== null && !pendenteEmEdicao)"
          >
            <template v-if="transferencia.estado === 'Pendente'">
              {{ aProcessar ? t('comum.aGuardar') : pendenteEmEdicao ? t('comum.guardarAlteracoes') : t('contas.registarPendente') }}
            </template>
            <template v-else>{{ aProcessar ? t('contas.aTransferir') : t('contas.transferir') }}</template>
          </button>
          <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
        </div>
      </form>
    </template>
  </section>
</template>
