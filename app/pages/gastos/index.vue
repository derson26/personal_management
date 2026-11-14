<script setup lang="ts">
import type { Conta, Gasto, Plano } from '~/types/dominio'

const { t } = useI18n()

const gastos = useRecursos<Gasto>('gastos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')

const filtroMes = ref('')
const filtroConta = ref('')
const filtroTipo = ref('')

const { data: lista, refresh, pending } = useDados<Gasto>('gastos', {
  mes_ano: filtroMes,
  id_conta: filtroConta,
  tipo_de_gasto: filtroTipo,
})

const erro = ref('')
const sucesso = ref('')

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
const daMoeda = computed(() => (lista.value ?? []).filter((x) => x.sigla_da_moeda === sigla.value))
const planosDaMoeda = computed(() => (planos.value ?? []).filter((p) => p.sigla_da_moeda === sigla.value))
const contasDaMoeda = computed(() => (contas.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value))
// Ao mudar de moeda, os filtros de mês e conta da outra moeda deixam de servir.
watch(sigla, () => {
  filtroMes.value = ''
  filtroConta.value = ''
})

async function apagar(gasto: Gasto) {
  if (!(await confirmar(t('gastos.confirmarApagar', { descricao: gasto.descricao })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await gastos.remover(gasto.id_gasto)
    await refresh()
    sucesso.value = t('gastos.apagado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('gastos.movimentos') }}</h2>
      <div class="acoes">
        <button class="btn btn--pequeno" @click="navigateTo('/gastos/analise')">
          {{ t('comum.analise') }}
        </button>
        <NuxtLink class="btn btn--pequeno btn--primario" to="/gastos/inserir">
          {{ t('gastos.inserirGasto') }}
        </NuxtLink>
      </div>
      <span class="item__valor item__valor--debito">
        {{ t('comum.total') }}: {{ formatarDinheiro(total, sigla) }}
      </span>
    </div>

    <SeletorMoeda />

    <div class="linha">
      <div class="campo">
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
            <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }}
            </option>
          </optgroup>
        </select>
      </div>
    </div>

    <div class="campo">
      <label for="filtro-tipo">{{ t('gastos.filtrarTipo') }}</label>
      <select id="filtro-tipo" v-model="filtroTipo">
        <option value="">{{ t('comum.todos') }}</option>
        <option v-for="tipo in TIPOS_DE_GASTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="daMoeda.length" class="lista">
      <li v-for="gasto in daMoeda" :key="gasto.id_gasto" class="item">
        <span class="item__principal">
          <span>{{ gasto.descricao }}</span>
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
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      {{ t('gastos.semGastos') }} <NuxtLink to="/gastos/inserir">{{ t('gastos.inserirGasto') }}</NuxtLink>.
    </p>
  </section>
</template>
