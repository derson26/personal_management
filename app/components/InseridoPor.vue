<script setup lang="ts">
/**
 * Rodapé «Inserido por: Ana · 16/11/2026 14:32» dos gastos, rendimentos e
 * transferências pendentes. Se não couber: «Inserido por:» | nome e, por baixo,
 * data | hora (`LinhaRodape`).
 */
const props = defineProps<{ nome: string; em?: string | null }>()

const { t } = useI18n()

const partes = computed(() => (props.em ? formatarDataHoraUtc(props.em).split(' ') : []))
</script>

<template>
  <LinhaRodape class="item__autor" :rotulo="t('comum.inseridoPor')" :nome="nome" :resto="em" data-testid="inserido-por">
    <template v-if="partes.length">
      <span class="fraco rodape__ponto" data-testid="inserido-em">{{ partes[0] }}</span>
      <span class="fraco rodape__direita" data-testid="inserido-hora">{{ partes[1] }}</span>
    </template>
  </LinhaRodape>
</template>
