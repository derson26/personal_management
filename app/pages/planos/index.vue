<script setup lang="ts">
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, ReforcoPlano, Rendimento } from '~/types/dominio'
import { mesNoAno } from '~/utils/anos'
import { calcularPlanos, transferenciasPoupancaPorMes } from '~/utils/plano'

const { t } = useI18n()

const planos = useRecursos<Plano>('planos')

const { data: lista, refresh, pending } = useDados<Plano>('planos')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: listaRendimentos } = useDados<Rendimento>('rendimentos')
const { data: listaGastos } = useDados<Gasto>('gastos')
const { data: listaContas } = useDados<Conta>('contas')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')
const { data: listaReforcos } = useDados<ReforcoPlano>('reforcos-plano')

const erro = ref('')
const sucesso = ref('')

// Um plano por mês e por moeda: a lista mostra os planos da moeda escolhida.
const { sigla } = useMoedaAtiva()
const planosDaMoeda = computed(() => (lista.value ?? []).filter((p) => p.sigla_da_moeda === sigla.value))
// Com um ano escolhido, só os planos desse ano (partilhado com a Análise dos planos).
const ano = useAnoPlanos('planos')
const listaMoeda = computed(() => planosDaMoeda.value.filter((p) => mesNoAno(p.mes_ano, ano.value)))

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

const totalPlanos = computed(() => listaMoeda.value.length)

const totalPaginas = computed(() =>
  porPagina.value > 0 ? Math.max(1, Math.ceil(totalPlanos.value / porPagina.value)) : 1,
)

/** Planos da página atual (ou todos, quando `porPagina` é 0). */
const planosPaginados = computed(() => {
  const todos = listaMoeda.value
  if (porPagina.value <= 0) return todos
  const inicio = (pagina.value - 1) * porPagina.value
  return todos.slice(inicio, inicio + porPagina.value)
})

// Ao mudar o tamanho da página ou o ano, volta ao início.
watch([porPagina, ano], () => {
  pagina.value = 1
})

// A barra é fixa: muda-se de página a meio da lista, e a nova começa do princípio.
watch([porPagina, pagina], () => window.scrollTo({ top: 0 }), { flush: 'post' })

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

async function editarPercentagens(idPlano: string) {
  await navigateTo(`/planos/inserir?plano=${encodeURIComponent(idPlano)}`)
}

/** Motivo (texto) para o plano não se poder apagar, ou '' (só o Ativo e sem movimentos). */
function bloqueioApagar(plano: Plano): string {
  if (plano.estado !== 'Ativo') return t('planos.erroSoAtivoApagar')
  const temMovimentos = planoTemMovimentos(
    plano,
    listaGastos.value ?? [],
    listaRendimentos.value ?? [],
    listaPercentagens.value ?? [],
    listaReforcos.value ?? [],
  )
  return temMovimentos ? t('erros.planoComMovimentos') : ''
}

async function apagar(idPlano: string) {
  const plano = (lista.value ?? []).find((item) => item.id_plano === idPlano)
  if (plano && bloqueioApagar(plano)) {
    erro.value = bloqueioApagar(plano)
    return
  }
  const nome = plano ? `${nomeDoMes(plano.mes_ano)} (${plano.sigla_da_moeda})` : idPlano
  if (!(await confirmar(t('planos.confirmarApagar', { mes: nome })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.remover(idPlano)
    await refresh()
    sucesso.value = t('planos.apagado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section :class="{ 'com-paginacao-fixa': totalPlanos > 0 }">
    <div class="cartao__topo">
      <h2>{{ t('planos.registados') }}</h2>
      <NuxtLink class="btn btn--pequeno btn--primario" to="/planos/inserir">{{ t('planos.novo') }}</NuxtLink>
    </div>

    <SeletorMoeda />

    <SeletorAno v-if="planosDaMoeda.length" id="planos-ano" v-model="ano" class="filtro-ano" :meses="planosDaMoeda.map((p) => p.mes_ano)" />

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="listaMoeda.length" class="lista lista--planos">
      <li v-for="plano in planosPaginados" :key="plano.id_plano" data-testid="plano">
        <CartaoPlano :plano="plano" :resumo="resumos[plano.id_plano] ?? null" :contas="listaContas ?? []">
          <template #acoes>
            <!-- Só o plano Ativo se altera ou apaga; os outros só têm a Análise. -->
            <button
              v-if="plano.estado === 'Ativo'"
              class="btn btn--pequeno"
              @click="editarPercentagens(plano.id_plano)"
            >
              {{ t('planos.editarPercentagens') }}
            </button>
            <button
              v-if="plano.estado === 'Ativo'"
              class="btn btn--pequeno"
              @click="navigateTo(`/planos/reforcar?plano=${encodeURIComponent(plano.id_plano)}`)"
            >
              {{ t('comum.reforcar') }}
            </button>
            <button class="btn btn--pequeno" @click="navigateTo('/planos/analise')">
              {{ t('comum.analise') }}
            </button>
            <button
              v-if="plano.estado === 'Ativo'"
              class="btn btn--pequeno btn--perigo"
              data-testid="apagar-plano"
              :disabled="!!bloqueioApagar(plano)"
              :title="bloqueioApagar(plano)"
              @click="apagar(plano.id_plano)"
            >
              {{ t('comum.apagar') }}
            </button>
            <small
              v-if="plano.estado === 'Ativo' && bloqueioApagar(plano)"
              class="fraco apagar-bloqueado"
              data-testid="apagar-plano-bloqueado"
            >
              {{ bloqueioApagar(plano) }}
            </small>
          </template>
        </CartaoPlano>
      </li>
    </ul>

    <p v-else class="vazio">
      {{ t('planos.semPlanos') }}
      <NuxtLink to="/planos/inserir">{{ t('planos.criaPrimeiro') }}</NuxtLink>.
    </p>

    <!-- Fixa no fundo do ecrã, para não ser preciso deslizar até ao fim da lista. -->
    <div v-if="totalPlanos > 0" class="paginacao paginacao--fixa" data-testid="planos-paginacao">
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

<style scoped>
/* Cada plano é um cartão próprio, com a mesma largura do cartão do Painel. */
.lista--planos {
  gap: var(--espaco-4);
}

/* Por baixo da barra superior, dos menus e dos modais; por cima da barra da chamada. */
.paginacao--fixa {
  position: fixed;
  right: 0;
  bottom: var(--altura-chamada, 0px);
  left: 0;
  z-index: 15;
  justify-content: center;
  gap: var(--espaco-2) var(--espaco-4);
  margin: 0;
  padding: var(--espaco-2) var(--espaco-4) calc(var(--espaco-2) + env(safe-area-inset-bottom, 0px));
  background: var(--fundo-2);
}

/* Espaço para o último plano não ficar tapado (no telemóvel a barra pode ter duas linhas). */
.com-paginacao-fixa {
  padding-bottom: calc(var(--espaco-6) + var(--espaco-5) + env(safe-area-inset-bottom, 0px));
}

.apagar-bloqueado {
  flex-basis: 100%;
  text-align: center;
}
</style>
