<script setup lang="ts">
import type { Conta, Plano, Rendimento } from '~/types/dominio'

const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: planos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: contas } = await useFetch<Conta[]>('/api/recursos/contas')

const filtroMes = ref('')
const filtroConta = ref('')
const filtroTipo = ref('')

const { data: lista, refresh } = await useFetch<Rendimento[]>('/api/recursos/rendimentos', {
  query: {
    mes_ano: filtroMes,
    id_conta: filtroConta,
    tipo_de_rendimento: filtroTipo,
  },
})

const erro = ref('')
const sucesso = ref('')

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

const total = computed(() => (lista.value ?? []).reduce((soma, item) => soma + item.valor, 0))
const sigla = computed(() => contas.value?.[0]?.sigla_da_moeda ?? MOEDA_PADRAO)

async function apagar(rendimento: Rendimento) {
  if (!(await confirmar(`Apagar o rendimento “${rendimento.descricao}”?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await rendimentos.remover(rendimento.id_rendimento)
    await refresh()
    sucesso.value = 'Rendimento apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Rendimentos registados</h2>
      <span class="item__valor item__valor--credito">
        Total: {{ formatarDinheiro(total, sigla) }}
      </span>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="filtro-rend-mes">Filtrar por mês</label>
        <select id="filtro-rend-mes" v-model="filtroMes">
          <option value="">Todos</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-rend-conta">Filtrar por conta</label>
        <select id="filtro-rend-conta" v-model="filtroConta">
          <option value="">Todas</option>
          <option v-for="conta in contas" :key="conta.id_conta" :value="conta.id_conta">
            {{ conta.nome }}
          </option>
        </select>
      </div>
    </div>

    <div class="campo">
      <label for="filtro-rend-tipo">Filtrar por tipo</label>
      <select id="filtro-rend-tipo" v-model="filtroTipo">
        <option value="">Todos</option>
        <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>

    <ul v-if="lista?.length" class="lista">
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
            :to="`/rendimentos/inserir?id=${rendimento.id_rendimento}`"
          >
            Editar
          </NuxtLink>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(rendimento)">Apagar</button>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      Sem rendimentos para estes filtros.
      <NuxtLink to="/rendimentos/inserir">Inserir rendimento</NuxtLink>.
    </p>
  </section>
</template>
