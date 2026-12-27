<script setup lang="ts">
/**
 * Lista de gastos (filtros por mês, conta, tipo e subtipo; Ver/Editar/Apagar).
 * Usada em `/gastos` e no painel (Analisar › Gastos): aí `mes` fixa o mês
 * inicial do filtro (o do plano escolhido), o seletor de moeda fica escondido
 * (o painel já o tem) e aparecem os botões de PDF. Também em `/gastos/analise`
 * (com `painel`, sem `mes`: todos os meses), por baixo da tabela.
 */
import type { Conta, Gasto, Plano } from '~/types/dominio'
import { gerarPdfAnalise, nomeAnalise, type LinhaAnalise, type SeccaoPdfAnalise } from '~/utils/analise'
import { mesNoAno } from '~/utils/anos'

/** `soLista` (página de análise): só os cards, sem cabeçalho, filtros nem seletor de moeda. */
/**
 * `comPainel` (página Gastos, por baixo do painel): o mês vem de `mes` (o plano do
 * painel) e o painel já tem o seletor de moeda, a Análise e o Inserir gasto;
 * ficam o título, o total e os filtros de conta, tipo e subtipo (como no Painel ›
 * Analisar › Gastos). Com `filtrosExternos` (página Gastos) os filtros de conta,
 * tipo e subtipo estão na barra de filtros do painel (`conta`/`tipo`/`subtipo`) e
 * o total só aparece com um deles ativo («Total filtrado»: sem filtros, o cartão
 * Total gasto já o mostra).
 */
const props = defineProps<{
  mes?: string
  /** Ano escolhido no painel (vazio = todos): sem `mes`, só os registos dos planos desse ano. */
  ano?: string
  painel?: boolean
  soLista?: boolean
  comPainel?: boolean
  filtrosExternos?: boolean
  conta?: string | number
  tipo?: string
  subtipo?: string
}>()
const { t } = useI18n()

const { apagarGasto, efetuarGasto } = useAcoesGasto()

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')

const filtroMes = ref(props.mes ?? '')
const filtroConta = ref<string | number>(props.conta ?? '')
const filtroTipo = ref(props.tipo ?? '')
const filtroSubtipo = ref(props.subtipo ?? '')
// Com `filtrosExternos`, os filtros de conta, tipo e subtipo vêm da barra do painel.
watch(
  () => [props.conta, props.tipo, props.subtipo] as const,
  ([conta, tipo, subtipo]) => {
    if (!props.filtrosExternos) return
    filtroConta.value = conta ?? ''
    filtroTipo.value = tipo ?? ''
    filtroSubtipo.value = subtipo ?? ''
  },
)
const filtrado = computed(() => Boolean(filtroConta.value || filtroTipo.value || filtroSubtipo.value))

const { data: lista, refresh, pending } = useDados<Gasto>('gastos', {
  mes_ano: filtroMes,
  id_conta: filtroConta,
  tipo_de_gasto: filtroTipo,
  subtipo: filtroSubtipo,
})

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

const ibanDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, ibanVisivel(conta)]))
  return (id: number) => mapa.get(id) ?? '—'
})

const total = computed(() => daMoeda.value.reduce((soma, gasto) => soma + gasto.valor, 0))
// Só a moeda escolhida (há um plano por mês e por moeda).
const { sigla } = useMoedaAtiva()
const daMoeda = computed(() => (lista.value ?? []).filter((x) => x.sigla_da_moeda === sigla.value && mesNoAno(x.mes_ano, props.ano)))
const planosDaMoeda = computed(() => (planos.value ?? []).filter((p) => p.sigla_da_moeda === sigla.value))
const contasDaMoeda = computed(() => (contas.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value))
// Ao mudar de moeda, os filtros de mês e conta da outra moeda deixam de servir
// (no painel, o mês volta ao do plano escolhido).
watch(sigla, () => {
  filtroMes.value = props.mes ?? ''
  filtroConta.value = ''
})
watch(
  () => props.mes,
  (mes) => (filtroMes.value = mes ?? ''),
)

/** PDF (painel): os gastos que a lista mostra (com os filtros), com o total. */
async function gerarPdf(): Promise<Uint8Array> {
  const linhas: LinhaAnalise[] = daMoeda.value.map((g) => ({
    descricao: descricaoPdf(g),
    tipo: g.tipo_de_gasto,
    subtipo: g.subtipo ?? '',
    conta: nomeDaConta.value(g.id_conta),
    data: g.data ? formatarData(g.data) : nomeDoMes(g.mes_ano),
    valor: formatarMontante(g.valor, g.sigla_da_moeda),
  }))
  linhas.push({ descricao: '', tipo: '', subtipo: '', conta: '', data: '', valor: '' })
  linhas.push({ descricao: t('comum.total'), tipo: '', subtipo: '', conta: '', data: '', valor: formatarMontante(total.value, sigla.value), _negrito: '1' })
  const filtros = [
    filtroMes.value ? nomeDoMes(filtroMes.value) : t('comum.todos'),
    filtroConta.value ? nomeDaConta.value(Number(filtroConta.value)) : '',
    filtroTipo.value,
    filtroSubtipo.value,
    sigla.value,
  ].filter(Boolean)
  return await gerarPdfAnalise(
    t('painel.gastos'),
    [
      { rotulo: t('comum.descricao'), chave: 'descricao', peso: 2.2 },
      { rotulo: t('comum.tipo'), chave: 'tipo', peso: 1.1, alinharDireita: false },
      { rotulo: t('comum.subtipo'), chave: 'subtipo', peso: 1.4, alinharDireita: false },
      { rotulo: t('comum.conta'), chave: 'conta', peso: 1.4, alinharDireita: false },
      { rotulo: t('comum.data'), chave: 'data', peso: 1.1, alinharDireita: false },
      { rotulo: t('comum.valor'), chave: 'valor', peso: 1.3 },
    ],
    linhas,
    filtros.join(' · '),
    // A seguir, os totais por tipo e por subtipo.
    { seccoes: totaisPdf() },
  )
}

/**
 * Totais dos gastos da lista por tipo e por subtipo (PDF da lista/painel e da
 * análise), cada um com o número de gastos e o total no fim.
 */
function totaisPdf(): SeccaoPdfAnalise[] {
  const agrupar = (chave: (g: Gasto) => string) => {
    const mapa = new Map<string, { n: number; valor: number }>()
    for (const g of daMoeda.value) {
      const k = chave(g) || '—'
      const e = mapa.get(k) ?? { n: 0, valor: 0 }
      e.n += 1
      e.valor += g.valor
      mapa.set(k, e)
    }
    const linhas: LinhaAnalise[] = [...mapa.entries()]
      .sort((a, b) => b[1].valor - a[1].valor)
      .map(([rotulo, e]) => ({ rotulo, n: String(e.n), valor: formatarMontante(e.valor, sigla.value) }))
    linhas.push({ rotulo: t('comum.total'), n: String(daMoeda.value.length), valor: formatarMontante(total.value, sigla.value), _negrito: '1' })
    return linhas
  }
  const colunas = (rotulo: string) => [
    { rotulo, chave: 'rotulo', peso: 2.4, alinharDireita: false },
    { rotulo: t('gastos.numeroGastos'), chave: 'n', peso: 1, alinharDireita: true },
    { rotulo: t('comum.total'), chave: 'valor', peso: 1.4, alinharDireita: true },
  ]
  return [
    { titulo: t('gastos.totalPorTipo'), colunas: colunas(t('comum.tipo')), linhas: agrupar((g) => g.tipo_de_gasto) },
    { titulo: t('gastos.totalPorSubtipo'), colunas: colunas(t('comum.subtipo')), linhas: agrupar((g) => g.subtipo ?? '') },
  ]
}

/**
 * Detalhe de todos os gastos da lista para o PDF da análise: descrição, tipo,
 * subtipo, plano, conta, dia, valor e quem inseriu.
 */
function detalhePdf(): SeccaoPdfAnalise {
  const linhas: LinhaAnalise[] = daMoeda.value.map((g) => {
    const iban = ibanDaConta.value(g.id_conta)
    return {
      descricao: descricaoPdf(g),
      tipo: g.tipo_de_gasto,
      subtipo: g.subtipo ?? '',
      plano: nomeDoMes(g.mes_ano),
      conta: `${nomeDaConta.value(g.id_conta)}${iban ? ` · ${iban}` : ''}`,
      data: g.data ? formatarData(g.data) : '—',
      valor: formatarMontante(g.valor, g.sigla_da_moeda),
      autor: g.inserido_por ? `${g.inserido_por}${g.inserido_em ? ` · ${formatarDataHoraUtc(g.inserido_em)}` : ''}` : '—',
    }
  })
  const vazio = { descricao: '', tipo: '', subtipo: '', plano: '', conta: '', data: '', valor: '', autor: '' }
  linhas.push(vazio, { ...vazio, descricao: `${t('comum.total')} (${daMoeda.value.length})`, valor: formatarMontante(total.value, sigla.value), _negrito: '1' })
  return {
    titulo: t('painel.gastos'),
    colunas: [
      { rotulo: t('comum.descricao'), chave: 'descricao', peso: 1.8, alinharDireita: false },
      { rotulo: t('comum.tipo'), chave: 'tipo', peso: 1.1, alinharDireita: false },
      { rotulo: t('comum.subtipo'), chave: 'subtipo', peso: 1.2, alinharDireita: false },
      { rotulo: t('comum.plano'), chave: 'plano', peso: 1.1, alinharDireita: false },
      { rotulo: t('comum.conta'), chave: 'conta', peso: 1.6, alinharDireita: false },
      { rotulo: t('comum.data'), chave: 'data', peso: 1, alinharDireita: false },
      { rotulo: t('comum.valor'), chave: 'valor', peso: 1.1, alinharDireita: true },
      { rotulo: t('comum.inseridoPor').replace(/:\s*$/, ''), chave: 'autor', peso: 1.3, alinharDireita: false },
    ],
    linhas,
  }
}

defineExpose({ detalhePdf, totaisPdf })

// Gasto aberto no modal «Ver» (detalhe só de leitura).
const aVer = ref<Gasto | null>(null)

async function apagar(gasto: Gasto) {
  if (await apagarGasto(gasto)) await refresh()
}

/** Passa um gasto pendente a «Efetuado» (debita a conta). */
async function efetuar(gasto: Gasto) {
  const conta = (contas.value ?? []).find((c) => c.id_conta === gasto.id_conta)
  if (await efetuarGasto(gasto, conta)) await refresh()
}

/** Descrição nos PDF: os pendentes levam «(Pendente)». */
const descricaoPdf = (g: Gasto) => (g.estado === 'Pendente' ? `${g.descricao} (${t('estado.pendente')})` : g.descricao)
</script>

<template>
  <section class="cartao">
    <template v-if="!soLista">
    <div class="cartao__topo">
      <h2>{{ t('gastos.movimentos') }}</h2>
      <div v-if="!comPainel" class="acoes">
        <button class="btn btn--pequeno" @click="navigateTo('/gastos/analise')">
          {{ t('comum.analise') }}
        </button>
        <NuxtLink class="btn btn--pequeno btn--primario" to="/gastos/inserir">
          {{ t('gastos.inserirGasto') }}
        </NuxtLink>
      </div>
      <span v-if="!filtrosExternos || filtrado" class="item__valor item__valor--debito" data-testid="gastos-total">
        {{ filtrosExternos ? t('gastos.totalFiltrado') : t('comum.total') }}: {{ formatarDinheiro(total, sigla) }}
      </span>
      <BotoesPdf v-if="painel" :gerar="gerarPdf" :nome="nomeAnalise('gastos')" />
    </div>

    <SeletorMoeda v-if="!painel && !comPainel" />

    <template v-if="!filtrosExternos">
    <div class="linha">
      <div v-if="!comPainel" class="campo">
        <label for="filtro-mes">{{ t('gastos.filtrarMes') }}</label>
        <select id="filtro-mes" v-model="filtroMes">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="plano in planosDaMoeda" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-conta">{{ t('gastos.filtrarConta') }}</label>
        <select id="filtro-conta" v-model="filtroConta">
          <option value="">{{ t('comum.todas') }}</option>
          <optgroup
            v-for="grupo in agruparContasPorTipo(contasDaMoeda)"
            :key="grupo.tipo"
            :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
          >
            <option v-for="c in grupo.contas" :key="c.id_conta" :value="c.id_conta">
              {{ c.nome }}
            </option>
          </optgroup>
        </select>
      </div>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="filtro-tipo">{{ t('gastos.filtrarTipo') }}</label>
        <select id="filtro-tipo" v-model="filtroTipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="tp in TIPOS_DE_GASTO" :key="tp" :value="tp">{{ tp }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-subtipo">{{ t('gastos.filtrarSubtipo') }}</label>
        <select id="filtro-subtipo" v-model="filtroSubtipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="st in SUBTIPOS_DE_GASTO" :key="st" :value="st">{{ st }}</option>
        </select>
      </div>
    </div>
    </template>
    </template>

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="daMoeda.length" class="lista">
      <li v-for="gasto in daMoeda" :key="gasto.id_gasto" class="item" :class="{ 'item--pendente': gasto.estado === 'Pendente' }">
        <span class="item__principal">
          <span>
            {{ gasto.descricao }}
            <span v-if="gasto.estado === 'Pendente'" class="badge badge--pendente" data-testid="gasto-estado-pendente">
              {{ t('estado.pendente') }}
            </span>
          </span>
          <small>
            <span class="badge" :class="CLASSE_TIPO_GASTO[gasto.tipo_de_gasto]">
              {{ gasto.tipo_de_gasto }}
            </span>
            {{ gasto.subtipo }} · {{ nomeDoMes(gasto.mes_ano) }} · {{ nomeDaConta(gasto.id_conta) }}<template v-if="ibanDaConta(gasto.id_conta)"> · {{ ibanDaConta(gasto.id_conta) }}</template>
          </small>
        </span>
        <span class="item__valor item__valor--debito">
          {{ formatarDinheiro(gasto.valor, gasto.sigla_da_moeda) }}
        </span>
        <div class="acoes">
          <button
            v-if="gasto.estado === 'Pendente'"
            class="btn btn--pequeno btn--primario"
            type="button"
            data-testid="efetuar-gasto"
            @click="efetuar(gasto)"
          >
            {{ t('estado.marcarEfetuado') }}
          </button>
          <button class="btn btn--pequeno" type="button" data-testid="ver-gasto" @click="aVer = gasto">
            {{ t('comum.ver') }}
          </button>
          <NuxtLink class="btn btn--pequeno" :to="`/gastos/inserir?id=${gasto.id_gasto}`">
            {{ t('comum.editar') }}
          </NuxtLink>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(gasto)">
            {{ t('comum.apagar') }}
          </button>
        </div>
        <div v-if="gasto.inserido_por" class="item__autor" data-testid="inserido-por">
          <span class="fraco">{{ t('comum.inseridoPor') }}</span>
          <strong>{{ gasto.inserido_por }}</strong>
          <span v-if="gasto.inserido_em" class="fraco" data-testid="inserido-em">
            · {{ formatarDataHoraUtc(gasto.inserido_em) }}
          </span>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      {{ t('gastos.semGastos') }} <NuxtLink to="/gastos/inserir">{{ t('gastos.inserirGasto') }}</NuxtLink>.
    </p>

    <Teleport to="body">
      <div v-if="aVer" class="modal-fundo" @click.self="aVer = null">
        <div
          class="modal modal--detalhe"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gasto-detalhe-titulo"
          data-testid="gasto-detalhe"
        >
          <h2 id="gasto-detalhe-titulo">{{ t('gastos.detalheGasto') }}</h2>
          <dl class="detalhe">
            <div class="detalhe__linha">
              <dt>{{ t('comum.descricao') }}</dt>
              <dd>{{ aVer.descricao }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.valor') }}</dt>
              <dd class="item__valor--debito">{{ formatarDinheiro(aVer.valor, aVer.sigla_da_moeda) }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.tipo') }}</dt>
              <dd>
                <span class="badge" :class="CLASSE_TIPO_GASTO[aVer.tipo_de_gasto]">{{ aVer.tipo_de_gasto }}</span>
              </dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.subtipo') }}</dt>
              <dd>{{ aVer.subtipo }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('estado.rotulo') }}</dt>
              <dd data-testid="gasto-detalhe-estado">
                {{ t(aVer.estado === 'Pendente' ? 'estado.pendente' : 'estado.efetuado') }}
              </dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.plano') }}</dt>
              <dd>{{ nomeDoMes(aVer.mes_ano) }} · {{ aVer.sigla_da_moeda }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.conta') }}</dt>
              <dd>
                {{ nomeDaConta(aVer.id_conta) }}<template v-if="ibanDaConta(aVer.id_conta)"> · {{ ibanDaConta(aVer.id_conta) }}</template>
              </dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.data') }}</dt>
              <dd>{{ formatarData(aVer.data) }}</dd>
            </div>
            <div v-if="aVer.inserido_por" class="detalhe__linha">
              <dt>{{ t('comum.inseridoPor') }}</dt>
              <dd>
                {{ aVer.inserido_por }}<template v-if="aVer.inserido_em"> · {{ formatarDataHoraUtc(aVer.inserido_em) }}</template>
              </dd>
            </div>
          </dl>
          <div class="acoes">
            <button class="btn" type="button" @click="aVer = null">{{ t('comum.fechar') }}</button>
            <NuxtLink class="btn btn--primario" :to="`/gastos/inserir?id=${aVer.id_gasto}`">
              {{ t('comum.editar') }}
            </NuxtLink>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
