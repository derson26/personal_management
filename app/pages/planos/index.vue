<script setup lang="ts">
import type { Gasto, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'

const planos = useRecursos<Plano>('planos')

const { data: lista, refresh } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: listaPercentagens } = await useFetch<PercentagensPlano[]>('/api/recursos/percentagens-plano')
const { data: listaRendimentos } = await useFetch<Rendimento[]>('/api/recursos/rendimentos')
const { data: listaGastos } = await useFetch<Gasto[]>('/api/recursos/gastos')

const erro = ref('')
const sucesso = ref('')

// --- Paginação --------------------------------------------------------------
/** 0 = "Todos" (sem paginação). */
const porPagina = ref(0)
const pagina = ref(1)

const OPCOES_POR_PAGINA = [
  { rotulo: 'Todos', valor: 0 },
  { rotulo: '1', valor: 1 },
  { rotulo: '2', valor: 2 },
  { rotulo: '5', valor: 5 },
  { rotulo: '10', valor: 10 },
]

const totalPlanos = computed(() => lista.value?.length ?? 0)

const totalPaginas = computed(() =>
  porPagina.value > 0 ? Math.max(1, Math.ceil(totalPlanos.value / porPagina.value)) : 1,
)

/** Planos da página atual (ou todos, quando `porPagina` é 0). */
const planosPaginados = computed(() => {
  const todos = lista.value ?? []
  if (porPagina.value <= 0) return todos
  const inicio = (pagina.value - 1) * porPagina.value
  return todos.slice(inicio, inicio + porPagina.value)
})

// Ao mudar o tamanho da página, volta ao início.
watch(porPagina, () => {
  pagina.value = 1
})

// Se a lista encolher (ex.: apagar), mantém a página dentro dos limites.
watch(totalPaginas, () => {
  if (pagina.value > totalPaginas.value) pagina.value = totalPaginas.value
})

/** Últimas percentagens registadas por mês. */
const percentagensPorMes = computed(() => {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of listaPercentagens.value ?? []) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
})

/** Rendimentos totais por mês. */
const rendimentoPorMes = computed(() => {
  const mapa: Record<string, number> = {}
  for (const rendimento of listaRendimentos.value ?? []) {
    mapa[rendimento.mes_ano] = (mapa[rendimento.mes_ano] ?? 0) + rendimento.valor
  }
  return mapa
})

/** Gastos por mês e por tipo (Necessidade/Lazer/Poupanca). */
const gastoPorMesTipo = computed(() => {
  const mapa: Record<string, Record<string, number>> = {}
  for (const gasto of listaGastos.value ?? []) {
    const porTipo = mapa[gasto.mes_ano] ?? (mapa[gasto.mes_ano] = {})
    porTipo[gasto.tipo_de_gasto] = (porTipo[gasto.tipo_de_gasto] ?? 0) + gasto.valor
  }
  return mapa
})

type Sobras = { Necessidade: number; Lazer: number; Poupanca: number }

/**
 * Sobra de cada categoria que transita do plano anterior para o plano atual.
 * Se uma categoria não gastou tudo (base + reforço - gasto > 0), o restante
 * passa para o plano seguinte; se ficou a negativo, não transita nada.
 */
const transitadaPorMes = computed(() => {
  const cronologicos = [...(lista.value ?? [])].sort(
    (a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano),
  )

  const transitadas: Record<string, Sobras> = {}
  let anterior: Sobras = { Necessidade: 0, Lazer: 0, Poupanca: 0 }

  for (const plano of cronologicos) {
    transitadas[plano.mes_ano] = { ...anterior }

    const perc = percentagensPorMes.value[plano.mes_ano]
    if (!perc) {
      // Plano sem percentagens interrompe a cadeia (nada transita).
      anterior = { Necessidade: 0, Lazer: 0, Poupanca: 0 }
      continue
    }

    const rendimento = rendimentoPorMes.value[plano.mes_ano] ?? 0
    const gastos = gastoPorMesTipo.value[plano.mes_ano] ?? {}

    const baseN = Math.round(perc.percentagem_necessidade * rendimento)
    const baseL = Math.round(perc.percentagem_lazer * rendimento)
    const baseP = Math.round(perc.percentagem_poupanca * rendimento)

    anterior = {
      Necessidade: Math.max(0, baseN + (perc.reforco_necessidade ?? 0) + anterior.Necessidade - (gastos.Necessidade ?? 0)),
      Lazer: Math.max(0, baseL + (perc.reforco_lazer ?? 0) + anterior.Lazer - (gastos.Lazer ?? 0)),
      Poupanca: Math.max(0, baseP + (perc.reforco_poupanca ?? 0) + anterior.Poupanca - (gastos.Poupanca ?? 0)),
    }
  }

  return transitadas
})

/** As três categorias de um plano com orçado, gasto, restante e progresso. */
function categoriasDoPlano(plano: Plano) {
  const perc = percentagensPorMes.value[plano.mes_ano]
  if (!perc) return null

  const rendimento = rendimentoPorMes.value[plano.mes_ano] ?? 0
  const gastos = gastoPorMesTipo.value[plano.mes_ano] ?? {}
  const transitada = transitadaPorMes.value[plano.mes_ano] ?? { Necessidade: 0, Lazer: 0, Poupanca: 0 }

  const categorias = [
    { rotulo: 'Necessidades', classe: 'badge--necessidade', tipo: 'Necessidade', percentagem: perc.percentagem_necessidade, reforco: perc.reforco_necessidade ?? 0, transitada: transitada.Necessidade },
    { rotulo: 'Lazer', classe: 'badge--lazer', tipo: 'Lazer', percentagem: perc.percentagem_lazer, reforco: perc.reforco_lazer ?? 0, transitada: transitada.Lazer },
    { rotulo: 'Poupança', classe: 'badge--poupanca', tipo: 'Poupanca', percentagem: perc.percentagem_poupanca, reforco: perc.reforco_poupanca ?? 0, transitada: transitada.Poupanca },
  ]

  return categorias.map((categoria) => {
    const base = Math.round(categoria.percentagem * rendimento)
    const gasto = gastos[categoria.tipo] ?? 0
    const orcado = base + categoria.reforco + categoria.transitada
    const total = orcado - gasto
    return {
      ...categoria,
      valor: base,
      gasto,
      total,
      progresso: orcado > 0 ? Math.max(0, Math.min(100, (total / orcado) * 100)) : 0,
    }
  })
}

async function editarPercentagens(mesAno: string) {
  await navigateTo(`/planos/inserir?mes=${mesAno}`)
}

async function apagar(mesAno: string) {
  const plano = (lista.value ?? []).find((item) => item.mes_ano === mesAno)
  if (plano && plano.estado !== 'Ativo') {
    erro.value = 'Só o plano Ativo pode ser apagado.'
    return
  }
  if (!(await confirmar(`Apagar o plano de ${nomeDoMes(mesAno)} e tudo o que depende dele?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.remover(mesAno)
    await refresh()
    sucesso.value = 'Plano apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Planos registados</h2>
      <NuxtLink class="btn btn--pequeno btn--primario" to="/planos/inserir">Novo plano</NuxtLink>
    </div>

    <ul v-if="lista?.length" class="lista">
      <li v-for="plano in planosPaginados" :key="plano.mes_ano" class="item" style="align-items: flex-start">
        <div class="item__principal" style="flex: 1 1 14rem">
          <span>
            <strong>{{ nomeDoMes(plano.mes_ano) }}</strong>
            <small class="fraco"> · {{ plano.moeda }} ({{ plano.sigla_da_moeda }})</small>
          </span>
        </div>

        <span class="badge" :class="CLASSE_ESTADO[plano.estado]">{{ plano.estado }}</span>

        <div
          v-if="categoriasDoPlano(plano)"
          class="grelha grelha--pct"
          style="flex-basis: 100%; margin-top: 0.5rem"
        >
          <div v-for="categoria in categoriasDoPlano(plano)" :key="categoria.rotulo" class="pct">
            <div class="pct__topo">
              <span class="badge" :class="categoria.classe">{{ categoria.rotulo }}</span>
              <span class="pct__percentagem">{{ formatarPercentagem(categoria.percentagem) }}</span>
            </div>
            <div class="pct__barra" aria-hidden="true">
              <span :style="{ width: `${categoria.progresso}%` }" />
            </div>
            <span class="pct__valor">
              {{ formatarDinheiro(categoria.valor, plano.sigla_da_moeda) }}
            </span>
            <hr class="pct__traco" />
            <div class="pct__gasto">
              <span class="pct__gasto-rotulo">Gasto</span>
              <span class="pct__gasto-valor">
                {{ formatarDinheiro(categoria.gasto, plano.sigla_da_moeda) }}
              </span>
            </div>
            <hr class="pct__traco" />
            <div class="pct__reforco">
              <span class="pct__reforco-rotulo">Reforço</span>
              <span class="pct__reforco-valor">
                {{ formatarDinheiro(categoria.reforco, plano.sigla_da_moeda) }}
              </span>
            </div>
            <template v-if="categoria.transitada > 0">
              <hr class="pct__traco" />
              <div class="pct__reforco">
                <span class="pct__reforco-rotulo">Transitada</span>
                <span class="pct__reforco-valor">
                  {{ formatarDinheiro(categoria.transitada, plano.sigla_da_moeda) }}
                </span>
              </div>
            </template>
            <hr class="pct__traco" />
            <div class="pct__total">
              <span class="pct__total-rotulo">Total</span>
              <span
                class="pct__total-valor"
                :class="{ 'pct__valor--erro': categoria.total < 0 }"
              >
                {{ formatarDinheiro(categoria.total, plano.sigla_da_moeda) }}
              </span>
            </div>
          </div>
        </div>
        <small v-else class="fraco" style="flex-basis: 100%; margin-top: 0.25rem">
          Sem percentagens definidas.
        </small>

        <div class="acoes" style="flex-basis: 100%; justify-content: center">
          <button
            class="btn btn--pequeno"
            :disabled="plano.estado !== 'Ativo'"
            :title="plano.estado !== 'Ativo' ? 'Só o plano Ativo pode ser alterado' : ''"
            @click="editarPercentagens(plano.mes_ano)"
          >
            Editar percentagens
          </button>
          <button
            class="btn btn--pequeno btn--perigo"
            :disabled="plano.estado !== 'Ativo'"
            :title="plano.estado !== 'Ativo' ? 'Só o plano Ativo pode ser apagado' : ''"
            @click="apagar(plano.mes_ano)"
          >
            Apagar
          </button>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      Ainda não há planos.
      <NuxtLink to="/planos/inserir">Cria o primeiro plano</NuxtLink>.
    </p>

    <div v-if="totalPlanos > 0" class="paginacao">
      <div class="paginacao__por-pagina">
        <label for="por-pagina">Planos por página</label>
        <select id="por-pagina" v-model.number="porPagina">
          <option v-for="opcao in OPCOES_POR_PAGINA" :key="opcao.valor" :value="opcao.valor">
            {{ opcao.rotulo }}
          </option>
        </select>
      </div>

      <div v-if="porPagina > 0" class="paginacao__nav">
        <button class="btn btn--pequeno" :disabled="pagina <= 1" @click="pagina = pagina - 1">
          ‹ Anterior
        </button>
        <span class="paginacao__info">Página {{ pagina }} de {{ totalPaginas }}</span>
        <button
          class="btn btn--pequeno"
          :disabled="pagina >= totalPaginas"
          @click="pagina = pagina + 1"
        >
          Seguinte ›
        </button>
      </div>
    </div>
  </section>
</template>
