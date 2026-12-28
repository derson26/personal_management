<script setup lang="ts">
import type { Conta, PosicaoInvestimento } from '~/types/dominio'

const route = useRoute()

const { t } = useI18n()

const contas = useRecursos<Conta>('contas')
const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')
const { data: lista } = useDados<Conta>('contas')
const { data: listaPosicoes } = useDados<PosicaoInvestimento>('posicoes-investimento')
const { moedas, siglaDe } = useMoedas()

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

/** Para onde voltar depois de criar (quando o user foi encaminhado com ?return=). */
const retorno = computed(() => (typeof route.query.return === 'string' ? route.query.return : ''))

// --- Formulário de conta ----------------------------------------------------
const form = reactive({
  nome: '',
  tipo_de_conta:
    route.query.tipo === 'Investimento' || route.query.tipo === 'Carteira' ? route.query.tipo : 'Ordem',
  subtipo_de_conta: '',
  moeda: 'Euro',
  sigla: 'EUR',
  iban_id: '',
  valor: 0,
  id_conta_mae: '' as string | number,
})

// --- Formulário de ação (Investimento) --------------------------------------
const formAcao = reactive({
  id_conta: '' as string | number,
  tipo: 'Ação',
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

/** No tipo Investimento, alterna entre registar ação e criar conta. */
const modoAcao = ref(route.query.tipo === 'Investimento')

const ehInvestimento = computed(() => form.tipo_de_conta === 'Investimento')

/** Contas à Ordem a que a Poupança se pode ligar: só as da mesma moeda. */
const contasOrdem = computed(() =>
  (lista.value ?? []).filter(
    (conta) =>
      conta.tipo_de_conta === 'Ordem' && conta.id_conta !== id.value && conta.sigla_da_moeda === form.sigla,
  ),
)

// Ao mudar de moeda, a conta à Ordem escolhida de outra moeda deixa de servir.
watch(
  () => form.sigla,
  () => {
    if (form.id_conta_mae && !contasOrdem.value.some((c) => c.id_conta === Number(form.id_conta_mae))) {
      form.id_conta_mae = ''
    }
  },
)
const contasInvestimento = computed(() =>
  (lista.value ?? []).filter((conta) => ehContaInvestimento(conta)),
)
const semContaOrdem = computed(() => !contasOrdem.value.length)
const semContaInvestimento = computed(() => !contasInvestimento.value.length)

const contaInvestimentoSelecionada = computed(() =>
  contasInvestimento.value.find((conta) => conta.id_conta === Number(formAcao.id_conta)) ?? null,
)
const { disponivel } = useReservado()
const saldoDisponivel = computed(() =>
  contaInvestimentoSelecionada.value ? disponivel(contaInvestimentoSelecionada.value) : 0,
)
const siglaAcao = computed(() => contaInvestimentoSelecionada.value?.sigla_da_moeda ?? MOEDA_PADRAO)

/** Preenche o formulário quando se edita (?id=). */
watch(
  [id, lista],
  () => {
    const registo = (lista.value ?? []).find((conta) => conta.id_conta === id.value)
    if (!registo) return

    form.nome = registo.nome
    form.tipo_de_conta = registo.tipo_de_conta
    form.subtipo_de_conta = registo.subtipo_de_conta ?? ''
    form.moeda = registo.moeda
    form.sigla = registo.sigla_da_moeda
    form.iban_id = registo.iban_id
    form.valor = euroDeCentimos(registo.valor)
    form.id_conta_mae = registo.id_conta_mae ?? ''
    modoAcao.value = false
  },
  { immediate: true },
)

/** N.º de ações da conta de investimento escolhida (botão «Ver ações desta conta»). */
const numAcoesConta = computed(() =>
  formAcao.id_conta ? (listaPosicoes.value ?? []).filter((p) => p.id_conta === Number(formAcao.id_conta)).length : 0,
)

/** Pré-selecção da conta de investimento (?id_conta=). */
watch(
  [contasInvestimento],
  () => {
    const idConta = route.query.id_conta ? Number(route.query.id_conta) : null
    if (idConta !== null) {
      formAcao.id_conta = idConta
    } else if (!formAcao.id_conta && contasInvestimento.value.length) {
      formAcao.id_conta = contasInvestimento.value[0]!.id_conta
    }
  },
  { immediate: true },
)

/** Poupança: o IBAN/identificador é herdado da conta à Ordem associada. */
watch(
  () => form.id_conta_mae,
  (idMae) => {
    if (form.tipo_de_conta !== 'Poupança') return
    const mae = (lista.value ?? []).find((conta) => conta.id_conta === Number(idMae))
    form.iban_id = mae ? mae.iban_id : ''
  },
)

/** Ao mudar o tipo para Poupança, o saldo parte de zero e o IBAN passa a ser automático. */
function aoMudarTipo() {
  if (form.tipo_de_conta === 'Investimento') {
    modoAcao.value = true
  }
  if (form.iban_id === IBAN_CARTEIRA) form.iban_id = ''
  if (form.tipo_de_conta === 'Poupança') {
    form.valor = 0
    form.iban_id = ''
  } else {
    form.subtipo_de_conta = ''
  }
}

async function guardar() {
  if (ehInvestimento.value && modoAcao.value && !emEdicao.value) {
    await guardarAcao()
  } else {
    await guardarConta()
  }
}

async function guardarConta() {
  erro.value = ''
  sucesso.value = ''

  if (!form.nome.trim()) {
    erro.value = t('contas.erroNome')
    return
  }
  if (form.tipo_de_conta === 'Poupança' && !form.id_conta_mae) {
    erro.value = t('contas.erroOrdemAssociada')
    return
  }
  if (form.tipo_de_conta === 'Poupança' && !form.subtipo_de_conta) {
    erro.value = t('contas.erroSubtipo')
    return
  }
  // A carteira física / bolso não tem IBAN/ID.
  const ehCarteira = form.tipo_de_conta === 'Carteira'
  if (!ehCarteira && !form.iban_id.trim()) {
    erro.value = t('contas.erroIban')
    return
  }

  const corpo = {
    nome: form.nome.trim(),
    tipo_de_conta: form.tipo_de_conta,
    subtipo_de_conta: form.tipo_de_conta === 'Poupança' ? form.subtipo_de_conta : null,
    moeda: form.moeda,
    sigla_da_moeda: form.sigla,
    iban_id: ehCarteira ? IBAN_CARTEIRA : form.iban_id.trim(),
    valor: paraCentimos(form.valor),
    id_conta_mae: form.tipo_de_conta === 'Poupança' ? Number(form.id_conta_mae) : null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await contas.atualizar(id.value, corpo)
      // Volta a `/contas` na conta editada (não no topo da página).
      await navigateTo(retorno.value || `/contas?conta=${id.value}`)
    } else {
      await contas.criar(corpo)
      await navigateTo(retorno.value || '/contas')
    }
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function guardarAcao() {
  erro.value = ''
  sucesso.value = ''

  if (!formAcao.id_conta) {
    erro.value = t('contas.erroEscolherInvestimento')
    return
  }
  if (!formAcao.nome.trim()) {
    erro.value = t('contas.erroNomeAtivo')
    return
  }
  if (!formAcao.industria.trim()) {
    erro.value = t('contas.erroIndustria')
    return
  }
  if (Number(formAcao.quantidade) <= 0) {
    erro.value = t('comum.erroQuantidade')
    return
  }
  const siglaAtivo = formAcao.sigla_da_moeda || siglaAcao.value
  const outraMoeda = siglaAtivo !== siglaAcao.value
  if (outraMoeda && !(Number(formAcao.taxa_cambio) > 0)) {
    erro.value = t('contas.erroCambioAcao', { moeda: siglaAtivo, conta: siglaAcao.value })
    return
  }

  const corpo = {
    id_conta: Number(formAcao.id_conta),
    tipo: formAcao.tipo,
    // O ticker deixou de ser pedido: guarda-se o nome do ativo (a coluna é obrigatória).
    ticker: formAcao.nome.trim(),
    nome: formAcao.nome.trim(),
    isin: formAcao.isin.trim() || null,
    industria: formAcao.industria.trim(),
    quantidade: Number(formAcao.quantidade),
    data_compra: formAcao.data_compra || null,
    preco_medio: formAcao.preco_medio === null ? null : paraCentimos(formAcao.preco_medio),
    preco_venda_hoje: formAcao.preco_venda_hoje === null ? null : paraCentimos(formAcao.preco_venda_hoje),
    preco_ultimo: formAcao.preco_ultimo === null ? null : paraCentimos(formAcao.preco_ultimo),
    estrategia: formAcao.estrategia || null,
    capitalizacao: formAcao.capitalizacao || null,
    pais: formAcao.pais.trim() || null,
    bolsa_nome: formAcao.bolsa_nome.trim() || null,
    bolsa_codigo: formAcao.bolsa_codigo.trim() || null,
    sigla_da_moeda: siglaAtivo,
    taxa_cambio: outraMoeda ? Number(formAcao.taxa_cambio) : null,
  }

  aProcessar.value = true
  try {
    await posicoes.criar(corpo)
    // Fica no formulário para registar a ação seguinte (mantém a conta e o tipo).
    sucesso.value = t('contas.acaoRegistada', { nome: corpo.nome })
    formAcao.nome = ''
    formAcao.isin = ''
    formAcao.industria = ''
    formAcao.quantidade = 0
    formAcao.data_compra = ''
    formAcao.preco_medio = null
    formAcao.preco_venda_hoje = null
    formAcao.preco_ultimo = null
    formAcao.estrategia = ''
    formAcao.capitalizacao = ''
    formAcao.pais = ''
    formAcao.bolsa_nome = ''
    formAcao.bolsa_codigo = ''
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>
      {{
        emEdicao
          ? t('contas.editarConta')
          : ehInvestimento && modoAcao
            ? t('contas.inserirAcao')
            : t('contas.novaConta')
      }}
    </h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="conta-tipo">{{ t('contas.tipoConta') }}</label>
          <select id="conta-tipo" v-model="form.tipo_de_conta" @change="aoMudarTipo">
            <option v-for="tipo in TIPOS_DE_CONTA" :key="tipo" :value="tipo">
              {{ NOMES_CURTOS_TIPO_CONTA[tipo] }}
            </option>
          </select>
        </div>
        <div v-if="!(ehInvestimento && modoAcao && !emEdicao)" class="campo">
          <label for="conta-moeda">{{ t('comum.moeda') }}</label>
          <select
            id="conta-moeda"
            v-model="form.moeda"
            @change="form.sigla = siglaDe(form.moeda)"
          >
            <option v-for="item in moedas" :key="item.sigla" :value="item.moeda">
              {{ item.moeda }} ({{ item.sigla }})
            </option>
          </select>
        </div>
      </div>

      <div v-if="ehInvestimento && !emEdicao" class="filtros" style="margin-bottom: 1rem">
        <button
          type="button"
          class="btn"
          :class="{ 'filtros__item--ativo': modoAcao }"
          @click="modoAcao = true"
        >
          {{ t('contas.registarAcao') }}
        </button>
        <button
          type="button"
          class="btn"
          :class="{ 'filtros__item--ativo': !modoAcao }"
          @click="modoAcao = false"
        >
          {{ t('contas.criarConta') }}
        </button>
      </div>

      <!-- Registo de ação (Investimento) -->
      <template v-if="ehInvestimento && modoAcao && !emEdicao">
        <p v-if="semContaInvestimento" class="aviso aviso--erro">
          {{ t('contas.semContaInvestimento') }}
          <button type="button" class="btn btn--pequeno" @click="modoAcao = false">
            {{ t('contas.criarContaInvestimento') }}
          </button>
          {{ t('comum.primeiro') }}.
        </p>

        <div class="campo">
          <label for="acao-conta">{{ t('contas.contaInvestimento') }}</label>
          <select id="acao-conta" v-model="formAcao.id_conta">
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
            <option v-for="conta in contasInvestimento" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }} ({{ conta.sigla_da_moeda }})
            </option>
          </select>
        </div>

        <p v-if="contaInvestimentoSelecionada" class="fraco">
          {{ t('contas.saldoDisponivel') }}
          <strong>{{ formatarDinheiro(saldoDisponivel, siglaAcao) }}</strong>
        </p>

        <div class="linha">
          <div class="campo">
            <label for="acao-nome">{{ t('contas.nomeAtivo') }}</label>
            <input id="acao-nome" v-model="formAcao.nome" type="text" placeholder="Apple Inc." />
          </div>
          <div class="campo">
            <label for="acao-tipo">{{ t('contas.tipoProduto') }}</label>
            <select id="acao-tipo" v-model="formAcao.tipo">
              <option v-for="tipo in TIPOS_POSICAO" :key="tipo" :value="tipo">{{ tipo }}</option>
            </select>
          </div>
        </div>

        <div class="linha">
          <div class="campo">
            <label for="acao-industria">{{ t('contas.industria') }}</label>
            <input
              id="acao-industria"
              v-model="formAcao.industria"
              type="text"
              :placeholder="t('contas.placeholderIndustria')"
            />
          </div>
          <div class="campo">
            <label for="acao-quantidade">{{ t('contas.quantidade') }}</label>
            <CampoNumero
              id="acao-quantidade"
              v-model="formAcao.quantidade"
              min="0"
            />
          </div>
        </div>

        <div class="linha">
          <div class="campo">
            <label for="acao-data">{{ t('contas.dataCompra') }}</label>
            <input id="acao-data" v-model="formAcao.data_compra" type="date" :max="dataHoje()" />
          </div>
          <div class="campo">
            <label for="acao-isin">{{ t('contas.isinOpcional') }}</label>
            <input id="acao-isin" v-model="formAcao.isin" type="text" placeholder="US0378331005" />
          </div>
        </div>

        <CamposBolsaAcao
          v-model:pais="formAcao.pais"
          v-model:bolsa-nome="formAcao.bolsa_nome"
          v-model:bolsa-codigo="formAcao.bolsa_codigo"
          prefixo="acao"
        />

        <CamposEstrategiaAcao
          v-model:preco-medio="formAcao.preco_medio"
          v-model:preco-venda-hoje="formAcao.preco_venda_hoje"
          v-model:preco-ultimo="formAcao.preco_ultimo"
          v-model:estrategia="formAcao.estrategia"
          v-model:capitalizacao="formAcao.capitalizacao"
          v-model:moeda="formAcao.sigla_da_moeda"
          v-model:taxa-cambio="formAcao.taxa_cambio"
          prefixo="acao"
          :sigla-conta="siglaAcao"
        />

        <div class="acoes">
          <button
            class="btn btn--primario"
            type="submit"
            :disabled="aProcessar || semContaInvestimento"
          >
            {{ aProcessar ? t('comum.aGuardar') : t('contas.registarAcao') }}
          </button>
          <NuxtLink
            v-if="numAcoesConta"
            class="btn"
            :to="`/contas?acoes=${formAcao.id_conta}`"
            data-testid="ver-acoes-conta"
          >
            {{ t('contas.verAcoesConta', { n: numAcoesConta }) }}
          </NuxtLink>
          <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
        </div>
      </template>

      <!-- Criação/edição de conta -->
      <template v-else>
        <div class="campo">
          <label for="conta-nome">{{ t('comum.nome') }}</label>
          <input id="conta-nome" v-model="form.nome" type="text" :placeholder="t('contas.placeholderContaPrincipal')" />
        </div>

        <div v-if="form.tipo_de_conta === 'Poupança'" class="campo">
          <label for="conta-subtipo">{{ t('contas.subtipoPoupanca') }}</label>
          <select id="conta-subtipo" v-model="form.subtipo_de_conta">
            <option value="" disabled>{{ t('contas.escolherSubtipo') }}</option>
            <option v-for="subtipo in SUBTIPOS_DE_CONTA_POUPANCA" :key="subtipo" :value="subtipo">
              {{ subtipo }}
            </option>
          </select>
          <small class="fraco">{{ t('contas.subtipoObrigatorio') }}</small>
        </div>

        <div v-if="form.tipo_de_conta === 'Poupança'" class="campo">
          <label for="conta-mae">{{ t('contas.contaOrdemAssociada') }}</label>
          <select id="conta-mae" v-model="form.id_conta_mae">
            <option value="" disabled>{{ t('contas.escolherContaOrdem') }}</option>
            <option v-for="conta in contasOrdem" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }}
            </option>
          </select>
          <small class="fraco">{{ t('contas.poupancaLigada') }}</small>
        </div>

        <p v-if="form.tipo_de_conta === 'Poupança' && semContaOrdem" class="aviso aviso--erro">
          {{ t('contas.semContaOrdem', { moeda: form.sigla }) }}
          <NuxtLink to="/contas/inserir">{{ t('contas.criarContaOrdem') }}</NuxtLink> {{ t('contas.eDepoisPoupanca') }}
        </p>

        <div v-if="form.tipo_de_conta !== 'Carteira'" class="campo">
          <label for="conta-iban">{{ t('contas.iban') }}</label>
          <input
            id="conta-iban"
            v-model="form.iban_id"
            type="text"
            placeholder="PT50…"
            :disabled="form.tipo_de_conta === 'Poupança'"
          />
          <small v-if="form.tipo_de_conta === 'Poupança'" class="fraco">
            {{ t('contas.ibanAutomatico') }}
          </small>
        </div>

        <div class="campo">
          <label for="conta-valor">{{ t('contas.saldoAtual') }} (€)</label>
          <CampoNumero
            id="conta-valor"
            v-model="form.valor"
            :disabled="form.tipo_de_conta === 'Poupança'"
          />
        </div>

        <div class="acoes">
          <button
            class="btn btn--primario"
            type="submit"
            :disabled="aProcessar || (form.tipo_de_conta === 'Poupança' && semContaOrdem)"
          >
            {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('contas.criarConta') }}
          </button>
          <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
        </div>
      </template>
    </form>
  </section>
</template>
