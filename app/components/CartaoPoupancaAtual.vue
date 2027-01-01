<script setup lang="ts">
/** Valor atual das poupanças e investimentos e o valor total líquido (Desafio e página Poupança). */
defineProps<{ base: number; liquido: number; sigla: string }>()
const { t } = useI18n()
</script>

<template>
  <div class="indicador indicador--desafio">
    <span class="indicador__rotulo">{{ t('desafios.valorAtual') }}</span>
    <span class="indicador__valor" data-testid="desafio-valor-atual">{{ formatarDinheiro(base, sigla) }}</span>
    <span class="indicador__rotulo" style="margin-top: 0.5rem">{{ t('desafios.valorLiquido') }}</span>
    <span class="indicador__valor" data-testid="desafio-liquido">{{ formatarDinheiro(liquido, sigla) }}</span>
    <small class="fraco">{{ t('desafios.valorLiquidoInfo') }}</small>
  </div>
</template>
