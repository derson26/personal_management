<script setup lang="ts">
/**
 * Secção da Poupança no cartão do plano (`CategoriasPlano`): «Poupança atual», a percentagem e o valor do plano; por baixo, a base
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
  <div class="pct__topo" data-testid="poupanca-atual">
    <span class="pct__nome">
      <span class="badge badge--poupanca">{{ t('planos.poupancaAtual') }}</span>
      <span class="pct__percentagem">{{ formatarPercentagem(percentagem) }}</span>
    </span>
    <strong class="pct__valor" data-testid="poupanca-plano-valor">{{ dinheiro(valor) }}</strong>
  </div>

  <!-- Base do cálculo: percentagem × (rendimentos registados + transferido). -->
  <div class="pct__nota">
    <span data-testid="poupanca-base">
      {{ t('planos.poupancaBase', {
        pct: formatarPercentagem(percentagem),
        total: dinheiro(rendimentoRegistado + rendimentoTransferido),
      }) }}
      <template v-if="rendimentoTransferido > 0">
        ({{ t('planos.poupancaBaseTransferido', {
          registado: dinheiro(rendimentoRegistado),
          transferido: dinheiro(rendimentoTransferido),
        }) }})
      </template>
    </span>
    <span class="pct__legenda">{{ t('painel.plano') }}</span>
  </div>

  <div class="poupanca__contas">
    <div class="poupanca__linha" data-testid="poupanca-atual-contas">
      <span class="poupanca__rotulo">{{ t('planos.poupancaAtualContas') }}</span>
      <span class="poupanca__valor">{{ dinheiro(composicao.poupanca) }}</span>
    </div>
    <div class="poupanca__linha" data-testid="poupanca-atual-investimento">
      <span class="poupanca__rotulo">{{ t('planos.poupancaAtualInvestimento') }}</span>
      <span class="poupanca__valor">{{ dinheiro(composicao.investimento) }}</span>
    </div>
    <!-- Total: Contas Poupança + Poupança Investimento. -->
    <div class="poupanca__linha poupanca__linha--total" data-testid="poupanca-atual-total">
      <span>{{ t('planos.poupancaAtualTotal') }}</span>
      <span class="poupanca__valor">{{ dinheiro(composicao.total) }}</span>
    </div>
  </div>
</template>

<style scoped>
.poupanca__contas {
  margin-top: var(--espaco-1);
  font-size: var(--letra-sm);
}

.poupanca__linha {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 var(--espaco-2);
}

.poupanca__linha--total {
  font-weight: 700;
}

.poupanca__rotulo {
  color: var(--texto-fraco);
}

.poupanca__valor {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* Desktop: o mesmo afastamento entre linhas das outras categorias (`CategoriasPlano`). */
@media (min-width: 768px) {
  .poupanca__contas {
    display: grid;
    gap: var(--espaco-2);
    margin-top: 0;
  }
}
</style>
