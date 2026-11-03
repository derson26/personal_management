<script setup lang="ts">
import type { Conta, PosicaoInvestimento } from '~/types/dominio'

const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.posicaoTitulo')} — Personal Management`) })

const route = useRoute()

const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')

const { data: contas } = useDados<Conta>('contas')
const { data: listaPosicoes } = useDados<PosicaoInvestimento>('posicoes-investimento')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const idContaInicial = computed(() => (route.query.id_conta ? Number(route.query.id_conta) : null))
const emEdicao = computed(() => id.value !== null)

const contasInvestimento = computed(() =>
  (contas.value ?? []).filter((conta) => ehContaInvestimento(conta)),
)
const semContaInvestimento = computed(() => !contasInvestimento.value.length)

const form = reactive({
  id_conta: '' as string | number,
  tipo: 'Ação',
  ticker: '',
  nome: '',
  isin: '',
  industria: '',
  quantidade: 0,
  data_compra: '',
})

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
  if (!form.ticker.trim()) {
    erro.value = t('contas.erroTicker')
    return
  }
  if (!form.industria.trim()) {
    erro.value = t('contas.erroIndustria')
    return
  }
  if (Number(form.quantidade) <= 0) {
    erro.value = t('comum.erroQuantidade')
    return
  }

  const corpo = {
    id_conta: Number(form.id_conta),
    tipo: form.tipo,
    ticker: form.ticker.trim().toUpperCase(),
    nome: form.nome.trim() || null,
    isin: form.isin.trim() || null,
    industria: form.industria.trim(),
    quantidade: Number(form.quantidade),
    data_compra: form.data_compra || null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await posicoes.atualizar(id.value, corpo)
    } else {
      await posicoes.criar(corpo)
    }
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
    <h2>{{ emEdicao ? t('contas.editarPosicao') : t('contas.adicionarPosicao') }}</h2>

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
          <label for="posicao-tipo">{{ t('contas.tipoProduto') }}</label>
          <select id="posicao-tipo" v-model="form.tipo">
            <option v-for="tipo in TIPOS_POSICAO" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="posicao-ticker">{{ t('contas.ticker') }}</label>
          <input id="posicao-ticker" v-model="form.ticker" type="text" placeholder="AAPL" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="posicao-nome">{{ t('contas.nomeOpcional') }}</label>
          <input id="posicao-nome" v-model="form.nome" type="text" placeholder="Apple Inc." />
        </div>
        <div class="campo">
          <label for="posicao-isin">{{ t('contas.isinOpcional') }}</label>
          <input id="posicao-isin" v-model="form.isin" type="text" placeholder="US0378331005" />
        </div>
      </div>

      <div class="campo">
        <label for="posicao-industria">{{ t('contas.industria') }}</label>
        <input
          id="posicao-industria"
          v-model="form.industria"
          type="text"
          placeholder="ex.: Tecnologia"
        />
      </div>

      <div class="linha">
        <div class="campo">
          <label for="posicao-quantidade">{{ t('contas.quantidade') }}</label>
          <input
            id="posicao-quantidade"
            v-model.number="form.quantidade"
            type="number"
            step="0.0001"
            min="0"
          />
        </div>
        <div class="campo">
          <label for="posicao-data">{{ t('contas.dataCompra') }}</label>
          <input id="posicao-data" v-model="form.data_compra" type="date" :max="dataHoje()" />
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar || semContaInvestimento">
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('contas.adicionarPosicao') }}
        </button>
        <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
