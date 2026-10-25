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

/** Retorno ganho até agora = poupança atual - poupança inicial. */
function retornoAtual(desafio: Desafio): number {
  return poupancaAtual(desafio) - desafio.valor_base
}

/** Progresso da meta de retorno (0-100%), baseado no retorno atual vs alvo. */
function progressoMeta(desafio: Desafio): number {
  if (desafio.valor_retorno <= 0) return 0
  return Math.max(0, Math.min(100, (retornoAtual(desafio) / desafio.valor_retorno) * 100))
}

/** A meta de retorno já foi alcançada (retorno atual >= alvo). */
function metaAlcancada(desafio: Desafio): boolean {
  return desafio.valor_retorno > 0 && retornoAtual(desafio) >= desafio.valor_retorno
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
    <div class="cartao__topo">
      <h2>
        {{ formatarNumero(desafio.percentagem, 2) }}% até {{ formatarData(desafio.data_fim) }}
        <span class="badge">{{ desafio.sigla_da_moeda }}</span>
      </h2>

      <div
        class="desafio-progresso"
        :title="`${formatarNumero(progressoMeta(desafio), 0)}% da meta de retorno`"
      >
        <div class="progresso">
          <span :style="{ width: `${progressoMeta(desafio)}%` }" />
        </div>
        <span class="fraco">{{ formatarNumero(progressoMeta(desafio), 0) }}%</span>
        <span
          v-if="metaAlcancada(desafio)"
          class="fraco"
          style="color: var(--ok); font-weight: 600"
        >
          Meta alcançada
        </span>
      </div>
    </div>

    <div class="grelha" style="margin-top: 0.75rem">
      <div class="indicador indicador--desafio">
        <span class="indicador__rotulo">Poupança</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.valor_base, desafio.sigla_da_moeda) }}
        </span>
        <small class="fraco">
          Atual: {{ formatarDinheiro(poupancaAtual(desafio), desafio.sigla_da_moeda) }}
        </small>
      </div>
      <div class="indicador indicador--desafio">
        <span class="indicador__rotulo">Duração</span>
        <span class="indicador__valor">{{ formatarDuracao(desafio.duracao) }}</span>
      </div>
      <div class="indicador indicador--desafio">
        <span class="indicador__rotulo">Valor de retorno</span>
        <span class="indicador__valor indicador__valor--ok">
          {{ formatarDinheiro(desafio.valor_retorno, desafio.sigla_da_moeda) }}
        </span>
        <small class="fraco">
          Atual: {{ formatarDinheiro(retornoAtual(desafio), desafio.sigla_da_moeda) }}
        </small>
      </div>
      <div class="indicador indicador--desafio">
        <span class="indicador__rotulo">Total no vencimento</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.total_vencimento, desafio.sigla_da_moeda) }}
        </span>
        <small class="fraco">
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
