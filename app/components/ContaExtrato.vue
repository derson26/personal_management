<script setup lang="ts">
/**
 * Extrato de uma conta (`/contas`, botão Extrato): Novo movimento, filtros por
 * dia/mês/ano, os movimentos paginados (10 por página) e o menu «Ações» de cada
 * movimento (cartão ao centro). O menu aberto é controlado pela página, para
 * haver só um aberto de cada vez (também com os das contas). As transferências
 * pendentes da conta aparecem primeiro, com o mesmo filtro de datas (sem saldo).
 */
import type { Conta, Movimento, TransferenciaPendente } from '~/types/dominio'

const props = defineProps<{
  conta: Conta
  /** Movimentos desta conta, do mais recente para o mais antigo. */
  movimentos: Movimento[]
  /** Transferências pendentes em que esta conta é origem ou destino. */
  pendentes: TransferenciaPendente[]
  contas: Conta[]
  /** Movimentos que não se podem apagar (`calcularMovimentosProtegidos`). */
  protegidos: Set<number>
  /** Nome de uma conta pelo id (contraparte das transferências). */
  nomeDaConta: (id: number | null) => string | null
  /** Movimento com o menu «Ações» aberto. */
  menuAberto: number | null
}>()
const emit = defineEmits<{ alternarMenu: [id: number]; fecharMenu: []; apagar: [mov: Movimento]; mudou: [] }>()
const { t } = useI18n()

const filtroModo = ref<'todos' | 'dia' | 'mes' | 'ano'>('todos')
const filtroDia = ref('')
const filtroMes = ref('')
const filtroAno = ref('')

const OPCOES_FILTRO = computed(() => [
  { valor: 'todos' as const, rotulo: t('comum.todos') },
  { valor: 'dia' as const, rotulo: t('comum.dia') },
  { valor: 'mes' as const, rotulo: t('comum.mes') },
  { valor: 'ano' as const, rotulo: t('comum.ano') },
])

/** Linhas (movimentos ou pendentes) filtradas por dia/mês/ano. */
function filtrar<T extends { data: string }>(todos: T[]): T[] {
  const filtro = { todos: '', dia: filtroDia.value, mes: filtroMes.value, ano: filtroAno.value }[filtroModo.value]
  return filtro ? todos.filter((linha) => linha.data.startsWith(filtro)) : todos
}
const filtrados = computed(() => filtrar(props.movimentos))
const pendentesFiltrados = computed(() => filtrar(props.pendentes))

/** Anos com movimentos, para o filtro por ano. */
const anos = computed(() => [...new Set([...props.movimentos, ...props.pendentes].filter((m) => m.data).map((m) => m.data.slice(0, 4)))].sort().reverse())

const pagina = ref(1)
const porPagina = ref(10)
const paginados = computed(() => paginar(filtrados.value, pagina.value, porPagina.value))
watch([filtroModo, filtroDia, filtroMes, filtroAno], () => {
  pagina.value = 1
})

function limparFiltro() {
  filtroModo.value = 'todos'
  filtroDia.value = ''
  filtroMes.value = ''
  filtroAno.value = ''
}

const ehProtegido = (mov: Movimento) => props.protegidos.has(mov.id_movimento)

/** Link para ver/editar um movimento (ou a origem, se for gasto/rendimento). */
function linkMovimento(mov: Movimento): string {
  const min = ehProtegido(mov) ? `&min=${mov.valor}` : ''
  if (mov.origem === 'Gasto') return `/gastos/inserir?id=${mov.origem_id}`
  if (mov.origem === 'Rendimento') return `/rendimentos/inserir?id=${mov.origem_id}${min}`
  return `/contas/movimento-inserir?id=${mov.id_movimento}${min}`
}

/** Nome da conta contraparte de uma transferência (ou null). */
const nomeContraparte = (mov: Movimento) => props.nomeDaConta(mov.id_conta_contraparte)
</script>

<template>
  <div class="extrato">
    <div class="extrato__barra">
      <NuxtLink class="btn btn--pequeno btn--primario" :to="`/contas/movimento-inserir?id_conta=${conta.id_conta}`">
        {{ t('contas.novoMovimento') }}
      </NuxtLink>

      <div class="filtros">
        <button
          v-for="opcao in OPCOES_FILTRO"
          :key="opcao.valor"
          class="btn btn--pequeno"
          :class="{ 'filtros__item--ativo': filtroModo === opcao.valor }"
          @click="filtroModo = opcao.valor"
        >
          {{ opcao.rotulo }}
        </button>
      </div>
    </div>

    <div v-if="filtroModo !== 'todos'" class="extrato__filtro">
      <input v-if="filtroModo === 'dia'" v-model="filtroDia" type="date" />
      <MesAnoInput v-else-if="filtroModo === 'mes'" v-model="filtroMes" />
      <select v-else-if="filtroModo === 'ano'" v-model="filtroAno">
        <option value="" disabled>{{ t('contas.escolherAno') }}</option>
        <option v-for="ano in anos" :key="ano" :value="ano">{{ ano }}</option>
      </select>
      <button class="btn btn--pequeno" @click="limparFiltro">{{ t('comum.limpar') }}</button>
    </div>

    <TransferenciasPendentes
      v-if="pendentesFiltrados.length"
      class="extrato__pendentes"
      :pendentes="pendentesFiltrados"
      :contas="contas"
      :id-conta="conta.id_conta"
      @mudou="emit('mudou')"
    />

    <ul v-if="filtrados.length" class="lista">
      <li v-for="mov in paginados" :key="mov.id_movimento" class="item" data-testid="movimento">
        <span class="item__principal">
          <span>
            {{ mov.descricao || mov.tipo_operacao }}
            <span v-if="mov.origem" class="badge">{{ mov.origem }}</span>
          </span>
          <small>
            {{ mov.tipo_operacao }} · {{ formatarData(mov.data) }}
            <span
              v-if="formatarHoraUtc(mov.criado_em)"
              data-testid="movimento-hora"
              :title="t('contas.registadoEm', { quando: formatarDataHoraUtc(mov.criado_em) })"
            >{{ formatarHoraUtc(mov.criado_em) }}</span>
            <template v-if="nomeContraparte(mov)">
              · {{ mov.valor >= 0 ? t('contas.recebidoDe') : t('contas.enviadoPara') }}
              {{ nomeContraparte(mov) }}
            </template>
            · {{ t('comum.saldo') }}
            {{ formatarDinheiro(mov.saldo_apos, conta.sigla_da_moeda) }}
          </small>
        </span>
        <span class="item__valor" :class="mov.valor >= 0 ? 'item__valor--credito' : 'item__valor--debito'">
          {{ formatarDinheiro(mov.valor, conta.sigla_da_moeda) }}
        </span>
        <div class="acoes">
          <div class="menu-acoes">
            <button
              class="btn btn--pequeno"
              :class="{ 'filtros__item--ativo': menuAberto === mov.id_movimento }"
              @click="emit('alternarMenu', mov.id_movimento)"
            >
              {{ t('contas.acoes') }} ▾
            </button>
            <Teleport to="body">
              <div v-if="menuAberto === mov.id_movimento" class="menu-fundo" @click.self="emit('fecharMenu')">
                <div class="menu__lista" role="menu">
                  <div class="menu__cabecalho">
                    <span class="menu__titulo">
                      {{ mov.descricao || mov.tipo_operacao }}
                      <small>{{ conta.nome }} · {{ formatarData(mov.data) }} {{ formatarHoraUtc(mov.criado_em) }}</small>
                    </span>
                    <button class="menu__fechar" :aria-label="t('comum.fechar')" @click="emit('fecharMenu')"><Icone nome="fechar" /></button>
                  </div>
                  <NuxtLink :to="linkMovimento(mov)">{{ t('comum.ver') }}</NuxtLink>
                  <NuxtLink :to="linkMovimento(mov)">{{ t('comum.editar') }}</NuxtLink>
                  <button
                    class="menu__perigo"
                    :disabled="ehProtegido(mov)"
                    :title="ehProtegido(mov) ? t('contas.depositoProtegido') : ''"
                    @click="emit('apagar', mov)"
                  >
                    {{ t('comum.apagar') }}
                  </button>
                </div>
              </div>
            </Teleport>
          </div>
        </div>
      </li>
    </ul>
    <p v-else-if="!pendentesFiltrados.length" class="vazio">{{ t('contas.semMovimentos') }}</p>
    <Paginacao
      :id="`extrato-por-pagina-${conta.id_conta}`"
      v-model:pagina="pagina"
      v-model:por-pagina="porPagina"
      :total="filtrados.length"
    />
  </div>
</template>

<style scoped>
.extrato__pendentes {
  margin-bottom: var(--espaco-2);
}
</style>
