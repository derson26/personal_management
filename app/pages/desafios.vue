<script setup lang="ts">
import { ehContaPoupancaOuInvestimento } from '~/utils/dominio'
import type { Conta, Desafio, Plano, ValorBasePorMoeda } from '~/types/dominio'

const { t } = useI18n()

useHead({ title: computed(() => `${t('desafios.titulo')} — Personal Management`) })

const { data: contas } = useDados<Conta>('contas')
const temPoupancas = computed(() => (contas.value ?? []).some(ehContaPoupancaOuInvestimento))

const { data: lista } = useDados<Desafio>('desafios')
const { moedas } = useValorBase()

// Um desafio por moeda, com os dados isolados: mostra o da moeda escolhida. Se
// essa moeda ainda não tem poupanças, o desafio aparece com a poupança a 0 (nunca
// com a poupança de outra moeda).
const { sigla, siglas } = useMoedaAtiva()
const { data: planos } = useDados<Plano>('planos')
const { moedas: listaMoedas } = useMoedas()

function nomeDaMoeda(s: string): string {
  return (
    (planos.value ?? []).find((p) => p.sigla_da_moeda === s)?.moeda ??
    (contas.value ?? []).find((c) => c.sigla_da_moeda === s)?.moeda ??
    listaMoedas.value.find((m) => m.sigla === s)?.moeda ??
    s
  )
}

const moedasVisiveis = computed<ValorBasePorMoeda[]>(() => {
  // Com uma só moeda (sem seletor), mostra as poupanças que existirem.
  if (siglas.value.length <= 1) return moedas.value
  const grupo = moedas.value.find((g) => g.sigla_da_moeda === sigla.value)
  return [
    grupo ?? {
      moeda: nomeDaMoeda(sigla.value),
      sigla_da_moeda: sigla.value,
      poupanca: 0,
      investimento: 0,
      liquido: 0,
      valor_base: 0,
      contas: [],
    },
  ]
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
