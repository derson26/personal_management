<script setup lang="ts">
import { ehContaPoupancaOuInvestimento } from '~/utils/dominio'
import type { Conta, Desafio } from '~/types/dominio'

const { t } = useI18n()

useHead({ title: computed(() => `${t('desafios.titulo')} — Personal Management`) })

const { data: contas } = useDados<Conta>('contas')
const temPoupancas = computed(() => (contas.value ?? []).some(ehContaPoupancaOuInvestimento))

const { data: lista } = useDados<Desafio>('desafios')
const { moedas } = useValorBase()

// Um desafio por moeda: mostra o da moeda escolhida (o seletor aparece com mais de uma).
const { sigla } = useMoedaAtiva()
const moedasVisiveis = computed(() => {
  const escolhida = moedas.value.filter((grupo) => grupo.sigla_da_moeda === sigla.value)
  return escolhida.length ? escolhida : moedas.value
})

function desafioDe(sigla: string): Desafio | null {
  return (lista.value ?? []).find((desafio) => desafio.sigla_da_moeda === sigla) ?? null
}
</script>

<template>
  <section>
    <h1>{{ t('desafios.titulo') }}</h1>
    <p class="fraco">{{ t('desafios.descricao') }}</p>
    <p v-if="!temPoupancas" class="aviso aviso--info">
      {{ t('desafios.criarContaAntes') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarConta') }}</NuxtLink>.
    </p>
    <SeletorMoeda />
  </section>

  <SimuladorJuros
    v-for="grupo in moedasVisiveis"
    :key="grupo.sigla_da_moeda"
    :moeda="grupo.moeda"
    :sigla="grupo.sigla_da_moeda"
    :desafio="desafioDe(grupo.sigla_da_moeda)"
    :base="grupo.valor_base"
    :liquido="grupo.liquido"
    :contas="grupo.contas"
  />
</template>
