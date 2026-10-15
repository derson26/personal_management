<script setup lang="ts">
import type { PercentagensPlano, Plano } from '~/types/dominio'

const planos = useRecursos<Plano>('planos')

const { data: lista, refresh } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: listaPercentagens } = await useFetch<PercentagensPlano[]>('/api/recursos/percentagens-plano')

const erro = ref('')
const sucesso = ref('')

/** Últimas percentagens registadas por mês. */
const percentagensPorMes = computed(() => {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of listaPercentagens.value ?? []) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
})

/** Só um plano pode estar Ativo: os restantes passam a Anterior. */
async function desativarOutrosPlanos(mesAnoAtivo: string) {
  const outros = (lista.value ?? []).filter(
    (plano) => plano.mes_ano !== mesAnoAtivo && plano.estado === 'Ativo',
  )
  for (const plano of outros) {
    await planos.atualizar(plano.mes_ano, { estado: 'Anterior' })
  }
}

async function ativar(mesAno: string) {
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.atualizar(mesAno, { estado: 'Ativo' })
    await desativarOutrosPlanos(mesAno)
    await refresh()
    sucesso.value = `Plano de ${nomeDoMes(mesAno)} ativado.`
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function arquivar(mesAno: string) {
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.atualizar(mesAno, { estado: 'Arquivado' })
    await refresh()
    sucesso.value = `Plano de ${nomeDoMes(mesAno)} arquivado.`
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagar(mesAno: string) {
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
      <li v-for="plano in lista" :key="plano.mes_ano" class="item" style="align-items: flex-start">
        <div class="item__principal" style="flex: 1 1 14rem">
          <span>
            <strong>{{ nomeDoMes(plano.mes_ano) }}</strong>
            <small class="fraco"> · {{ plano.moeda }} ({{ plano.sigla_da_moeda }})</small>
          </span>

          <p v-if="percentagensPorMes[plano.mes_ano]" class="etiquetas" style="margin: 0.35rem 0 0">
            <span class="badge badge--necessidade">
              Necessidades
              {{ formatarPercentagem(percentagensPorMes[plano.mes_ano].percentagem_necessidade) }}
            </span>
            <span class="badge badge--lazer">
              Lazer {{ formatarPercentagem(percentagensPorMes[plano.mes_ano].percentagem_lazer) }}
            </span>
            <span class="badge badge--poupanca">
              Poupança {{ formatarPercentagem(percentagensPorMes[plano.mes_ano].percentagem_poupanca) }}
            </span>
          </p>
          <small v-else class="fraco">Sem percentagens definidas.</small>
        </div>

        <span class="badge" :class="CLASSE_ESTADO[plano.estado]">{{ plano.estado }}</span>

        <div class="acoes" style="flex-basis: 100%">
          <button
            v-if="plano.estado !== 'Ativo'"
            class="btn btn--pequeno"
            @click="ativar(plano.mes_ano)"
          >
            Ativar
          </button>
          <button
            v-if="plano.estado !== 'Arquivado'"
            class="btn btn--pequeno"
            @click="arquivar(plano.mes_ano)"
          >
            Arquivar
          </button>
          <NuxtLink class="btn btn--pequeno" :to="`/planos/inserir?mes=${plano.mes_ano}`">
            Editar percentagens
          </NuxtLink>
          <NuxtLink class="btn btn--pequeno" :to="`/planos/inserir?copiarDe=${plano.mes_ano}`">
            Reforçar
          </NuxtLink>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(plano.mes_ano)">
            Apagar
          </button>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      Ainda não há planos.
      <NuxtLink to="/planos/inserir">Cria o primeiro plano</NuxtLink>.
    </p>
  </section>
</template>
