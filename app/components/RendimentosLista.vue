<script setup lang="ts">
/**
 * Lista de rendimentos (com filtros, Ver/Editar/Apagar e o rendimento
 * transferido do plano anterior). Usada em `/rendimentos` e no painel
 * (Analisar › Rendimento): aí `mes` fixa o mês inicial do filtro (o do plano
 * escolhido), o seletor de moeda fica escondido (o painel já o tem) e aparecem
 * os botões de PDF. Também em `/rendimentos/analise` (com `painel`, sem `mes`:
 * todos os meses), por baixo da tabela.
 */
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { calcularMovimentosProtegidos } from '~/utils/dominio'
import { calcularPlanos, chavePlano, distribuirPorPercentagens, percentagensPorPlano } from '~/utils/plano'
import { gerarPdfAnalise, nomeAnalise, type LinhaAnalise, type SeccaoPdfAnalise } from '~/utils/analise'

/**
 * `soLista` (páginas de análise): só os cards, sem cabeçalho, filtros, seletor de
 * moeda nem o transferido (que não entra nas análises).
 */
const props = defineProps<{ mes?: string; painel?: boolean; soLista?: boolean }>()
const { t } = useI18n()

const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')
const { data: todosGastos } = useDados<Gasto>('gastos')
const { data: todosRendimentos } = useDados<Rendimento>('rendimentos')

const filtroMes = ref(props.mes ?? '')
const filtroConta = ref('')
const filtroTipo = ref('')

const { data: lista, refresh, pending } = useDados<Rendimento>('rendimentos', {
  mes_ano: filtroMes,
  id_conta: filtroConta,
  tipo_de_rendimento: filtroTipo,
})

const erro = ref('')
const sucesso = ref('')

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

/** Conta (banco) onde o rendimento foi creditado: nome e IBAN/ID. */
const contaDoRendimento = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta]))
  return (id: number) => mapa.get(id) ?? null
})

// Rendimento aberto no modal «Ver» (detalhe só de leitura).
const aVer = ref<Rendimento | null>(null)

const total = computed(() => daMoeda.value.reduce((soma, item) => soma + item.valor, 0))
// Só a moeda escolhida (há um plano por mês e por moeda).
const { sigla } = useMoedaAtiva()
const daMoeda = computed(() => (lista.value ?? []).filter((x) => x.sigla_da_moeda === sigla.value))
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

/** Últimas percentagens registadas por plano («MM-AAAA|SIGLA»). */
const percentagensDoPlano = computed(() => percentagensPorPlano(listaPercentagens.value ?? []))

type Subdivisao = { rotulo: string; classe: string; percentagem: number; valor: number }

function subdividir(valor: number, perc: PercentagensPlano): Subdivisao[] {
  const partes = distribuirPorPercentagens(valor, [
    perc.percentagem_necessidade,
    perc.percentagem_lazer,
    perc.percentagem_poupanca,
  ])
  return [
    { rotulo: t('comum.necessidades'), classe: 'badge--necessidade', percentagem: perc.percentagem_necessidade },
    { rotulo: t('comum.lazer'), classe: 'badge--lazer', percentagem: perc.percentagem_lazer },
    { rotulo: t('comum.poupanca'), classe: 'badge--poupanca', percentagem: perc.percentagem_poupanca },
  ].map((c, i) => ({ ...c, valor: partes[i]! }))
}

/**
 * Rendimentos transferidos do plano anterior (calculados, não são linhas da
 * BD: não mexem em contas). Só aparece no plano que recebeu sobra (> 0) do
 * plano anterior, uma linha por plano, com as percentagens desse plano.
 * Escondidos quando se filtra por conta ou tipo.
 */
const transferidos = computed(() => {
  if (props.soLista || filtroConta.value || filtroTipo.value) return []
  const resumos = calcularPlanos(
    planos.value ?? [],
    listaPercentagens.value ?? [],
    todosRendimentos.value ?? [],
    todosGastos.value ?? [],
  )
  const linhas: {
    chave: string
    mes_ano: string
    valor: number
    sigla: string
    subdivisao: Subdivisao[]
  }[] = []

  const porData = [...planosDaMoeda.value].sort((x, y) => indiceMesAno(y.mes_ano) - indiceMesAno(x.mes_ano))
  for (const plano of porData) {
    const resumo = resumos[plano.id_plano]
    if (!resumo || resumo.rendimentoTransferido <= 0) continue
    linhas.push({
      chave: `transferido-${plano.id_plano}`,
      mes_ano: plano.mes_ano,
      valor: resumo.rendimentoTransferido,
      sigla: plano.sigla_da_moeda,
      subdivisao: resumo.percentagens ? subdividir(resumo.rendimentoTransferido, resumo.percentagens) : [],
    })
  }
  return filtroMes.value ? linhas.filter((l) => l.mes_ano === filtroMes.value) : linhas
})

/** Tipo do rendimento; no «Por Categoria», também a categoria («Por Categoria · Lazer»). */
function tipoDoRendimento(r: Rendimento): string {
  return r.categoria ? `${r.tipo_de_rendimento} · ${t(CHAVE_CATEGORIA[r.categoria]!)}` : r.tipo_de_rendimento
}

/** Subdivisão do salário segundo a estratégia (percentagens) do mês. */
const subdivisoes = computed(() => {
  const mapa: Record<number, Subdivisao[]> = {}
  for (const rendimento of lista.value ?? []) {
    // «Por Categoria»: não é repartido; vai inteiro (100 %) para a categoria escolhida.
    if (rendimento.categoria) {
      mapa[rendimento.id_rendimento] = [
        {
          rotulo: `${t(CHAVE_CATEGORIA[rendimento.categoria]!)} · ${t('comum.reforco')}`,
          classe: CLASSE_TIPO_GASTO[rendimento.categoria] ?? '',
          percentagem: 1,
          valor: rendimento.valor,
        },
      ]
      continue
    }
    if (rendimento.tipo_de_rendimento !== 'Salario') continue
    const perc = percentagensDoPlano.value[chavePlano(rendimento.mes_ano, rendimento.sigla_da_moeda)]
    if (!perc) continue
    mapa[rendimento.id_rendimento] = subdividir(rendimento.valor, perc)
  }
  return mapa
})

/** Rendimentos protegidos (têm um débito posterior na MESMA conta). */
const rendimentosProtegidos = computed(() => {
  const movimentos = listaMovimentos.value ?? []
  // Créditos protegidos: usa a mesma regra do extrato de /contas (por conta).
  const protegidos = calcularMovimentosProtegidos(movimentos)

  const mapa: Record<number, boolean> = {}
  for (const mov of movimentos) {
    if (mov.origem === 'Rendimento' && mov.origem_id !== null && protegidos.has(mov.id_movimento)) {
      mapa[mov.origem_id] = true
    }
  }
  return mapa
})

function ehProtegido(rendimento: Rendimento): boolean {
  return rendimentosProtegidos.value[rendimento.id_rendimento] === true
}

/** PDF (painel): os rendimentos e o transferido que a lista mostra, com o total. */
async function gerarPdf(): Promise<Uint8Array> {
  const linhas: LinhaAnalise[] = []
  for (const linha of transferidos.value) {
    linhas.push({
      descricao: t('planos.rendimentoTransferido'),
      tipo: t('rendimentos.transferidoAutomatico'),
      conta: '',
      data: nomeDoMes(linha.mes_ano),
      valor: formatarMontante(linha.valor, linha.sigla),
    })
  }
  for (const r of daMoeda.value) {
    linhas.push({
      descricao: r.descricao,
      tipo: tipoDoRendimento(r),
      conta: nomeDaConta.value(r.id_conta),
      data: r.data ? formatarData(r.data) : nomeDoMes(r.mes_ano),
      valor: formatarMontante(r.valor, r.sigla_da_moeda),
    })
  }
  linhas.push({ descricao: '', tipo: '', conta: '', data: '', valor: '' })
  linhas.push({ descricao: t('comum.total'), tipo: '', conta: '', data: '', valor: formatarMontante(total.value, sigla.value), _negrito: '1' })
  return await gerarPdfAnalise(
    t('painel.rendimento'),
    [
      { rotulo: t('comum.descricao'), chave: 'descricao', peso: 2.4 },
      { rotulo: t('comum.tipo'), chave: 'tipo', peso: 1.4, alinharDireita: false },
      { rotulo: t('comum.conta'), chave: 'conta', peso: 1.6, alinharDireita: false },
      { rotulo: t('comum.data'), chave: 'data', peso: 1.1, alinharDireita: false },
      { rotulo: t('comum.valor'), chave: 'valor', peso: 1.3 },
    ],
    linhas,
    `${filtroMes.value ? nomeDoMes(filtroMes.value) : t('comum.todos')} · ${sigla.value}`,
    // Descrição, conta, tipo e títulos das colunas sempre completos (sem «…»).
    { quebrarLinhas: true },
  )
}

/**
 * Detalhe de todos os rendimentos da lista para o PDF da análise: descrição,
 * tipo, plano, conta, repartição pelas categorias, valor e quem inseriu.
 */
function detalhePdf(): SeccaoPdfAnalise {
  const montante = (v: number | undefined, siglaR: string) => (v === undefined ? '—' : formatarMontante(v, siglaR))
  const linhas: LinhaAnalise[] = daMoeda.value.map((r) => {
    const partes = subdivisoes.value[r.id_rendimento] ?? []
    // «Por Categoria»: uma só parte, a da categoria escolhida.
    const parte = (categoria: string, indice: number) =>
      r.categoria ? (r.categoria === categoria ? r.valor : 0) : partes[indice]?.valor
    const conta = contaDoRendimento.value(r.id_conta)
    const iban = conta ? ibanVisivel(conta) : ''
    return {
      descricao: r.descricao,
      tipo: tipoDoRendimento(r),
      plano: nomeDoMes(r.mes_ano),
      conta: conta ? `${conta.nome}${iban ? ` · ${iban}` : ''}` : '—',
      necessidade: partes.length || r.categoria ? montante(parte('Necessidade', 0), r.sigla_da_moeda) : '—',
      lazer: partes.length || r.categoria ? montante(parte('Lazer', 1), r.sigla_da_moeda) : '—',
      poupanca: partes.length || r.categoria ? montante(parte('Poupanca', 2), r.sigla_da_moeda) : '—',
      valor: formatarMontante(r.valor, r.sigla_da_moeda),
      autor: r.inserido_por ? `${r.inserido_por}${r.inserido_em ? ` · ${formatarDataHoraUtc(r.inserido_em)}` : ''}` : '—',
    }
  })
  const vazio = { descricao: '', tipo: '', plano: '', conta: '', necessidade: '', lazer: '', poupanca: '', valor: '', autor: '' }
  linhas.push(vazio, { ...vazio, descricao: `${t('comum.total')} (${daMoeda.value.length})`, valor: formatarMontante(total.value, sigla.value), _negrito: '1' })
  return {
    titulo: t('rendimentos.registados'),
    colunas: [
      { rotulo: t('comum.descricao'), chave: 'descricao', peso: 1.8, alinharDireita: false },
      { rotulo: t('comum.tipo'), chave: 'tipo', peso: 1, alinharDireita: false },
      { rotulo: t('comum.plano'), chave: 'plano', peso: 1.1, alinharDireita: false },
      { rotulo: t('comum.conta'), chave: 'conta', peso: 1.6, alinharDireita: false },
      { rotulo: t('comum.necessidades'), chave: 'necessidade', peso: 1.1, alinharDireita: true },
      { rotulo: t('comum.lazer'), chave: 'lazer', peso: 1, alinharDireita: true },
      { rotulo: t('comum.poupanca'), chave: 'poupanca', peso: 1, alinharDireita: true },
      { rotulo: t('comum.valor'), chave: 'valor', peso: 1.1, alinharDireita: true },
      { rotulo: t('comum.inseridoPor').replace(/:\s*$/, ''), chave: 'autor', peso: 1.3, alinharDireita: false },
    ],
    linhas,
  }
}

defineExpose({ detalhePdf })

async function apagar(rendimento: Rendimento) {
  if (ehProtegido(rendimento)) return
  if (!(await confirmar(t('rendimentos.confirmarApagar', { descricao: rendimento.descricao })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await rendimentos.remover(rendimento.id_rendimento)
    await refresh()
    sucesso.value = t('rendimentos.apagado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <template v-if="!soLista">
    <div class="cartao__topo">
      <h2>{{ t('rendimentos.registados') }}</h2>
      <div class="acoes">
        <button class="btn btn--pequeno" @click="navigateTo('/rendimentos/analise')">
          {{ t('comum.analise') }}
        </button>
        <NuxtLink class="btn btn--pequeno btn--primario" to="/rendimentos/inserir">
          {{ t('rendimentos.inserirRendimento') }}
        </NuxtLink>
      </div>
      <span class="item__valor item__valor--credito" data-testid="rendimentos-total">
        {{ t('comum.total') }}: {{ formatarDinheiro(total, sigla) }}
      </span>
      <BotoesPdf v-if="painel" :gerar="gerarPdf" :nome="nomeAnalise('rendimentos')" />
    </div>

    <SeletorMoeda v-if="!painel" />

    <div class="linha">
      <div class="campo">
        <label for="filtro-rend-mes">{{ t('rendimentos.filtrarMes') }}</label>
        <select id="filtro-rend-mes" v-model="filtroMes">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="plano in planosDaMoeda" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-rend-conta">{{ t('rendimentos.filtrarConta') }}</label>
        <select id="filtro-rend-conta" v-model="filtroConta">
          <option value="">{{ t('comum.todas') }}</option>
          <optgroup
            v-for="grupo in agruparContasPorTipo(contasDaMoeda)"
            :key="grupo.tipo"
            :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
          >
            <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }}
            </option>
          </optgroup>
        </select>
      </div>
    </div>

    <div class="campo">
      <label for="filtro-rend-tipo">{{ t('rendimentos.filtrarTipo') }}</label>
      <select id="filtro-rend-tipo" v-model="filtroTipo">
        <option value="">{{ t('comum.todos') }}</option>
        <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>
    </template>

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="daMoeda.length || transferidos.length" class="lista">
      <li
        v-for="linha in transferidos"
        :key="linha.chave"
        class="item"
        data-testid="rendimento-transferido"
      >
        <span class="item__principal">
          <span>↪ {{ t('planos.rendimentoTransferido') }}</span>
          <small>{{ t('rendimentos.transferidoAutomatico') }} · {{ nomeDoMes(linha.mes_ano) }}</small>
        </span>
        <span class="item__valor item__valor--credito">
          {{ formatarDinheiro(linha.valor, linha.sigla) }}
        </span>
        <div v-if="linha.subdivisao.length" class="subdivisao">
          <span v-for="c in linha.subdivisao" :key="c.rotulo" class="subdivisao__item">
            <span class="badge" :class="c.classe">{{ c.rotulo }}</span>
            <span class="subdivisao__meta">{{ formatarPercentagem(c.percentagem) }}</span>
            <span class="subdivisao__valor">{{ formatarDinheiro(c.valor, linha.sigla) }}</span>
          </span>
        </div>
      </li>
      <li v-for="rendimento in daMoeda" :key="rendimento.id_rendimento" class="item">
        <span class="item__principal">
          <span>{{ rendimento.descricao }}</span>
          <small>
            {{ tipoDoRendimento(rendimento) }} · {{ nomeDoMes(rendimento.mes_ano) }} ·
            {{ nomeDaConta(rendimento.id_conta) }}
          </small>
        </span>
        <span class="item__valor item__valor--credito">
          {{ formatarDinheiro(rendimento.valor, rendimento.sigla_da_moeda) }}
        </span>
        <div class="acoes">
          <button class="btn btn--pequeno" type="button" data-testid="ver-rendimento" @click="aVer = rendimento">
            {{ t('comum.ver') }}
          </button>
          <NuxtLink
            class="btn btn--pequeno"
            :to="`/rendimentos/inserir?id=${rendimento.id_rendimento}${ehProtegido(rendimento) ? `&min=${rendimento.valor}` : ''}`"
          >
            {{ t('comum.editar') }}
          </NuxtLink>
          <button
            class="btn btn--pequeno btn--perigo"
            :disabled="ehProtegido(rendimento)"
            :title="ehProtegido(rendimento) ? t('rendimentos.protegido') : ''"
            @click="apagar(rendimento)"
          >
            {{ t('comum.apagar') }}
          </button>
        </div>

        <div v-if="subdivisoes[rendimento.id_rendimento]" class="subdivisao">
          <span
            v-for="c in subdivisoes[rendimento.id_rendimento]"
            :key="c.rotulo"
            class="subdivisao__item"
          >
            <span class="badge" :class="c.classe">{{ c.rotulo }}</span>
            <span class="subdivisao__meta">{{ formatarPercentagem(c.percentagem) }}</span>
            <span class="subdivisao__valor">
              {{ formatarDinheiro(c.valor, rendimento.sigla_da_moeda) }}
            </span>
          </span>
        </div>

        <div v-if="contaDoRendimento(rendimento.id_conta)" class="rendimento__banco" data-testid="rendimento-banco">
          <span class="fraco">{{ t('rendimentos.alocadoEm') }}</span>
          <strong>{{ contaDoRendimento(rendimento.id_conta)!.nome }}</strong>
          <span v-if="ibanVisivel(contaDoRendimento(rendimento.id_conta)!)" class="fraco">
            · {{ ibanVisivel(contaDoRendimento(rendimento.id_conta)!) }}
          </span>
        </div>
        <div v-if="rendimento.inserido_por" class="item__autor" data-testid="inserido-por">
          <span class="fraco">{{ t('comum.inseridoPor') }}</span>
          <strong>{{ rendimento.inserido_por }}</strong>
          <span v-if="rendimento.inserido_em" class="fraco" data-testid="inserido-em">
            · {{ formatarDataHoraUtc(rendimento.inserido_em) }}
          </span>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      {{ t('rendimentos.semRendimentos') }}
      <NuxtLink to="/rendimentos/inserir">{{ t('rendimentos.inserirRendimento') }}</NuxtLink>.
    </p>

    <Teleport to="body">
      <div v-if="aVer" class="modal-fundo" @click.self="aVer = null">
        <div
          class="modal modal--detalhe"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rendimento-detalhe-titulo"
          data-testid="rendimento-detalhe"
        >
          <h2 id="rendimento-detalhe-titulo">{{ t('rendimentos.detalheRendimento') }}</h2>
          <dl class="detalhe">
            <div class="detalhe__linha">
              <dt>{{ t('comum.descricao') }}</dt>
              <dd>{{ aVer.descricao }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.valor') }}</dt>
              <dd class="item__valor--credito">{{ formatarDinheiro(aVer.valor, aVer.sigla_da_moeda) }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.tipo') }}</dt>
              <dd>{{ tipoDoRendimento(aVer) }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.plano') }}</dt>
              <dd>{{ nomeDoMes(aVer.mes_ano) }} · {{ aVer.sigla_da_moeda }}</dd>
            </div>
            <div v-for="c in subdivisoes[aVer.id_rendimento] ?? []" :key="c.rotulo" class="detalhe__linha">
              <dt>
                <span class="badge" :class="c.classe">{{ c.rotulo }}</span>
                {{ formatarPercentagem(c.percentagem) }}
              </dt>
              <dd>{{ formatarDinheiro(c.valor, aVer.sigla_da_moeda) }}</dd>
            </div>
            <div class="detalhe__linha">
              <dt>{{ t('comum.conta') }}</dt>
              <dd>
                {{ nomeDaConta(aVer.id_conta) }}<template
                  v-if="contaDoRendimento(aVer.id_conta) && ibanVisivel(contaDoRendimento(aVer.id_conta)!)"
                > · {{ ibanVisivel(contaDoRendimento(aVer.id_conta)!) }}</template>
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
            <NuxtLink
              class="btn btn--primario"
              :to="`/rendimentos/inserir?id=${aVer.id_rendimento}${ehProtegido(aVer) ? `&min=${aVer.valor}` : ''}`"
            >
              {{ t('comum.editar') }}
            </NuxtLink>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
