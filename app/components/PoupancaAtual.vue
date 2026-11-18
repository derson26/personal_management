<script setup lang="ts">
/**
 * Primeira secção do cartão da Poupança do plano: a poupança atual (total das
 * contas Poupança e de investimento, na moeda do plano), com a data da última
 * alteração e a separação entre contas Poupança e investimento. A segunda
 * secção (percentagem, valor do plano, Antes/Depois/Variação) fica por baixo.
 */
import type { Conta, Plano } from '~/types/dominio'
import { composicaoPoupanca, ultimaAlteracaoPoupanca } from '~/utils/poupanca-plano'

const props = defineProps<{ plano: Plano; contas: Conta[] }>()
const { t } = useI18n()

const composicao = computed(() => composicaoPoupanca(props.contas, props.plano.sigla_da_moeda))
const alteradoEm = computed(() => ultimaAlteracaoPoupanca(props.contas, props.plano.sigla_da_moeda))
</script>

<template>
  <section class="pct__secao pct__secao--atual" data-testid="poupanca-atual">
    <div class="pct__topo">
      <span class="pct__secao-titulo">{{ t('planos.poupancaAtual') }}</span>
      <small v-if="alteradoEm" class="fraco">{{ formatarData(alteradoEm.slice(0, 10)) }}</small>
    </div>
    <span class="pct__valor" data-testid="poupanca-atual-total">
      {{ formatarDinheiro(composicao.total, plano.sigla_da_moeda) }}
    </span>
    <hr class="pct__traco" />
    <div class="pct__gasto" data-testid="poupanca-atual-contas">
      <span class="pct__gasto-rotulo">{{ t('planos.poupancaAtualContas') }}</span>
      <span class="pct__gasto-valor">{{ formatarDinheiro(composicao.poupanca, plano.sigla_da_moeda) }}</span>
    </div>
    <hr class="pct__traco" />
    <div class="pct__gasto" data-testid="poupanca-atual-investimento">
      <span class="pct__gasto-rotulo">{{ t('planos.poupancaAtualInvestimento') }}</span>
      <span class="pct__gasto-valor">{{ formatarDinheiro(composicao.investimento, plano.sigla_da_moeda) }}</span>
    </div>
  </section>
</template>
