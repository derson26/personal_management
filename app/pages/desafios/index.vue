<script setup lang="ts">
import type { Desafio, ValorBasePorMoeda } from '~/types/dominio'

const desafios = useRecursos<Desafio>('desafios')

const { data: lista, refresh } = await useFetch<Desafio[]>('/api/recursos/desafios')
const { data: valorBase } = await useFetch<{ moedas: ValorBasePorMoeda[] }>('/api/valor-base')

const erro = ref('')
const sucesso = ref('')

function grupoDe(desafio: Desafio): ValorBasePorMoeda | undefined {
  return (valorBase.value?.moedas ?? []).find(
    (grupo) => grupo.sigla_da_moeda === desafio.sigla_da_moeda,
  )
}

function contasDe(desafio: Desafio) {
  return grupoDe(desafio)?.contas ?? []
}

/** Poupança atual (reativa), a evolução da poupança das contas. */
function poupancaAtual(desafio: Desafio): number {
  return grupoDe(desafio)?.valor_base ?? 0
}

/** Verde se o valor atual já atingiu/ultrapassou o objetivo, vermelho se está abaixo. */
function corComparacao(atual: number, fixo: number): string {
  return atual >= fixo ? 'var(--ok)' : 'var(--erro)'
}

async function apagar(desafio: Desafio) {
  if (!(await confirmar('Apagar esta simulação?'))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await desafios.remover(desafio.id_desafio)
    await refresh()
    sucesso.value = 'Simulação apagada.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section v-for="desafio in lista" :key="desafio.id_desafio" class="cartao">
    <h2>
      {{ formatarNumero(desafio.percentagem, 2) }}% até {{ formatarData(desafio.data_fim) }}
      <span class="badge">{{ desafio.sigla_da_moeda }}</span>
    </h2>

    <div class="grelha" style="margin-top: 0.75rem">
      <div class="indicador">
        <span class="indicador__rotulo">Poupança</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.valor_base, desafio.sigla_da_moeda) }}
        </span>
        <small
          class="fraco"
          :style="`color: ${corComparacao(poupancaAtual(desafio), desafio.valor_base)}`"
        >
          Atual: {{ formatarDinheiro(poupancaAtual(desafio), desafio.sigla_da_moeda) }}
        </small>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Duração</span>
        <span class="indicador__valor">{{ formatarDuracao(desafio.duracao) }}</span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Valor de retorno</span>
        <span class="indicador__valor indicador__valor--ok">
          {{ formatarDinheiro(desafio.valor_retorno, desafio.sigla_da_moeda) }}
        </span>
        <small class="fraco">Atual: {{ formatarDinheiro(0, desafio.sigla_da_moeda) }}</small>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Total no vencimento</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.total_vencimento, desafio.sigla_da_moeda) }}
        </span>
        <small
          class="fraco"
          :style="`color: ${corComparacao(poupancaAtual(desafio), desafio.total_vencimento)}`"
        >
          Atual: {{ formatarDinheiro(poupancaAtual(desafio), desafio.sigla_da_moeda) }}
        </small>
      </div>
    </div>

    <ul class="lista-base">
      <li v-for="conta in contasDe(desafio)" :key="conta.id_conta">
        {{ conta.nome }} {{ formatarDinheiro(conta.base, desafio.sigla_da_moeda) }}
      </li>
    </ul>

    <div class="acoes" style="margin-top: 1rem">
      <NuxtLink class="btn btn--primario" :to="`/desafios/inserir?id=${desafio.id_desafio}`">
        Editar
      </NuxtLink>
      <button class="btn btn--perigo" @click="apagar(desafio)">Apagar</button>
    </div>
  </section>

  <p v-if="!lista?.length" class="cartao vazio">
    Ainda sem simulações.
    <NuxtLink to="/desafios/inserir">Cria a primeira simulação</NuxtLink>.
  </p>
</template>
