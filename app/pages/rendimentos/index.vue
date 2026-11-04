<script setup lang="ts">
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { calcularMovimentosProtegidos } from '~/utils/dominio'
import { calcularPlanos, percentagensPorMes as agruparPercentagens, planoMaisRecente } from '~/utils/plano'

const { t } = useI18n()

const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')
const { data: todosGastos } = useDados<Gasto>('gastos')
const { data: todosRendimentos } = useDados<Rendimento>('rendimentos')

const filtroMes = ref('')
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

const total = computed(() => (lista.value ?? []).reduce((soma, item) => soma + item.valor, 0))
const sigla = computed(() => contas.value?.[0]?.sigla_da_moeda ?? MOEDA_PADRAO)

/** Últimas percentagens registadas por mês. */
const percentagensPorMes = computed(() => agruparPercentagens(listaPercentagens.value ?? []))

type Subdivisao = { rotulo: string; classe: string; percentagem: number; valor: number }

function subdividir(valor: number, perc: PercentagensPlano | null): Subdivisao[] {
  const p = (x: number | undefined) => (perc ? (x ?? 0) : 0)
  return [
    { rotulo: t('comum.necessidades'), classe: 'badge--necessidade', percentagem: p(perc?.percentagem_necessidade) },
    { rotulo: t('comum.lazer'), classe: 'badge--lazer', percentagem: p(perc?.percentagem_lazer) },
    { rotulo: t('comum.poupanca'), classe: 'badge--poupanca', percentagem: p(perc?.percentagem_poupanca) },
  ].map((c) => ({ ...c, valor: Math.round(valor * c.percentagem) }))
}

/**
 * Rendimentos transferidos do plano anterior (calculados, não são linhas da
 * BD: não mexem em contas). Cada plano com transferência mostra-a com as suas
 * percentagens; a sobra do plano mais recente fica pendente (0 %) até haver um
 * plano novo. Escondidos quando se filtra por conta ou tipo.
 */
const transferidos = computed(() => {
  if (filtroConta.value || filtroTipo.value) return []
  const listaPlanos = planos.value ?? []
  const resumos = calcularPlanos(
    listaPlanos,
    listaPercentagens.value ?? [],
    todosRendimentos.value ?? [],
    todosGastos.value ?? [],
  )
  const linhas: {
    chave: string
    mes_ano: string
    valor: number
    sigla: string
    pendente: boolean
    subdivisao: Subdivisao[]
  }[] = []

  const recente = planoMaisRecente(listaPlanos)
  const resumoRecente = recente ? resumos[recente.mes_ano] : undefined
  if (recente && resumoRecente && resumoRecente.sobraTransferivel > 0) {
    linhas.push({
      chave: `pendente-${recente.mes_ano}`,
      mes_ano: recente.mes_ano,
      valor: resumoRecente.sobraTransferivel,
      sigla: recente.sigla_da_moeda,
      pendente: true,
      subdivisao: subdividir(resumoRecente.sobraTransferivel, null),
    })
  }
  const porData = [...listaPlanos].sort((x, y) => indiceMesAno(y.mes_ano) - indiceMesAno(x.mes_ano))
  for (const plano of porData) {
    const resumo = resumos[plano.mes_ano]
    if (!resumo || resumo.rendimentoTransferido <= 0) continue
    linhas.push({
      chave: `transferido-${plano.mes_ano}`,
      mes_ano: plano.mes_ano,
      valor: resumo.rendimentoTransferido,
      sigla: plano.sigla_da_moeda,
      pendente: false,
      subdivisao: subdividir(resumo.rendimentoTransferido, resumo.percentagens),
    })
  }
  return filtroMes.value ? linhas.filter((l) => l.mes_ano === filtroMes.value) : linhas
})

/** Subdivisão do salário segundo a estratégia (percentagens) do mês. */
const subdivisoes = computed(() => {
  const mapa: Record<number, Subdivisao[]> = {}
  for (const rendimento of lista.value ?? []) {
    if (rendimento.tipo_de_rendimento !== 'Salario') continue
    const perc = percentagensPorMes.value[rendimento.mes_ano]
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
      <span class="item__valor item__valor--credito">
        {{ t('comum.total') }}: {{ formatarDinheiro(total, sigla) }}
      </span>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="filtro-rend-mes">{{ t('rendimentos.filtrarMes') }}</label>
        <select id="filtro-rend-mes" v-model="filtroMes">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-rend-conta">{{ t('rendimentos.filtrarConta') }}</label>
        <select id="filtro-rend-conta" v-model="filtroConta">
          <option value="">{{ t('comum.todas') }}</option>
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
      </div>
    </div>

    <div class="campo">
      <label for="filtro-rend-tipo">{{ t('rendimentos.filtrarTipo') }}</label>
      <select id="filtro-rend-tipo" v-model="filtroTipo">
        <option value="">{{ t('comum.todos') }}</option>
        <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="lista?.length || transferidos.length" class="lista">
      <li
        v-for="linha in transferidos"
        :key="linha.chave"
        class="item"
        :data-testid="linha.pendente ? 'rendimento-pendente' : 'rendimento-transferido'"
      >
        <span class="item__principal">
          <span>↪ {{ t('planos.rendimentoTransferido') }}</span>
          <small>
            <template v-if="linha.pendente">
              {{ t('rendimentos.transferidoPendente', { mes: nomeDoMes(linha.mes_ano) }) }}
            </template>
            <template v-else>
              {{ t('rendimentos.transferidoAutomatico') }} · {{ nomeDoMes(linha.mes_ano) }}
            </template>
          </small>
        </span>
        <span class="item__valor item__valor--credito">
          {{ formatarDinheiro(linha.valor, linha.sigla) }}
        </span>
        <div class="subdivisao">
          <span v-for="c in linha.subdivisao" :key="c.rotulo" class="subdivisao__item">
            <span class="badge" :class="c.classe">{{ c.rotulo }}</span>
            <span class="subdivisao__meta">{{ formatarPercentagem(c.percentagem) }}</span>
            <span class="subdivisao__valor">{{ formatarDinheiro(c.valor, linha.sigla) }}</span>
          </span>
        </div>
      </li>
      <li v-for="rendimento in lista" :key="rendimento.id_rendimento" class="item">
        <span class="item__principal">
          <span>{{ rendimento.descricao }}</span>
          <small>
            {{ rendimento.tipo_de_rendimento }} · {{ nomeDoMes(rendimento.mes_ano) }} ·
            {{ nomeDaConta(rendimento.id_conta) }}
          </small>
        </span>
        <span class="item__valor item__valor--credito">
          {{ formatarDinheiro(rendimento.valor, rendimento.sigla_da_moeda) }}
        </span>
        <div class="acoes">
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
      </li>
    </ul>

    <p v-else class="vazio">
      {{ t('rendimentos.semRendimentos') }}
      <NuxtLink to="/rendimentos/inserir">{{ t('rendimentos.inserirRendimento') }}</NuxtLink>.
    </p>
  </section>
</template>
