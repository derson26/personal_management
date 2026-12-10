<script setup lang="ts">
/**
 * Composição do valor de um cartão de indicador (Necessidades, Lazer e
 * Poupança dos rendimentos): uma linha por parte, «65% de 1 200,64 €» à
 * esquerda, o valor à direita e a origem por baixo, em pequeno. Até `MAX_VISIVEIS` partes fica sempre à vista;
 * com mais, recolhida num «Composição (n partes)» que se abre ao tocar.
 */
import type { ParteComposicao } from '~/utils/painel-contas'

const props = defineProps<{ partes: ParteComposicao[] }>()
const { t } = useI18n()
const MAX_VISIVEIS = 4
const recolhida = computed(() => props.partes.length > MAX_VISIVEIS)
</script>

<template>
  <component :is="recolhida ? 'details' : 'div'" class="composicao" data-testid="painel-indicador-composicao">
    <component :is="recolhida ? 'summary' : 'span'" class="composicao__titulo">
      {{ recolhida ? t('rendimentos.composicaoVer', { n: partes.length }) : t('rendimentos.composicao') }}
    </component>
    <ul class="composicao__lista">
      <li v-for="(p, i) in partes" :key="i" class="composicao__parte" data-testid="composicao-parte">
        <span class="composicao__calculo">
          <template v-if="p.percentagem">
            <b class="composicao__pct">{{ p.percentagem }}</b>&nbsp;{{ t('rendimentos.de') }}&nbsp;<span class="composicao__base">{{ p.base }}</span>
          </template>
          <template v-else>{{ p.origem }}</template>
        </span>
        <span class="composicao__valor" data-testid="composicao-valor">{{ p.valor }}</span>
        <span v-if="p.percentagem" class="composicao__origem">({{ p.origem }})</span>
      </li>
    </ul>
  </component>
</template>
