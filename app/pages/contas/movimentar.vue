<script setup lang="ts">
import type { Conta, Movimento } from '~/types/dominio'
import { transferencia as transferir } from '~/db/cliente'

const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.depositoTransferenciaTitulo')} — Personal Management`) })

const route = useRoute()

const movimentos = useRecursos<Movimento>('movimentos')
const { data: contas, refresh: refreshContas } = useDados<Conta>('contas')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const operacao = ref<'deposito' | 'transferencia'>(
  route.query.operacao === 'transferencia' ? 'transferencia' : 'deposito',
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
  descricao: '',
})

const semConta = computed(() => !(contas.value ?? []).length)

/** Contas que podem ser origem de uma transferência (todas menos Refeição). */
const contasOrigem = computed(() =>
  (contas.value ?? []).filter((conta) => conta.tipo_de_conta !== 'Refeição'),
)

/** Destinos válidos para uma dada conta de origem. */
function destinosDe(conta: Conta): Conta[] {
  // Poupança só transfere para a conta à Ordem associada (conta mãe).
  if (conta.tipo_de_conta === 'Poupança') {
    const mae = (contas.value ?? []).find((c) => c.id_conta === conta.id_conta_mae)
    return mae ? [mae] : []
  }
  // Ordem: outras contas à Ordem + corretoras (Investimento independente) +
  // as Poupanças (incluindo investimento) ligadas a ela (conta mãe).
  if (conta.tipo_de_conta === 'Ordem') {
    return (contas.value ?? []).filter(
      (c) =>
        c.id_conta !== conta.id_conta &&
        (c.tipo_de_conta === 'Ordem' ||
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
  sucesso.value = ''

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
    await movimentos.criar({
      id_conta: Number(deposito.id_conta),
      tipo_operacao: negativo ? 'Acerto' : 'Depósito',
      data: deposito.data,
      descricao: deposito.descricao.trim() || (negativo ? 'Acerto' : 'Depósito'),
      valor: valorCentimos,
    })
    sucesso.value = t('contas.depositoRegistado')
    deposito.valor = 0
    deposito.descricao = ''
    await refreshContas()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function guardarTransferencia() {
  erro.value = ''
  sucesso.value = ''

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
  if (paraCentimos(transferencia.valor) <= 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  if (paraCentimos(transferencia.taxa) < 0) {
    erro.value = t('contas.erroTaxaNegativa')
    return
  }

  aProcessar.value = true
  try {
    await transferir({
      id_conta_origem: Number(transferencia.id_conta_origem),
      id_conta_destino: Number(transferencia.id_conta_destino),
      data: transferencia.data,
      descricao: transferencia.descricao.trim(),
      valor: paraCentimos(transferencia.valor),
      taxa: paraCentimos(transferencia.taxa),
    })
    sucesso.value = t('contas.transferenciaRegistada')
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
    <h2>{{ t('contas.depositoTransferenciaTitulo') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semConta" class="aviso aviso--erro">
      {{ t('comum.semConta') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink> {{ t('comum.primeiro') }}.
    </p>

    <template v-else>
      <div class="filtros" style="margin-bottom: 1rem">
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
            <input id="dep-valor" v-model.number="deposito.valor" type="number" step="0.01" placeholder="10,00" />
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
            <SaldoConta :conta="contaOrigemSelecionada" />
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
            <input id="trans-data" v-model="transferencia.data" type="date" :max="dataHoje()" />
          </div>
          <div class="campo">
            <label for="trans-valor">{{ t('comum.valorEuro') }}</label>
            <input id="trans-valor" v-model.number="transferencia.valor" type="number" step="0.01" min="0.01" placeholder="10,00" />
          </div>
        </div>

        <div class="campo">
          <label for="trans-taxa">{{ t('contas.taxaTransferencia') }}</label>
          <input
            id="trans-taxa"
            v-model.number="transferencia.taxa"
            type="number"
            step="0.01"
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

        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aProcessar || semContaTransferencia">
            {{ aProcessar ? t('contas.aTransferir') : t('contas.transferir') }}
          </button>
          <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
        </div>
      </form>
    </template>
  </section>
</template>
