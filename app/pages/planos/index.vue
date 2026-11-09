<script setup lang="ts">
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { calcularPlanos, transferenciasPoupancaPorMes, type TipoCategoria } from '~/utils/plano'

const { t } = useI18n()

const planos = useRecursos<Plano>('planos')

const { data: lista, refresh, pending } = useDados<Plano>('planos')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: listaRendimentos } = useDados<Rendimento>('rendimentos')
const { data: listaGastos } = useDados<Gasto>('gastos')
const { data: listaContas } = useDados<Conta>('contas')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')

const erro = ref('')
const sucesso = ref('')

// --- Paginação --------------------------------------------------------------
/** 0 = "Todos" (sem paginação). */
const porPagina = ref(0)
const pagina = ref(1)

const OPCOES_POR_PAGINA = computed(() => [
  { rotulo: t('comum.todos'), valor: 0 },
  { rotulo: '1', valor: 1 },
  { rotulo: '2', valor: 2 },
  { rotulo: '5', valor: 5 },
  { rotulo: '10', valor: 10 },
])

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

/** Orçamento de cada plano (rendimento registado + transferido do plano anterior). */
const resumos = computed(() =>
  calcularPlanos(
    lista.value ?? [],
    listaPercentagens.value ?? [],
    listaRendimentos.value ?? [],
    listaGastos.value ?? [],
    transferenciasPoupancaPorMes(listaMovimentos.value ?? [], listaContas.value ?? []),
  ),
)

const ROTULO_CATEGORIA = computed<Record<TipoCategoria, string>>(() => ({
  Necessidade: t('comum.necessidades'),
  Lazer: t('comum.lazer'),
  Poupanca: t('comum.poupanca'),
}))

const CLASSE_CATEGORIA: Record<TipoCategoria, string> = {
  Necessidade: 'badge--necessidade',
  Lazer: 'badge--lazer',
  Poupanca: 'badge--poupanca',
}

/** As três categorias de um plano com orçado, gasto, restante e progresso. */
function categoriasDoPlano(plano: Plano) {
  const resumo = resumos.value[plano.mes_ano]
  if (!resumo?.categorias.length) return null
  return resumo.categorias.map((c) => ({
    rotulo: ROTULO_CATEGORIA.value[c.tipo],
    classe: CLASSE_CATEGORIA[c.tipo],
    tipo: c.tipo,
    percentagem: c.percentagem,
    reforco: c.reforco,
    valor: c.base,
    gasto: c.gasto,
    transferido: c.transferido,
    total: c.restante,
    progresso: c.progresso,
  }))
}

function transferidoDoPlano(plano: Plano): number {
  return resumos.value[plano.mes_ano]?.rendimentoTransferido ?? 0
}

async function editarPercentagens(mesAno: string) {
  await navigateTo(`/planos/inserir?mes=${mesAno}`)
}

async function apagar(mesAno: string) {
  const plano = (lista.value ?? []).find((item) => item.mes_ano === mesAno)
  if (plano && plano.estado !== 'Ativo') {
    erro.value = t('planos.erroSoAtivoApagar')
    return
  }
  if (!(await confirmar(t('planos.confirmarApagar', { mes: nomeDoMes(mesAno) })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.remover(mesAno)
    await refresh()
    sucesso.value = t('planos.apagado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('planos.registados') }}</h2>
      <NuxtLink class="btn btn--pequeno btn--primario" to="/planos/inserir">{{ t('planos.novo') }}</NuxtLink>
    </div>

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="lista?.length" class="lista">
      <li v-for="plano in planosPaginados" :key="plano.mes_ano" class="item" style="align-items: flex-start">
        <div class="item__principal" style="flex: 1 1 14rem">
          <span>
            <strong>{{ nomeDoMes(plano.mes_ano) }}</strong>
            <small class="fraco"> · {{ plano.moeda }} ({{ plano.sigla_da_moeda }})</small>
          </span>
        </div>

        <span class="badge" :class="CLASSE_ESTADO[plano.estado]">{{ plano.estado }}</span>

        <small v-if="transferidoDoPlano(plano) > 0" style="flex-basis: 100%; margin-top: 0.4rem">
          ↪ {{ t('planos.rendimentoTransferido') }}:
          <strong>{{ formatarDinheiro(transferidoDoPlano(plano), plano.sigla_da_moeda) }}</strong>
          <span class="fraco"> · {{ t('planos.rendimentoTransferidoNota') }}</span>
        </small>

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
              <span class="pct__gasto-rotulo">{{ t('comum.gasto') }}</span>
              <span class="pct__gasto-valor">
                {{ formatarDinheiro(categoria.gasto, plano.sigla_da_moeda) }}
              </span>
            </div>
            <!-- A Poupança não é reforçada à mão: a linha Reforço fica escondida. -->
            <hr v-if="categoria.tipo !== 'Poupanca'" class="pct__traco" />
            <div v-if="categoria.tipo !== 'Poupanca'" class="pct__reforco">
              <span class="pct__reforco-rotulo">{{ t('comum.reforco') }}</span>
              <span class="pct__reforco-valor">
                {{ formatarDinheiro(categoria.reforco, plano.sigla_da_moeda) }}
              </span>
            </div>
            <template v-if="categoria.tipo === 'Poupanca'">
              <hr class="pct__traco" />
              <div class="pct__reforco" data-testid="poupanca-transferido">
                <span class="pct__reforco-rotulo">{{ t('planos.transferido') }}</span>
                <span class="pct__reforco-valor">
                  {{ formatarDinheiro(categoria.transferido, plano.sigla_da_moeda) }}
                </span>
              </div>
            </template>
            <hr class="pct__traco" />
            <div class="pct__total">
              <span class="pct__total-rotulo">{{ t('comum.total') }}</span>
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
          {{ t('planos.semPercentagens') }}
        </small>

        <div class="acoes" style="flex-basis: 100%; justify-content: center">
          <button
            class="btn btn--pequeno"
            :disabled="plano.estado !== 'Ativo'"
            :title="plano.estado !== 'Ativo' ? t('planos.erroSoAtivoAlterar') : ''"
            @click="editarPercentagens(plano.mes_ano)"
          >
            {{ t('planos.editarPercentagens') }}
          </button>
          <button
            class="btn btn--pequeno"
            :disabled="plano.estado !== 'Ativo'"
            :title="plano.estado !== 'Ativo' ? t('planos.erroSoAtivoAlterar') : ''"
            @click="navigateTo('/planos/reforcar')"
          >
            {{ t('comum.reforcar') }}
          </button>
          <button class="btn btn--pequeno" @click="navigateTo('/planos/analise')">
            {{ t('comum.analise') }}
          </button>
          <button
            class="btn btn--pequeno btn--perigo"
            :disabled="plano.estado !== 'Ativo'"
            :title="plano.estado !== 'Ativo' ? t('planos.erroSoAtivoApagar') : ''"
            @click="apagar(plano.mes_ano)"
          >
            {{ t('comum.apagar') }}
          </button>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      {{ t('planos.semPlanos') }}
      <NuxtLink to="/planos/inserir">{{ t('planos.criaPrimeiro') }}</NuxtLink>.
    </p>

    <div v-if="totalPlanos > 0" class="paginacao">
      <div class="paginacao__por-pagina">
        <label for="por-pagina">{{ t('planos.porPagina') }}</label>
        <select id="por-pagina" v-model.number="porPagina">
          <option v-for="opcao in OPCOES_POR_PAGINA" :key="opcao.valor" :value="opcao.valor">
            {{ opcao.rotulo }}
          </option>
        </select>
      </div>

      <div v-if="porPagina > 0" class="paginacao__nav">
        <button class="btn btn--pequeno" :disabled="pagina <= 1" @click="pagina = pagina - 1">
          ‹ {{ t('comum.anterior') }}
        </button>
        <span class="paginacao__info">{{ t('planos.paginacao', { pagina, total: totalPaginas }) }}</span>
        <button
          class="btn btn--pequeno"
          :disabled="pagina >= totalPaginas"
          @click="pagina = pagina + 1"
        >
          {{ t('comum.seguinte') }} ›
        </button>
      </div>
    </div>
  </section>
</template>
