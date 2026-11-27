<script setup lang="ts">
/**
 * Cartão da Poupança do plano (ocupa a linha toda, por baixo de Necessidade e
 * Lazer): «Poupança atual», a percentagem e o valor do plano; por baixo, a base
 * do cálculo (percentagem × (rendimentos registados + transferido do plano
 * anterior)) e a poupança atual separada em contas Poupança e investimento,
 * com o total das duas.
 */
import type { Conta, Plano } from '~/types/dominio'
import { composicaoPoupanca } from '~/utils/poupanca-plano'

const props = defineProps<{
  plano: Plano
  contas: Conta[]
  /** Percentagem da Poupança no plano (0–1). */
  percentagem: number
  /** Valor da Poupança no plano (parte do rendimento total). */
  valor: number
  rendimentoRegistado: number
  rendimentoTransferido: number
}>()
const { t } = useI18n()

const sigla = computed(() => props.plano.sigla_da_moeda)
const composicao = computed(() => composicaoPoupanca(props.contas, sigla.value))
const dinheiro = (valor: number) => formatarDinheiro(valor, sigla.value)
</script>

<template>
  <!-- Cabeçalho como Necessidade e Lazer: rótulo à esquerda, percentagem à
       direita e, por baixo, o valor alinhado com a percentagem. -->
  <div data-testid="poupanca-atual">
    <div class="pct__topo">
      <span class="badge badge--poupanca">{{ t('planos.poupancaAtual') }}</span>
      <span class="pct__percentagem">{{ formatarPercentagem(percentagem) }}</span>
    </div>
    <span class="pct__valor" data-testid="poupanca-plano-valor">{{ dinheiro(valor) }}</span>
  </div>

  <!-- Base do cálculo: percentagem × (rendimentos registados + transferido). -->
  <div class="pct__base fraco" data-testid="poupanca-base">
    <span>
      {{ t('planos.poupancaBase', {
        pct: formatarPercentagem(percentagem),
        total: dinheiro(rendimentoRegistado + rendimentoTransferido),
      }) }}
    </span>
    <span class="pct__base-linha">
      <span>{{ t('planos.poupancaRendimentos') }}</span>
      <span class="pct__base-valor">{{ dinheiro(rendimentoRegistado) }}</span>
    </span>
    <span v-if="rendimentoTransferido > 0" class="pct__base-linha">
      <span>+ {{ t('planos.poupancaTransferido') }}</span>
      <span class="pct__base-valor">{{ dinheiro(rendimentoTransferido) }}</span>
    </span>
  </div>

  <hr class="pct__traco" />
  <div class="pct__gasto" data-testid="poupanca-atual-contas">
    <span class="pct__gasto-rotulo">{{ t('planos.poupancaAtualContas') }}</span>
    <span class="pct__gasto-valor">{{ dinheiro(composicao.poupanca) }}</span>
  </div>
  <hr class="pct__traco" />
  <div class="pct__gasto" data-testid="poupanca-atual-investimento">
    <span class="pct__gasto-rotulo">{{ t('planos.poupancaAtualInvestimento') }}</span>
    <span class="pct__gasto-valor">{{ dinheiro(composicao.investimento) }}</span>
  </div>
  <!-- Total: Contas Poupança + Poupança Investimento. -->
  <hr class="pct__traco" />
  <div class="pct__total" data-testid="poupanca-atual-total">
    <span class="pct__total-rotulo">{{ t('planos.poupancaAtualTotal') }}</span>
    <span class="pct__total-valor">{{ dinheiro(composicao.total) }}</span>
  </div>
</template>
