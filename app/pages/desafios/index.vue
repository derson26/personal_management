<script setup lang="ts">
import type { DepositoDesafio, Desafio } from '~/types/dominio'

const desafios = useRecursos<Desafio>('desafios')
const depositos = useRecursos<DepositoDesafio>('depositos-desafio')

const { data: lista, refresh } = await useFetch<Desafio[]>('/api/recursos/desafios')
const { data: listaDepositos, refresh: refreshDepositos } = await useFetch<DepositoDesafio[]>(
  '/api/recursos/depositos-desafio',
)

const erro = ref('')
const sucesso = ref('')

const depositosPorDesafio = computed(() => {
  const mapa: Record<number, DepositoDesafio[]> = {}
  for (const deposito of listaDepositos.value ?? []) {
    mapa[deposito.id_desafio] = [...(mapa[deposito.id_desafio] ?? []), deposito]
  }
  return mapa
})

const totaisPendentes = computed(() => {
  const mapa: Record<number, number> = {}
  for (const deposito of listaDepositos.value ?? []) {
    if (!deposito.realizado) {
      mapa[deposito.id_desafio] = (mapa[deposito.id_desafio] ?? 0) + deposito.valor_a_depositar
    }
  }
  return mapa
})

const totaisRealizados = computed(() => {
  const mapa: Record<number, number> = {}
  for (const deposito of listaDepositos.value ?? []) {
    if (deposito.realizado) {
      mapa[deposito.id_desafio] = (mapa[deposito.id_desafio] ?? 0) + deposito.valor_a_depositar
    }
  }
  return mapa
})

function progresso(desafio: Desafio): number {
  if (!desafio.objetivo_final) return 0
  return Math.min(100, Math.round((desafio.saldo_acumulado / desafio.objetivo_final) * 100))
}

function mesesDisponiveis(alvo: {
  mes_inicio: number
  ano_inicio: number
  mes_fim: number
  ano_fim: number
}): number {
  return mesesEntre(alvo.mes_inicio, alvo.ano_inicio, alvo.mes_fim, alvo.ano_fim)
}

async function apagar(desafio: Desafio) {
  if (!(await confirmar('Apagar este desafio e os depósitos planeados?'))) return
  erro.value = ''
  sucesso.value = ''
  try {
    for (const deposito of depositosPorDesafio.value[desafio.id_desafio] ?? []) {
      await depositos.remover(deposito.id_deposito_plano_desafio)
    }
    await desafios.remover(desafio.id_desafio)
    await Promise.all([refresh(), refreshDepositos()])
    sucesso.value = 'Desafio apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagarDeposito(deposito: DepositoDesafio) {
  erro.value = ''
  sucesso.value = ''
  try {
    await depositos.remover(deposito.id_deposito_plano_desafio)
    await Promise.all([refresh(), refreshDepositos()])
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function marcarRealizado(deposito: DepositoDesafio) {
  erro.value = ''
  sucesso.value = ''
  try {
    await depositos.atualizar(deposito.id_deposito_plano_desafio, { realizado: 1 })
    await Promise.all([refresh(), refreshDepositos()])
    sucesso.value = 'Depósito marcado como realizado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function desfazerRealizado(deposito: DepositoDesafio) {
  erro.value = ''
  sucesso.value = ''
  try {
    await depositos.atualizar(deposito.id_deposito_plano_desafio, { realizado: 0 })
    await Promise.all([refresh(), refreshDepositos()])
    sucesso.value = 'Depósito reposto como pendente.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section v-for="desafio in lista" :key="desafio.id_desafio" class="cartao">
    <div class="cartao__topo">
      <h2>Objetivo {{ formatarDinheiro(desafio.objetivo_final, MOEDA_PADRAO) }}</h2>
      <span class="badge">{{ progresso(desafio) }}%</span>
    </div>

    <span class="progresso"><span :style="{ width: `${progresso(desafio)}%` }" /></span>

    <div class="grelha" style="margin-top: 0.75rem">
      <div class="indicador">
        <span class="indicador__rotulo">Saldo acumulado</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.saldo_acumulado, MOEDA_PADRAO) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Capital inicial</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.capital_inicial, MOEDA_PADRAO) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Esforço mensal</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(desafio.esforco_mensal, MOEDA_PADRAO) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Prazo</span>
        <span class="indicador__valor">
          {{ MESES[desafio.mes_inicio - 1] }} {{ desafio.ano_inicio }} →
          {{ MESES[desafio.mes_fim - 1] }} {{ desafio.ano_fim }}
        </span>
        <small class="fraco">{{ mesesDisponiveis(desafio) }} meses</small>
      </div>
    </div>

    <h3 style="margin-top: 1rem">Plano de depósitos</h3>
    <ul v-if="depositosPorDesafio[desafio.id_desafio]?.length" class="lista">
      <li
        v-for="deposito in depositosPorDesafio[desafio.id_desafio]"
        :key="deposito.id_deposito_plano_desafio"
        class="item"
      >
        <span class="item__principal">
          <span>
            {{ deposito.mes_ano_pretacao ? nomeDoMes(deposito.mes_ano_pretacao) : 'sem mês' }}
            <span class="badge" :class="deposito.realizado ? 'badge--ativo' : 'badge--anterior'">
              {{ deposito.realizado ? '✓ realizado' : 'pendente' }}
            </span>
          </span>
        </span>
        <span class="item__valor">
          {{ formatarDinheiro(deposito.valor_a_depositar, MOEDA_PADRAO) }}
        </span>
        <div class="acoes">
          <button
            v-if="!deposito.realizado"
            class="btn btn--pequeno"
            @click="marcarRealizado(deposito)"
          >
            Realizar
          </button>
          <button v-else class="btn btn--pequeno" @click="desfazerRealizado(deposito)">
            Desfazer
          </button>
          <button class="btn btn--pequeno btn--perigo" @click="apagarDeposito(deposito)">
            Remover
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="vazio">Sem depósitos planeados.</p>

    <p v-if="totaisPendentes[desafio.id_desafio]" class="fraco">
      Total pendente:
      {{ formatarDinheiro(totaisPendentes[desafio.id_desafio], MOEDA_PADRAO) }}
    </p>
    <p v-if="totaisRealizados[desafio.id_desafio]" class="fraco">
      Total realizado:
      {{ formatarDinheiro(totaisRealizados[desafio.id_desafio], MOEDA_PADRAO) }}
    </p>

    <div class="acoes" style="margin-top: 0.75rem">
      <NuxtLink class="btn btn--pequeno" :to="`/desafios/inserir?id=${desafio.id_desafio}`">
        Editar
      </NuxtLink>
      <NuxtLink
        class="btn btn--pequeno"
        :to="`/desafios/inserir?id=${desafio.id_desafio}&deposito=1`"
      >
        Planear depósito
      </NuxtLink>
      <button class="btn btn--pequeno btn--perigo" @click="apagar(desafio)">Apagar</button>
    </div>
  </section>

  <p v-if="!lista?.length" class="cartao vazio">
    Ainda sem desafios.
    <NuxtLink to="/desafios/inserir">Cria o primeiro desafio</NuxtLink>
    (ex.: fundo de emergência, entrada para casa).
  </p>
</template>
