<script setup lang="ts">
import type {
  Conta,
  Gasto,
  Movimento,
  PercentagensPlano,
  Plano,
  Rendimento,
} from '~/types/dominio'
import { ehContaInvestimento } from '~/utils/dominio'
import { calcularPlanos, transferenciasPoupancaPorMes, type TipoCategoria } from '~/utils/plano'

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
const { data: listaMovimentos } = useDados<Movimento>('movimentos')

// --- Seleção (relatório) ----------------------------------------------------
/** Plano escolhido: «MM-AAAA|SIGLA» (há um plano por mês e por moeda). */
const filtroMesAno = ref('')
const { sigla: siglaAtiva, escolher: escolherMoeda } = useMoedaAtiva()
/**
 * O seletor de plano lista os planos de **todas** as moedas: primeiro os ativos
 * (um por moeda), depois os outros, do mais recente para o mais antigo.
 */
const porMesDesc = (a: Plano, b: Plano) =>
  indiceMesAno(b.mes_ano) - indiceMesAno(a.mes_ano) || a.sigla_da_moeda.localeCompare(b.sigla_da_moeda)
const planosAtivos = computed(() => (planos.value ?? []).filter((p) => p.estado === 'Ativo').sort(porMesDesc))
const outrosPlanos = computed(() => (planos.value ?? []).filter((p) => p.estado !== 'Ativo').sort(porMesDesc))
// Escolher um plano de outra moeda muda também a moeda ativa (seletor de moeda).
watch(filtroMesAno, () => {
  const plano = planoSelecionado.value
  if (plano && plano.sigla_da_moeda !== siglaAtiva.value) escolherMoeda(plano.sigla_da_moeda)
})
// Ao mudar de moeda no seletor, passa para o plano ativo dessa moeda (se houver).
watch(siglaAtiva, (nova) => {
  const plano = planoSelecionado.value
  if (!plano || plano.sigla_da_moeda === nova) return
  filtroMesAno.value = planosAtivos.value.find((p) => p.sigla_da_moeda === nova)?.id_plano ?? ''
})
const modo = ref<'' | 'Rendimento' | 'Gastos' | 'Contas' | 'Plano'>('')

// --- Derivados -------------------------------------------------------------
const planoSelecionado = computed(() =>
  (planos.value ?? []).find((p) => p.id_plano === filtroMesAno.value) ?? null,
)

const mesAnoSelecionado = computed(() => planoSelecionado.value?.mes_ano ?? '')
const moedaAtiva = computed(() => planoSelecionado.value?.sigla_da_moeda ?? MOEDA_PADRAO)

const gastosDoMes = computed(() =>
  (gastos.value ?? []).filter((g) => g.mes_ano === mesAnoSelecionado.value && g.sigla_da_moeda === moedaAtiva.value),
)
const rendimentosDoMes = computed(() =>
  (rendimentos.value ?? []).filter(
    (r) => r.mes_ano === mesAnoSelecionado.value && r.sigla_da_moeda === moedaAtiva.value,
  ),
)

/** Contas na moeda do plano escolhido. */
const contasDaMoeda = computed(() => (contas.value ?? []).filter((c) => c.sigla_da_moeda === moedaAtiva.value))

/** Somatório das contas na moeda do plano (saldo + carteira nas de investimento), como o Total geral de /contas. */
const totalContas = computed(() => contasDaMoeda.value.reduce((soma, conta) => soma + valorTotalDaConta(conta), 0))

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

/** Resumo do plano selecionado (inclui o rendimento transferido do plano anterior). */
const resumoSelecionado = computed(() =>
  calcularPlanos(
    planos.value ?? [],
    percentagens.value ?? [],
    rendimentos.value ?? [],
    gastos.value ?? [],
    transferenciasPoupancaPorMes(listaMovimentos.value ?? [], contas.value ?? []),
  )[filtroMesAno.value] ?? null,
)

const ROTULO_CATEGORIA = {
  Necessidade: 'painel.necessidades',
  Lazer: 'painel.lazer',
  Poupanca: 'painel.poupanca',
} as const satisfies Record<TipoCategoria, string>
const CLASSE_CATEGORIA: Record<TipoCategoria, string> = {
  Necessidade: 'badge--necessidade',
  Lazer: 'badge--lazer',
  Poupanca: 'badge--poupanca',
}

/** Categorias do plano (idêntico à card de "Planos registados"). */
const categoriasDoPlanoSelecionado = computed(() => {
  const resumo = resumoSelecionado.value
  if (!resumo?.categorias.length) return null
  return resumo.categorias.map((c) => ({
    rotulo: t(ROTULO_CATEGORIA[c.tipo]),
    classe: CLASSE_CATEGORIA[c.tipo],
    tipo: c.tipo,
    percentagem: c.percentagem,
    reforco: c.reforco,
    valor: c.base,
    gasto: c.gasto,
    total: c.restante,
    progresso: c.progresso,
  }))
})

const rendimentoTransferido = computed(() => resumoSelecionado.value?.rendimentoTransferido ?? 0)
</script>

<template>
  <section>
    <h1>{{ t('painel.titulo') }}</h1>

    <SeletorMoeda />

    <div class="linha">
      <div class="campo">
        <label for="p-plano">{{ t('painel.plano') }}</label>
        <select id="p-plano" v-model="filtroMesAno">
          <option value="" disabled>{{ t('painel.escolhePlano') }}</option>
          <optgroup v-if="planosAtivos.length" :label="t('painel.planosAtivos')">
            <option v-for="plano in planosAtivos" :key="plano.id_plano" :value="plano.id_plano">
              {{ nomeDoMes(plano.mes_ano) }} · {{ plano.sigla_da_moeda }}
            </option>
          </optgroup>
          <optgroup v-if="outrosPlanos.length" :label="t('painel.outrosPlanos')">
            <option v-for="plano in outrosPlanos" :key="plano.id_plano" :value="plano.id_plano">
              {{ nomeDoMes(plano.mes_ano) }} · {{ plano.sigla_da_moeda }}
            </option>
          </optgroup>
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
        {{ formatarDinheiro(modo === 'Rendimento' ? totalRendimentos + rendimentoTransferido : totalGastos, moedaAtiva) }}
      </span>
      <span
        v-else-if="modo === 'Contas' && contasDaMoeda.length"
        class="item__valor"
        :class="{ 'item__valor--debito': totalContas < 0 }"
        data-testid="painel-total-contas"
      >
        {{ formatarDinheiro(totalContas, moedaAtiva) }}
      </span>
    </div>

    <template v-if="modo === 'Rendimento'">
      <ul v-if="rendimentosDoMes.length || rendimentoTransferido > 0" class="lista">
        <li v-if="rendimentoTransferido > 0" class="item">
          <span class="item__principal">
            <span>↪ {{ t('planos.rendimentoTransferido') }}</span>
            <small class="fraco">{{ t('planos.rendimentoTransferidoNota') }}</small>
          </span>
          <span class="item__valor item__valor--credito">
            {{ formatarDinheiro(rendimentoTransferido, moedaAtiva) }}
          </span>
        </li>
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
          <div v-if="rendimento.inserido_por" class="item__autor" data-testid="inserido-por">
            <span class="fraco">{{ t('comum.inseridoPor') }}</span>
            <strong>{{ rendimento.inserido_por }}</strong>
          </div>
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
          <div v-if="gasto.inserido_por" class="item__autor" data-testid="inserido-por">
            <span class="fraco">{{ t('comum.inseridoPor') }}</span>
            <strong>{{ gasto.inserido_por }}</strong>
          </div>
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

        <small v-if="rendimentoTransferido > 0" style="flex-basis: 100%; margin-top: 0.4rem">
          ↪ {{ t('planos.rendimentoTransferido') }}:
          <strong>{{ formatarDinheiro(rendimentoTransferido, planoSelecionado.sigla_da_moeda) }}</strong>
        </small>

        <div
          v-if="categoriasDoPlanoSelecionado"
          class="grelha grelha--pct"
          style="flex-basis: 100%; margin-top: 0.5rem"
        >
          <div
            v-for="categoria in categoriasDoPlanoSelecionado"
            :key="categoria.rotulo"
            class="pct"
            :class="{ 'pct--poupanca': categoria.tipo === 'Poupanca' }"
          >
            <!-- Poupança: cartão próprio, na linha toda (por baixo de Necessidade e Lazer). -->
            <PoupancaAtual
              v-if="categoria.tipo === 'Poupanca'"
              :plano="planoSelecionado"
              :contas="contas ?? []"
              :percentagem="categoria.percentagem"
              :valor="categoria.valor"
              :rendimento-registado="resumoSelecionado?.rendimentoRegistado ?? 0"
              :rendimento-transferido="rendimentoTransferido"
            />
            <template v-else>
              <!-- Rótulo, percentagem e valor na mesma linha (o valor desce se não couber). -->
              <div class="pct__topo">
                <span class="badge" :class="categoria.classe">{{ categoria.rotulo }}</span>
                <span class="pct__percentagem">{{ formatarPercentagem(categoria.percentagem) }}</span>
                <span class="pct__valor">{{ formatarDinheiro(categoria.valor, planoSelecionado.sigla_da_moeda) }}</span>
              </div>
              <div class="pct__barra" aria-hidden="true">
                <span :style="{ width: `${categoria.progresso}%` }" />
              </div>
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
            </template>
          </div>
        </div>
        <small v-else class="fraco" style="flex-basis: 100%; margin-top: 0.25rem">
          {{ t('painel.semPercentagens') }}
        </small>
      </div>
    </template>

    <template v-else>
      <ul v-if="contasDaMoeda.length" class="lista">
        <li v-for="conta in contasDaMoeda" :key="conta.id_conta" class="item item--conta">
          <span class="item__principal">
            <span>{{ conta.nome }}</span>
            <small>
              {{ conta.tipo_de_conta }}
              <template v-if="conta.subtipo_de_conta"> · {{ conta.subtipo_de_conta }}</template>
              <template v-if="ibanVisivel(conta)"> · {{ ibanVisivel(conta) }}</template>
            </small>
          </span>
          <span class="item__valor">{{ formatarDinheiro(valorTotalDaConta(conta), conta.sigla_da_moeda) }}</span>
        </li>
      </ul>
      <p v-else class="vazio">{{ t('painel.semContas') }}</p>
    </template>
  </section>
</template>
