<script setup lang="ts">
import type { Conta } from '~/types/dominio'

const contas = useRecursos<Conta>('contas')
const { data: lista, refresh } = await useFetch<Conta[]>('/api/recursos/contas')

const erro = ref('')
const sucesso = ref('')

const totalPorMoeda = computed(() => {
  const totais: Record<string, number> = {}
  for (const conta of lista.value ?? []) {
    totais[conta.sigla_da_moeda] = (totais[conta.sigla_da_moeda] ?? 0) + conta.valor
  }
  return totais
})

async function apagar(conta: Conta) {
  if (!(await confirmar(`Apagar a conta “${conta.nome}”?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await contas.remover(conta.id_conta)
    await refresh()
    sucesso.value = 'Conta apagada.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section v-if="Object.keys(totalPorMoeda).length" class="cartao">
    <div class="grelha">
      <div v-for="(total, sigla) in totalPorMoeda" :key="sigla" class="indicador">
        <span class="indicador__rotulo">Total {{ sigla }}</span>
        <span class="indicador__valor">{{ formatarDinheiro(total, sigla) }}</span>
      </div>
    </div>
  </section>

  <section class="cartao">
    <div class="cartao__topo">
      <h2>As minhas contas</h2>
      <NuxtLink class="btn btn--pequeno btn--primario" to="/contas/inserir">Nova conta</NuxtLink>
    </div>

    <ul v-if="lista?.length" class="lista">
      <li v-for="conta in lista" :key="conta.id_conta" class="item">
        <span class="item__principal">
          <span>{{ conta.nome }}</span>
          <small>{{ conta.tipo_de_conta }} · {{ conta.iban_id }} · {{ conta.moeda }}</small>
        </span>
        <span class="item__valor">{{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}</span>
        <div class="acoes">
          <NuxtLink class="btn btn--pequeno" :to="`/contas/inserir?id=${conta.id_conta}`">
            Editar
          </NuxtLink>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(conta)">Apagar</button>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      Sem contas criadas. <NuxtLink to="/contas/inserir">Cria a primeira conta</NuxtLink>.
    </p>
  </section>
</template>
