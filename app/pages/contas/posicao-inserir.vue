<script setup lang="ts">
import type { Conta, PosicaoInvestimento } from '~/types/dominio'

useHead({ title: 'Posição de investimento — Personal Management' })

const route = useRoute()

const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')

const { data: contas } = await useFetch<Conta[]>('/api/recursos/contas')
const { data: listaPosicoes } = await useFetch<PosicaoInvestimento[]>(
  '/api/recursos/posicoes-investimento',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const idContaInicial = computed(() => (route.query.id_conta ? Number(route.query.id_conta) : null))
const emEdicao = computed(() => id.value !== null)

const contasInvestimento = computed(() =>
  (contas.value ?? []).filter((conta) => conta.tipo_de_conta === 'Investimento'),
)
const semContaInvestimento = computed(() => !contasInvestimento.value.length)

const form = reactive({
  id_conta: '' as string | number,
  tipo: 'Ação',
  ticker: '',
  nome: '',
  isin: '',
  quantidade: 0,
  preco_compra: 0,
  preco_atual: 0,
  comissao_compra: 0,
  comissao_venda: 0,
  data_compra: '',
})

/** Valores por omissão + preenchimento quando se edita (?id=). */
watch(
  [id, idContaInicial, contas, listaPosicoes],
  () => {
    if (idContaInicial.value !== null) {
      form.id_conta = idContaInicial.value
    } else if (!form.id_conta && contasInvestimento.value.length) {
      form.id_conta = contasInvestimento.value[0].id_conta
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
    form.quantidade = registo.quantidade
    form.preco_compra = euroDeCentimos(registo.preco_compra)
    form.preco_atual = euroDeCentimos(registo.preco_atual)
    form.comissao_compra = euroDeCentimos(registo.comissao_compra)
    form.comissao_venda = euroDeCentimos(registo.comissao_venda)
    form.data_compra = registo.data_compra ?? ''
  },
  { immediate: true },
)

const contaSelecionada = computed(
  () =>
    (contas.value ?? []).find((conta) => conta.id_conta === Number(form.id_conta)) ?? null,
)
const sigla = computed(() => contaSelecionada.value?.sigla_da_moeda ?? MOEDA_PADRAO)

const previsao = computed(() => {
  const valores = {
    preco_compra: paraCentimos(form.preco_compra),
    preco_atual: paraCentimos(form.preco_atual),
    quantidade: Number(form.quantidade) || 0,
    comissao_compra: paraCentimos(form.comissao_compra),
    comissao_venda: paraCentimos(form.comissao_venda),
  }
  return {
    investido: valorInvestidoPosicao(valores),
    atual: valorAtualPosicao(valores),
    ganho: ganhoPosicao(valores),
    variacao: variacaoPosicao(valores),
  }
})

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!form.id_conta) {
    erro.value = 'Escolhe a conta de investimento.'
    return
  }
  if (!form.ticker.trim()) {
    erro.value = 'Indica o ticker (ex.: AAPL).'
    return
  }
  if (Number(form.quantidade) <= 0) {
    erro.value = 'A quantidade tem de ser maior que zero.'
    return
  }

  const corpo = {
    id_conta: Number(form.id_conta),
    tipo: form.tipo,
    ticker: form.ticker.trim().toUpperCase(),
    nome: form.nome.trim() || null,
    isin: form.isin.trim() || null,
    quantidade: Number(form.quantidade),
    preco_compra: paraCentimos(form.preco_compra),
    preco_atual: paraCentimos(form.preco_atual),
    comissao_compra: paraCentimos(form.comissao_compra),
    comissao_venda: paraCentimos(form.comissao_venda),
    sigla_da_moeda: sigla.value,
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
    <h2>{{ emEdicao ? 'Editar posição' : 'Adicionar posição' }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semContaInvestimento" class="aviso aviso--erro">
      Ainda não tens nenhuma conta do tipo <strong>Investimento</strong>.
      <NuxtLink to="/contas/inserir">Cria uma conta de investimento</NuxtLink> primeiro.
    </p>

    <form @submit.prevent="guardar">
      <div class="campo">
        <label for="posicao-conta">Conta de investimento</label>
        <select id="posicao-conta" v-model="form.id_conta">
          <option value="" disabled>Escolhe a conta</option>
          <option v-for="conta in contasInvestimento" :key="conta.id_conta" :value="conta.id_conta">
            {{ conta.nome }} ({{ conta.sigla_da_moeda }})
          </option>
        </select>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="posicao-tipo">Tipo de produto</label>
          <select id="posicao-tipo" v-model="form.tipo">
            <option v-for="tipo in TIPOS_POSICAO" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="posicao-ticker">Ticker</label>
          <input id="posicao-ticker" v-model="form.ticker" type="text" placeholder="AAPL" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="posicao-nome">Nome (opcional)</label>
          <input id="posicao-nome" v-model="form.nome" type="text" placeholder="Apple Inc." />
        </div>
        <div class="campo">
          <label for="posicao-isin">ISIN (opcional)</label>
          <input id="posicao-isin" v-model="form.isin" type="text" placeholder="US0378331005" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="posicao-quantidade">Quantidade (unidades)</label>
          <input
            id="posicao-quantidade"
            v-model.number="form.quantidade"
            type="number"
            step="0.0001"
            min="0"
          />
        </div>
        <div class="campo">
          <label for="posicao-data">Data de compra (opcional)</label>
          <input id="posicao-data" v-model="form.data_compra" type="date" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="posicao-preco-compra">Preço de compra (€)</label>
          <input
            id="posicao-preco-compra"
            v-model.number="form.preco_compra"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
        <div class="campo">
          <label for="posicao-preco-atual">Preço atual (€)</label>
          <input
            id="posicao-preco-atual"
            v-model.number="form.preco_atual"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="posicao-comissao-compra">Comissão de compra (€)</label>
          <input
            id="posicao-comissao-compra"
            v-model.number="form.comissao_compra"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
        <div class="campo">
          <label for="posicao-comissao-venda">Comissão de venda (€)</label>
          <input
            id="posicao-comissao-venda"
            v-model.number="form.comissao_venda"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
      </div>

      <div class="cartao" style="margin: 0 0 0.75rem; box-shadow: none; background: var(--fundo-3)">
        <div class="grelha">
          <div class="indicador">
            <span class="indicador__rotulo">Investido</span>
            <span class="indicador__valor">{{ formatarDinheiro(previsao.investido, sigla) }}</span>
          </div>
          <div class="indicador">
            <span class="indicador__rotulo">Valor atual</span>
            <span class="indicador__valor">{{ formatarDinheiro(previsao.atual, sigla) }}</span>
          </div>
          <div class="indicador">
            <span class="indicador__rotulo">Ganho/perda</span>
            <span
              class="indicador__valor"
              :class="previsao.ganho >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'"
            >
              {{ formatarDinheiro(previsao.ganho, sigla) }} ({{ formatarNumero(previsao.variacao, 1) }}%)
            </span>
          </div>
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar || semContaInvestimento">
          {{ aProcessar ? 'A guardar…' : emEdicao ? 'Guardar alterações' : 'Adicionar posição' }}
        </button>
        <NuxtLink class="btn" to="/contas">Ver contas</NuxtLink>
      </div>
    </form>
  </section>
</template>
