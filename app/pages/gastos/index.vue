<script setup lang="ts">
import type { Conta, Gasto, Plano } from '~/types/dominio'

const gastos = useRecursos<Gasto>('gastos')

const { data: planos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: contas } = await useFetch<Conta[]>('/api/recursos/contas')

const filtroMes = ref('')
const filtroConta = ref('')
const filtroTipo = ref('')

const { data: lista, refresh } = await useFetch<Gasto[]>('/api/recursos/gastos', {
  query: {
    mes_ano: filtroMes,
    id_conta: filtroConta,
    tipo_de_gasto: filtroTipo,
  },
})

const erro = ref('')
const sucesso = ref('')

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

const ibanDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta.iban_id]))
  return (id: number) => mapa.get(id) ?? '—'
})

const total = computed(() => (lista.value ?? []).reduce((soma, gasto) => soma + gasto.valor, 0))
const sigla = computed(() => contas.value?.[0]?.sigla_da_moeda ?? MOEDA_PADRAO)

async function apagar(gasto: Gasto) {
  if (!(await confirmar(`Apagar o gasto “${gasto.descricao}”? O valor volta para a conta.`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await gastos.remover(gasto.id_gasto)
    await refresh()
    sucesso.value = 'Gasto apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Movimentos</h2>
      <span class="item__valor item__valor--debito">
        Total: {{ formatarDinheiro(total, sigla) }}
      </span>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="filtro-mes">Filtrar por mês</label>
        <select id="filtro-mes" v-model="filtroMes">
          <option value="">Todos</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-conta">Filtrar por conta</label>
        <select id="filtro-conta" v-model="filtroConta">
          <option value="">Todas</option>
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
      <label for="filtro-tipo">Filtrar por tipo</label>
      <select id="filtro-tipo" v-model="filtroTipo">
        <option value="">Todos</option>
        <option v-for="tipo in TIPOS_DE_GASTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>

    <ul v-if="lista?.length" class="lista">
      <li v-for="gasto in lista" :key="gasto.id_gasto" class="item">
        <span class="item__principal">
          <span>{{ gasto.descricao }}</span>
          <small>
            <span class="badge" :class="CLASSE_TIPO_GASTO[gasto.tipo_de_gasto]">
              {{ gasto.tipo_de_gasto }}
            </span>
            {{ gasto.subtipo }} · {{ nomeDoMes(gasto.mes_ano) }} · {{ nomeDaConta(gasto.id_conta) }} · {{ ibanDaConta(gasto.id_conta) }}
          </small>
        </span>
        <span class="item__valor item__valor--debito">
          {{ formatarDinheiro(gasto.valor, gasto.sigla_da_moeda) }}
        </span>
        <div class="acoes">
          <NuxtLink class="btn btn--pequeno" :to="`/gastos/inserir?id=${gasto.id_gasto}`">
            Editar
          </NuxtLink>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(gasto)">Apagar</button>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      Sem gastos para estes filtros. <NuxtLink to="/gastos/inserir">Inserir gasto</NuxtLink>.
    </p>
  </section>
</template>
