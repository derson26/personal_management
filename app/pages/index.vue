<script setup lang="ts">
import type {
  Conta,
  Gasto,
  PercentagensPlano,
  Plano,
  Rendimento,
} from '~/types/dominio'
import { ehContaInvestimento } from '~/utils/dominio'

const { t } = useI18n()

useHead({ title: computed(() => `${t('painel.titulo')} — Personal Management`) })

/** Valor total de uma conta: saldo líquido + valor atual (contas de investimento). */
function valorTotalDaConta(conta: Conta): number {
  return ehContaInvestimento(conta) ? conta.valor + (conta.valor_atual ?? 0) : conta.valor
}

const { data: planos, pending } = useDados<Plano>('planos')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: gastos } = useDados<Gasto>('gastos')
const { data: rendimentos } = useDados<Rendimento>('rendimentos')
const { data: contas } = useDados<Conta>('contas')

// --- Seleção (relatório) ----------------------------------------------------
const filtroMesAno = ref('')
const modo = ref<'' | 'Rendimento' | 'Gastos' | 'Contas' | 'Plano'>('')

// --- Derivados -------------------------------------------------------------
const planoAtivo = computed(() => (planos.value ?? []).find((p) => p.estado === 'Ativo') ?? null)

const planoSelecionado = computed(() =>
  (planos.value ?? []).find((p) => p.mes_ano === filtroMesAno.value) ?? null,
)

const mesAnoSelecionado = computed(() => planoSelecionado.value?.mes_ano ?? '')
const moedaAtiva = computed(() => planoSelecionado.value?.sigla_da_moeda ?? MOEDA_PADRAO)

const percentagensSelecionadas = computed(() =>
  (percentagens.value ?? []).find((p) => p.mes_ano === mesAnoSelecionado.value) ?? null,
)

const gastosDoMes = computed(() =>
  (gastos.value ?? []).filter((g) => g.mes_ano === mesAnoSelecionado.value),
)
const rendimentosDoMes = computed(() =>
  (rendimentos.value ?? []).filter((r) => r.mes_ano === mesAnoSelecionado.value),
)

const totalGastos = computed(() => gastosDoMes.value.reduce((s, g) => s + g.valor, 0))
const totalRendimentos = computed(() => rendimentosDoMes.value.reduce((s, r) => s + r.valor, 0))

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((c) => [c.id_conta, c.nome]))
  return (id: number) => mapa.get(id) ?? t('painel.conta')
})

/** Rótulo traduzido do modo de análise selecionado. */
const rotuloModo = computed(() => {
  const mapa: Record<string, string> = {
    Rendimento: t('painel.rendimento'),
    Gastos: t('painel.gastos'),
    Contas: t('painel.contas'),
    Plano: t('painel.dadosPlano'),
  }
  return mapa[modo.value] ?? modo.value
})

/** Orçamento por categoria (para o relatório de Gastos). */
const gastoPorTipo = computed(() => {
  const mapa: Record<string, number> = {}
  for (const g of gastosDoMes.value) mapa[g.tipo_de_gasto] = (mapa[g.tipo_de_gasto] ?? 0) + g.valor
  return mapa
})

/** Categorias do plano (idêntico à card de "Planos registados"). */
const categoriasDoPlanoSelecionado = computed(() => {
  const perc = percentagensSelecionadas.value
  if (!perc) return null

  const rendimento = totalRendimentos.value
  const gastos = gastoPorTipo.value

  const categorias = [
    {
      rotulo: t('painel.necessidades'),
      classe: 'badge--necessidade',
      tipo: 'Necessidade',
      percentagem: perc.percentagem_necessidade,
      reforco: perc.reforco_necessidade ?? 0,
    },
    {
      rotulo: t('painel.lazer'),
      classe: 'badge--lazer',
      tipo: 'Lazer',
      percentagem: perc.percentagem_lazer,
      reforco: perc.reforco_lazer ?? 0,
    },
    {
      rotulo: t('painel.poupanca'),
      classe: 'badge--poupanca',
      tipo: 'Poupanca',
      percentagem: perc.percentagem_poupanca,
      reforco: perc.reforco_poupanca ?? 0,
    },
  ]

  return categorias.map((categoria) => {
    const base = Math.round(categoria.percentagem * rendimento)
    const gasto = gastos[categoria.tipo] ?? 0
    const total = base + categoria.reforco - gasto
    const orcado = base + categoria.reforco
    return {
      ...categoria,
      valor: base,
      gasto,
      total,
      progresso: orcado > 0 ? Math.max(0, Math.min(100, (total / orcado) * 100)) : 0,
    }
  })
})
</script>

<template>
  <section>
    <h1>{{ t('painel.titulo') }}</h1>

    <div class="linha">
      <div class="campo">
        <label for="p-plano">{{ t('painel.plano') }}</label>
        <select id="p-plano" v-model="filtroMesAno">
          <option value="" disabled>{{ t('painel.escolhePlano') }}</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }} · {{ plano.sigla_da_moeda }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="p-modo">{{ t('painel.analisar') }}</label>
        <select id="p-modo" v-model="modo">
          <option value="" disabled>{{ t('painel.escolheAnalisar') }}</option>
          <option value="Rendimento">{{ t('painel.rendimento') }}</option>
          <option value="Gastos">{{ t('painel.gastos') }}</option>
          <option value="Contas">{{ t('painel.contas') }}</option>
          <option value="Plano">{{ t('painel.dadosPlano') }}</option>
        </select>
      </div>
    </div>
  </section>

  <Carregando v-if="pending && !planos" />

  <p v-else-if="!planos?.length" class="aviso aviso--erro">
    {{ t('painel.semPlanos') }}
    <NuxtLink to="/planos/inserir">{{ t('painel.criaPrimeiro') }}</NuxtLink>.
  </p>

  <section v-if="planos?.length && !filtroMesAno" class="cartao">
    <p class="vazio">{{ t('painel.nadaSelecionado') }}</p>
  </section>

  <section v-else-if="planoSelecionado && !modo" class="cartao">
    <p class="vazio">{{ t('painel.escolhePretendes') }}</p>
  </section>

  <section v-else-if="planoSelecionado && modo" class="cartao">
    <div v-if="modo !== 'Plano'" class="cartao__topo">
      <h2 v-if="modo === 'Contas'">{{ t('painel.contas') }}</h2>
      <h2 v-else>{{ rotuloModo }} {{ t('painel.de') }} {{ nomeDoMes(mesAnoSelecionado) }}</h2>
      <span
        v-if="modo === 'Rendimento' || modo === 'Gastos'"
        class="item__valor"
        :class="modo === 'Rendimento' ? 'item__valor--credito' : 'item__valor--debito'"
      >
        {{ formatarDinheiro(modo === 'Rendimento' ? totalRendimentos : totalGastos, moedaAtiva) }}
      </span>
    </div>

    <template v-if="modo === 'Rendimento'">
      <ul v-if="rendimentosDoMes.length" class="lista">
        <li v-for="rendimento in rendimentosDoMes" :key="rendimento.id_rendimento" class="item">
          <span class="item__principal">
            <span>{{ rendimento.descricao }}</span>
            <small>
              {{ rendimento.tipo_de_rendimento }} · {{ nomeDaConta(rendimento.id_conta) }}
            </small>
          </span>
          <span class="item__valor item__valor--credito">
            {{ formatarDinheiro(rendimento.valor, rendimento.sigla_da_moeda) }}
          </span>
        </li>
      </ul>
      <p v-else class="vazio">{{ t('painel.semRendimentos') }}</p>
    </template>

    <template v-else-if="modo === 'Gastos'">
      <ul v-if="gastosDoMes.length" class="lista">
        <li v-for="gasto in gastosDoMes" :key="gasto.id_gasto" class="item">
          <span class="item__principal">
            <span>
              {{ gasto.descricao }}
              <span class="badge" :class="CLASSE_TIPO_GASTO[gasto.tipo_de_gasto]">
                {{ gasto.tipo_de_gasto }}
              </span>
            </span>
            <small>
              {{ gasto.subtipo }}<template v-if="gasto.data"> · {{ formatarData(gasto.data) }}</template>
              · {{ t('painel.conta') }} {{ nomeDaConta(gasto.id_conta) }}
            </small>
          </span>
          <span class="item__valor item__valor--debito">
            {{ formatarDinheiro(gasto.valor, gasto.sigla_da_moeda) }}
          </span>
        </li>
      </ul>
      <p v-else class="vazio">{{ t('painel.semGastos') }}</p>
    </template>

    <template v-else-if="modo === 'Plano'">
      <div style="display: flex; align-items: flex-start; flex-wrap: wrap; gap: 0.75rem">
        <div class="item__principal" style="flex: 1 1 14rem">
          <span>
            <strong>{{ nomeDoMes(mesAnoSelecionado) }}</strong>
            <small class="fraco">
              · {{ planoSelecionado.moeda }} ({{ planoSelecionado.sigla_da_moeda }})
            </small>
          </span>
        </div>

        <span class="badge" :class="CLASSE_ESTADO[planoSelecionado.estado]">
          {{ planoSelecionado.estado }}
        </span>

        <div
          v-if="categoriasDoPlanoSelecionado"
          class="grelha grelha--pct"
          style="flex-basis: 100%; margin-top: 0.5rem"
        >
          <div
            v-for="categoria in categoriasDoPlanoSelecionado"
            :key="categoria.rotulo"
            class="pct"
          >
            <div class="pct__topo">
              <span class="badge" :class="categoria.classe">{{ categoria.rotulo }}</span>
              <span class="pct__percentagem">{{ formatarPercentagem(categoria.percentagem) }}</span>
            </div>
            <div class="pct__barra" aria-hidden="true">
              <span :style="{ width: `${categoria.progresso}%` }" />
            </div>
            <span class="pct__valor">
              {{ formatarDinheiro(categoria.valor, planoSelecionado.sigla_da_moeda) }}
            </span>
            <hr class="pct__traco" />
            <div class="pct__gasto">
              <span class="pct__gasto-rotulo">{{ t('painel.gasto') }}</span>
              <span class="pct__gasto-valor">
                {{ formatarDinheiro(categoria.gasto, planoSelecionado.sigla_da_moeda) }}
              </span>
            </div>
            <hr class="pct__traco" />
            <div class="pct__reforco">
              <span class="pct__reforco-rotulo">{{ t('painel.reforco') }}</span>
              <span class="pct__reforco-valor">
                {{ formatarDinheiro(categoria.reforco, planoSelecionado.sigla_da_moeda) }}
              </span>
            </div>
            <hr class="pct__traco" />
            <div class="pct__total">
              <span class="pct__total-rotulo">{{ t('painel.total') }}</span>
              <span
                class="pct__total-valor"
                :class="{ 'pct__valor--erro': categoria.total < 0 }"
              >
                {{ formatarDinheiro(categoria.total, planoSelecionado.sigla_da_moeda) }}
              </span>
            </div>
          </div>
        </div>
        <small v-else class="fraco" style="flex-basis: 100%; margin-top: 0.25rem">
          {{ t('painel.semPercentagens') }}
        </small>
      </div>
    </template>

    <template v-else>
      <ul v-if="contas?.length" class="lista">
        <li v-for="conta in contas" :key="conta.id_conta" class="item">
          <span class="item__principal">
            <span>{{ conta.nome }}</span>
            <small>
              {{ conta.tipo_de_conta }}
              <template v-if="conta.subtipo_de_conta"> · {{ conta.subtipo_de_conta }}</template>
              · {{ conta.iban_id }}
            </small>
          </span>
          <span class="item__valor">{{ formatarDinheiro(valorTotalDaConta(conta), conta.sigla_da_moeda) }}</span>
        </li>
      </ul>
      <p v-else class="vazio">{{ t('painel.semContas') }}</p>
    </template>
  </section>
</template>
