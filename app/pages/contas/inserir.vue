<script setup lang="ts">
import type { Conta, PosicaoInvestimento } from '~/types/dominio'

const route = useRoute()

const contas = useRecursos<Conta>('contas')
const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')
const { data: lista } = await useFetch<Conta[]>('/api/recursos/contas')
const { moedas, siglaDe } = useMoedas()

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

// --- Formulário de conta ----------------------------------------------------
const form = reactive({
  nome: '',
  tipo_de_conta: route.query.tipo === 'Investimento' ? 'Investimento' : 'Ordem',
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
  ticker: '',
  tipo: 'Ação',
  nome: '',
  industria: '',
  quantidade: 0,
  data_compra: '',
})

/** No tipo Investimento, alterna entre registar ação e criar conta. */
const modoAcao = ref(route.query.tipo === 'Investimento')

const ehInvestimento = computed(() => form.tipo_de_conta === 'Investimento')

const contasOrdem = computed(() =>
  (lista.value ?? []).filter(
    (conta) => conta.tipo_de_conta === 'Ordem' && conta.id_conta !== id.value,
  ),
)
const contasInvestimento = computed(() =>
  (lista.value ?? []).filter((conta) => ehContaInvestimento(conta)),
)
const semContaOrdem = computed(() => !contasOrdem.value.length)
const semContaInvestimento = computed(() => !contasInvestimento.value.length)

const contaInvestimentoSelecionada = computed(() =>
  contasInvestimento.value.find((conta) => conta.id_conta === Number(formAcao.id_conta)) ?? null,
)
const saldoDisponivel = computed(() => contaInvestimentoSelecionada.value?.valor ?? 0)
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

/** Pré-selecção da conta de investimento (?id_conta=). */
watch(
  [contasInvestimento],
  () => {
    const idConta = route.query.id_conta ? Number(route.query.id_conta) : null
    if (idConta !== null) {
      formAcao.id_conta = idConta
    } else if (!formAcao.id_conta && contasInvestimento.value.length) {
      formAcao.id_conta = contasInvestimento.value[0].id_conta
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
    erro.value = 'O nome da conta é obrigatório.'
    return
  }
  if (form.tipo_de_conta === 'Poupança' && !form.id_conta_mae) {
    erro.value = 'Escolhe a conta à Ordem associada.'
    return
  }
  if (form.tipo_de_conta === 'Poupança' && !form.subtipo_de_conta) {
    erro.value = 'Escolhe o subtipo da conta Poupança.'
    return
  }
  if (!form.iban_id.trim()) {
    erro.value = 'O IBAN/identificador é obrigatório.'
    return
  }

  const corpo = {
    nome: form.nome.trim(),
    tipo_de_conta: form.tipo_de_conta,
    subtipo_de_conta: form.tipo_de_conta === 'Poupança' ? form.subtipo_de_conta : null,
    moeda: form.moeda,
    sigla_da_moeda: form.sigla,
    iban_id: form.iban_id.trim(),
    valor: paraCentimos(form.valor),
    id_conta_mae: form.tipo_de_conta === 'Poupança' ? Number(form.id_conta_mae) : null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await contas.atualizar(id.value, corpo)
    } else {
      await contas.criar(corpo)
    }
    await navigateTo('/contas')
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
    erro.value = 'Escolhe a conta de investimento.'
    return
  }
  if (!formAcao.ticker.trim()) {
    erro.value = 'Indica o ticker (ex.: AAPL).'
    return
  }
  if (!formAcao.industria.trim()) {
    erro.value = 'Indica a indústria em que a empresa opera.'
    return
  }
  if (Number(formAcao.quantidade) <= 0) {
    erro.value = 'A quantidade tem de ser maior que zero.'
    return
  }

  const corpo = {
    id_conta: Number(formAcao.id_conta),
    tipo: formAcao.tipo,
    ticker: formAcao.ticker.trim().toUpperCase(),
    nome: formAcao.nome.trim() || null,
    industria: formAcao.industria.trim(),
    quantidade: Number(formAcao.quantidade),
    data_compra: formAcao.data_compra || null,
  }

  aProcessar.value = true
  try {
    await posicoes.criar(corpo)
    await navigateTo('/contas')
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
          ? 'Editar conta'
          : ehInvestimento && modoAcao
            ? 'Inserir ação'
            : 'Nova conta'
      }}
    </h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="conta-tipo">Tipo de conta</label>
          <select id="conta-tipo" v-model="form.tipo_de_conta" @change="aoMudarTipo">
            <option v-for="tipo in TIPOS_DE_CONTA" :key="tipo" :value="tipo">
              {{ NOMES_CURTOS_TIPO_CONTA[tipo] }}
            </option>
          </select>
        </div>
        <div v-if="!(ehInvestimento && modoAcao && !emEdicao)" class="campo">
          <label for="conta-moeda">Moeda</label>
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
          Registar ação
        </button>
        <button
          type="button"
          class="btn"
          :class="{ 'filtros__item--ativo': !modoAcao }"
          @click="modoAcao = false"
        >
          Criar conta
        </button>
      </div>

      <!-- Registo de ação (Investimento) -->
      <template v-if="ehInvestimento && modoAcao && !emEdicao">
        <p v-if="semContaInvestimento" class="aviso aviso--erro">
          Ainda não tens nenhuma conta de investimento.
          <button type="button" class="btn btn--pequeno" @click="modoAcao = false">
            Cria uma conta de investimento
          </button>
          primeiro.
        </p>

        <div class="campo">
          <label for="acao-conta">Conta de investimento</label>
          <select id="acao-conta" v-model="formAcao.id_conta">
            <option value="" disabled>Escolhe a conta</option>
            <option v-for="conta in contasInvestimento" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }} ({{ conta.sigla_da_moeda }})
            </option>
          </select>
        </div>

        <p v-if="contaInvestimentoSelecionada" class="fraco">
          Saldo disponível (valor líquido):
          <strong>{{ formatarDinheiro(saldoDisponivel, siglaAcao) }}</strong>
        </p>

        <div class="linha">
          <div class="campo">
            <label for="acao-ticker">Ticker</label>
            <input id="acao-ticker" v-model="formAcao.ticker" type="text" placeholder="AAPL" />
          </div>
          <div class="campo">
            <label for="acao-tipo">Tipo de produto</label>
            <select id="acao-tipo" v-model="formAcao.tipo">
              <option v-for="tipo in TIPOS_POSICAO" :key="tipo" :value="tipo">{{ tipo }}</option>
            </select>
          </div>
        </div>

        <div class="linha">
          <div class="campo">
            <label for="acao-nome">Nome do ativo (opcional)</label>
            <input id="acao-nome" v-model="formAcao.nome" type="text" placeholder="Apple Inc." />
          </div>
          <div class="campo">
            <label for="acao-industria">Indústria</label>
            <input
              id="acao-industria"
              v-model="formAcao.industria"
              type="text"
              placeholder="ex.: Tecnologia"
            />
          </div>
        </div>

        <div class="linha">
          <div class="campo">
            <label for="acao-quantidade">Quantidade (unidades)</label>
            <input
              id="acao-quantidade"
              v-model.number="formAcao.quantidade"
              type="number"
              step="0.0001"
              min="0"
            />
          </div>
          <div class="campo">
            <label for="acao-data">Data de compra (opcional)</label>
            <input id="acao-data" v-model="formAcao.data_compra" type="date" :max="dataHoje()" />
          </div>
        </div>

        <div class="acoes">
          <button
            class="btn btn--primario"
            type="submit"
            :disabled="aProcessar || semContaInvestimento"
          >
            {{ aProcessar ? 'A guardar…' : 'Registar ação' }}
          </button>
          <NuxtLink class="btn" to="/contas">Ver contas</NuxtLink>
        </div>
      </template>

      <!-- Criação/edição de conta -->
      <template v-else>
        <div class="campo">
          <label for="conta-nome">Nome</label>
          <input id="conta-nome" v-model="form.nome" type="text" placeholder="Conta principal" />
        </div>

        <div v-if="form.tipo_de_conta === 'Poupança'" class="campo">
          <label for="conta-subtipo">Subtipo de Poupança</label>
          <select id="conta-subtipo" v-model="form.subtipo_de_conta">
            <option value="" disabled>Escolhe o subtipo</option>
            <option v-for="subtipo in SUBTIPOS_DE_CONTA_POUPANCA" :key="subtipo" :value="subtipo">
              {{ subtipo }}
            </option>
          </select>
          <small class="fraco">O subtipo é obrigatório para contas Poupança.</small>
        </div>

        <div v-if="form.tipo_de_conta === 'Poupança'" class="campo">
          <label for="conta-mae">Conta à Ordem associada</label>
          <select id="conta-mae" v-model="form.id_conta_mae">
            <option value="" disabled>Escolhe a conta à Ordem</option>
            <option v-for="conta in contasOrdem" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }}
            </option>
          </select>
          <small class="fraco">A conta Poupança fica ligada a uma conta à Ordem.</small>
        </div>

        <p v-if="form.tipo_de_conta === 'Poupança' && semContaOrdem" class="aviso aviso--erro">
          Ainda não existe nenhuma conta à Ordem.
          <NuxtLink to="/contas/inserir">Cria primeiro a conta à Ordem</NuxtLink> e depois a Poupança.
        </p>

        <div class="campo">
          <label for="conta-iban">IBAN / identificador</label>
          <input
            id="conta-iban"
            v-model="form.iban_id"
            type="text"
            placeholder="PT50…"
            :disabled="form.tipo_de_conta === 'Poupança'"
          />
          <small v-if="form.tipo_de_conta === 'Poupança'" class="fraco">
            Preenchido automaticamente a partir da conta à Ordem associada.
          </small>
        </div>

        <div class="campo">
          <label for="conta-valor">Saldo atual (€)</label>
          <input
            id="conta-valor"
            v-model.number="form.valor"
            type="number"
            step="0.01"
            :disabled="form.tipo_de_conta === 'Poupança'"
          />
        </div>

        <div class="acoes">
          <button
            class="btn btn--primario"
            type="submit"
            :disabled="aProcessar || (form.tipo_de_conta === 'Poupança' && semContaOrdem)"
          >
            {{ aProcessar ? 'A guardar…' : emEdicao ? 'Guardar alterações' : 'Criar conta' }}
          </button>
          <NuxtLink class="btn" to="/contas">Ver contas</NuxtLink>
        </div>
      </template>
    </form>
  </section>
</template>
