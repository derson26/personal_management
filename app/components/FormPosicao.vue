<script setup lang="ts">
import type { Conta, PosicaoInvestimento } from '~/types/dominio'

/**
 * Formulário de uma ação (posição) de uma conta de investimento: registar ou
 * editar. Usado na página `contas/posicao-inserir.vue` e no popup «Editar ação»
 * de `/contas`. Ao editar emite `guardado` (quem o usa decide para onde ir); ao
 * registar fica no formulário para a ação seguinte.
 */
const props = defineProps<{
  /** Ação a editar (`null` = registar uma nova). */
  id?: number | null
  /** Conta de investimento escolhida de início (registar). */
  idConta?: number | null
  /** Dentro de um popup: o botão secundário é «Cancelar» (emite `cancelar`). */
  modal?: boolean
}>()

const emit = defineEmits<{
  guardado: [idConta: number]
  cancelar: []
}>()

const { t } = useI18n()

const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')

const { data: contas } = useDados<Conta>('contas')
const { data: listaPosicoes } = useDados<PosicaoInvestimento>('posicoes-investimento')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => props.id ?? null)
const idContaInicial = computed(() => props.idConta ?? null)
const emEdicao = computed(() => id.value !== null)

/** Última atualização da ação a editar (só leitura: o servidor grava-a ao guardar). */
const atualizadoEm = computed(
  () => (listaPosicoes.value ?? []).find((p) => p.id_posicao === id.value)?.atualizado_em ?? null,
)

const contasInvestimento = computed(() =>
  (contas.value ?? []).filter((conta) => ehContaInvestimento(conta)),
)
const semContaInvestimento = computed(() => !contasInvestimento.value.length)

/** N.º de ações da conta escolhida (botão «Ver ações desta conta», fora do popup). */
const numAcoesConta = computed(() =>
  form.id_conta ? (listaPosicoes.value ?? []).filter((p) => p.id_conta === Number(form.id_conta)).length : 0,
)

const form = reactive({
  id_conta: '' as string | number,
  tipo: 'Ação',
  ticker: '',
  nome: '',
  isin: '',
  industria: '',
  quantidade: 0,
  data_compra: '',
  preco_medio: null as number | null,
  preco_venda_hoje: null as number | null,
  preco_ultimo: null as number | null,
  estrategia: '',
  capitalizacao: '',
  pais: '',
  bolsa_nome: '',
  bolsa_codigo: '',
  /** Moeda do ativo ('' = a da conta) e taxa de câmbio manual para a moeda da conta. */
  sigla_da_moeda: '',
  taxa_cambio: null as number | null,
})

const siglaConta = computed(
  () =>
    contasInvestimento.value.find((conta) => conta.id_conta === Number(form.id_conta))?.sigla_da_moeda ??
    MOEDA_PADRAO,
)

watch(
  [id, idContaInicial, contas, listaPosicoes],
  () => {
    if (idContaInicial.value !== null) {
      form.id_conta = idContaInicial.value
    } else if (!form.id_conta && contasInvestimento.value.length) {
      form.id_conta = contasInvestimento.value[0]!.id_conta
    }

    const registo = (listaPosicoes.value ?? []).find(
      (posicao) => posicao.id_posicao === id.value,
    )
    if (!registo) return

    form.id_conta = registo.id_conta
    form.tipo = registo.tipo
    form.ticker = registo.ticker
    form.nome = registo.nome ?? ''
    form.isin = registo.isin ?? ''
    form.industria = registo.industria ?? ''
    form.quantidade = registo.quantidade
    form.data_compra = registo.data_compra ?? ''
    form.preco_medio = registo.preco_medio === null ? null : euroDeCentimos(registo.preco_medio)
    form.preco_venda_hoje = registo.preco_venda_hoje === null ? null : euroDeCentimos(registo.preco_venda_hoje)
    form.preco_ultimo = registo.preco_ultimo === null ? null : euroDeCentimos(registo.preco_ultimo)
    form.estrategia = registo.estrategia ?? ''
    form.capitalizacao = registo.capitalizacao ?? ''
    form.pais = registo.pais ?? ''
    form.bolsa_nome = registo.bolsa_nome ?? ''
    form.bolsa_codigo = registo.bolsa_codigo ?? ''
    form.sigla_da_moeda = registo.sigla_da_moeda ?? ''
    form.taxa_cambio = registo.taxa_cambio
  },
  { immediate: true },
)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!form.id_conta) {
    erro.value = t('contas.erroEscolherInvestimento')
    return
  }
  if (!form.nome.trim()) {
    erro.value = t('contas.erroNomeAtivo')
    return
  }
  if (!form.industria.trim()) {
    erro.value = t('contas.erroIndustria')
    return
  }
  const siglaAtivo = form.sigla_da_moeda || siglaConta.value
  const outraMoeda = siglaAtivo !== siglaConta.value
  if (outraMoeda && !(Number(form.taxa_cambio) > 0)) {
    erro.value = t('contas.erroCambioAcao', { moeda: siglaAtivo, conta: siglaConta.value })
    return
  }
  if (Number(form.quantidade) <= 0) {
    erro.value = t('comum.erroQuantidade')
    return
  }

  const corpo = {
    id_conta: Number(form.id_conta),
    tipo: form.tipo,
    // O ticker deixou de ser pedido: as posições antigas mantêm o seu; as novas
    // guardam o nome do ativo (a coluna é obrigatória).
    ticker: form.ticker.trim() || form.nome.trim(),
    nome: form.nome.trim(),
    isin: form.isin.trim() || null,
    industria: form.industria.trim(),
    quantidade: Number(form.quantidade),
    data_compra: form.data_compra || null,
    preco_medio: form.preco_medio === null ? null : paraCentimos(form.preco_medio),
    preco_venda_hoje: form.preco_venda_hoje === null ? null : paraCentimos(form.preco_venda_hoje),
    preco_ultimo: form.preco_ultimo === null ? null : paraCentimos(form.preco_ultimo),
    estrategia: form.estrategia || null,
    capitalizacao: form.capitalizacao || null,
    pais: form.pais.trim() || null,
    bolsa_nome: form.bolsa_nome.trim() || null,
    bolsa_codigo: form.bolsa_codigo.trim() || null,
    sigla_da_moeda: siglaAtivo,
    taxa_cambio: outraMoeda ? Number(form.taxa_cambio) : null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await posicoes.atualizar(id.value, corpo)
      emit('guardado', corpo.id_conta)
      return
    }
    await posicoes.criar(corpo)
    // Fica no formulário para registar a ação seguinte (mantém a conta e o tipo).
    sucesso.value = t('contas.acaoRegistada', { nome: corpo.nome })
    form.ticker = ''
    form.nome = ''
    form.isin = ''
    form.industria = ''
    form.quantidade = 0
    form.data_compra = ''
    form.preco_medio = null
    form.preco_venda_hoje = null
    form.preco_ultimo = null
    form.estrategia = ''
    form.capitalizacao = ''
    form.pais = ''
    form.bolsa_nome = ''
    form.bolsa_codigo = ''
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <div>
    <Avisos :erro="erro" :sucesso="sucesso" />

  <p v-if="semContaInvestimento" class="aviso aviso--erro">
    {{ t('contas.semContaInvestimentoDetalhe') }}
    <NuxtLink to="/contas/inserir">{{ t('contas.criarContaInvestimento') }}</NuxtLink>
    {{ t('comum.primeiro') }}.
  </p>

  <form @submit.prevent="guardar">
    <div class="campo">
      <label for="posicao-conta">{{ t('contas.contaInvestimento') }}</label>
      <select id="posicao-conta" v-model="form.id_conta">
        <option value="" disabled>{{ t('comum.escolherConta') }}</option>
        <option v-for="conta in contasInvestimento" :key="conta.id_conta" :value="conta.id_conta">
          {{ conta.nome }} ({{ conta.sigla_da_moeda }})
        </option>
      </select>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="posicao-nome">{{ t('contas.nomeAtivo') }}</label>
        <input id="posicao-nome" v-model="form.nome" type="text" placeholder="Apple Inc." />
      </div>
      <div class="campo">
        <label for="posicao-tipo">{{ t('contas.tipoProduto') }}</label>
        <select id="posicao-tipo" v-model="form.tipo">
          <option v-for="tipo in TIPOS_POSICAO" :key="tipo" :value="tipo">{{ tipo }}</option>
        </select>
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="posicao-industria">{{ t('contas.industria') }}</label>
        <input
          id="posicao-industria"
          v-model="form.industria"
          type="text"
          placeholder="ex.: Tecnologia"
        />
      </div>
      <div class="campo">
        <label for="posicao-quantidade">{{ t('contas.quantidade') }}</label>
        <CampoNumero
          id="posicao-quantidade"
          v-model="form.quantidade"
          min="0"
        />
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="posicao-data">{{ t('contas.dataCompra') }}</label>
        <input id="posicao-data" v-model="form.data_compra" type="date" :max="dataHoje()" />
      </div>
      <div class="campo">
        <label for="posicao-isin">{{ t('contas.isinOpcional') }}</label>
        <input id="posicao-isin" v-model="form.isin" type="text" placeholder="US0378331005" />
      </div>
    </div>

    <CamposBolsaAcao
      v-model:pais="form.pais"
      v-model:bolsa-nome="form.bolsa_nome"
      v-model:bolsa-codigo="form.bolsa_codigo"
      prefixo="posicao"
    />

    <CamposEstrategiaAcao
      v-model:preco-medio="form.preco_medio"
      v-model:preco-venda-hoje="form.preco_venda_hoje"
      v-model:preco-ultimo="form.preco_ultimo"
      v-model:estrategia="form.estrategia"
      v-model:capitalizacao="form.capitalizacao"
      v-model:moeda="form.sigla_da_moeda"
      v-model:taxa-cambio="form.taxa_cambio"
      prefixo="posicao"
      :sigla-conta="siglaConta"
    />

    <p v-if="emEdicao" class="fraco" data-testid="posicao-atualizado">
      {{ t('contas.ultimaAtualizacao') }}: {{ formatarDataHoraUtc(atualizadoEm) }}
    </p>

    <div class="acoes">
      <button class="btn btn--primario" type="submit" :disabled="aProcessar || semContaInvestimento">
        {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('contas.adicionarPosicao') }}
      </button>
      <button v-if="modal" class="btn" type="button" :disabled="aProcessar" @click="emit('cancelar')">
        {{ t('comum.cancelar') }}
      </button>
      <NuxtLink
        v-if="!modal && numAcoesConta"
        class="btn"
        :to="`/contas?acoes=${form.id_conta}`"
        data-testid="ver-acoes-conta"
      >
        {{ t('contas.verAcoesConta', { n: numAcoesConta }) }}
      </NuxtLink>
      <NuxtLink v-if="!modal" class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
    </div>
  </form>
  </div>
</template>
