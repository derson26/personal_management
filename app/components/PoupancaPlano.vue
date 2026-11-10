<script setup lang="ts">
/**
 * Linhas da Poupança no cartão do plano: «Antes» (fotografia da poupança total
 * quando o plano foi criado, fixa), «Depois» (situação atual, reativa) e a
 * «Variação» com seta (verde a subir, vermelha a descer).
 */
import type { Conta, Plano } from '~/types/dominio'
import { resumoPoupancaPlano, setaVariacao } from '~/utils/poupanca-plano'

const props = defineProps<{ plano: Plano; contas: Conta[] }>()
const { t } = useI18n()

const resumo = computed(() => resumoPoupancaPlano(props.plano, props.contas))

/** «AAAA-MM-DD HH:MM:SS» → «DD/MM/AAAA». */
function dataCurta(valor: string | null): string {
  return valor ? formatarData(valor.slice(0, 10)) : '—'
}

const classeVariacao = computed(() => {
  const v = resumo.value.variacao ?? 0
  if (v > 0) return 'pct__valor--ok'
  if (v < 0) return 'pct__valor--erro'
  return 'fraco'
})
</script>

<template>
  <hr class="pct__traco" />
  <div class="pct__gasto" data-testid="poupanca-antes">
    <span class="pct__gasto-rotulo">{{ t('planos.antes') }} · {{ dataCurta(resumo.antesEm) }}</span>
    <span class="pct__gasto-valor">
      {{ resumo.antes === null ? '—' : formatarDinheiro(resumo.antes, plano.sigla_da_moeda) }}
    </span>
  </div>
  <hr class="pct__traco" />
  <div class="pct__reforco" data-testid="poupanca-depois">
    <span class="pct__reforco-rotulo">{{ t('planos.depois') }} · {{ dataCurta(resumo.depoisEm) }}</span>
    <span class="pct__reforco-valor">
      {{ formatarDinheiro(resumo.depois, plano.sigla_da_moeda) }}
    </span>
  </div>
  <hr class="pct__traco" />
  <div class="pct__total" data-testid="poupanca-variacao">
    <span class="pct__total-rotulo">{{ t('planos.variacao') }}</span>
    <span v-if="resumo.variacao !== null" class="pct__total-valor" :class="classeVariacao">
      {{ setaVariacao(resumo.variacao) }} {{ formatarDinheiro(resumo.variacao, plano.sigla_da_moeda) }}
    </span>
    <span v-else class="pct__total-valor fraco">—</span>
  </div>
</template>

