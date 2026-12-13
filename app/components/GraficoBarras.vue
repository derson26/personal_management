<script setup lang="ts">
/**
 * Gráfico de barras horizontais (o mesmo do PDF, `barras` em `pdf-painel.ts`):
 * um grupo por linha (rótulo à esquerda) com uma ou mais barras, cada uma com o
 * texto do valor ao lado. A escala é a maior barra; os valores negativos ficam a 0.
 * Horizontal de propósito: no telemóvel os rótulos e os valores cabem sempre.
 */
import type { GrupoGraficoBarras } from '~/utils/relatorio-financeiro'

const props = defineProps<{
  grupos: GrupoGraficoBarras[]
  legenda?: { nome: string; cor: string }[]
  rotulo: string
  testid?: string
}>()

const maximo = computed(() => Math.max(1, ...props.grupos.flatMap((g) => g.barras.map((b) => Math.max(0, b.valor)))))
const largura = (valor: number) => `${(Math.max(0, valor) / maximo.value) * 100}%`
</script>

<template>
  <figure class="grafico-barras" role="img" :aria-label="rotulo" :data-testid="testid">
    <ul v-if="legenda?.length" class="grafico-legenda">
      <li v-for="l in legenda" :key="l.nome">
        <span class="grafico-legenda__cor" :style="{ background: l.cor }" />{{ l.nome }}
      </li>
    </ul>
    <div
      v-for="g in grupos"
      :key="g.chave"
      class="grafico-barras__grupo"
      :class="{ 'grafico-barras__grupo--destaque': g.destaque }"
      :data-testid="testid ? `${testid}-${g.chave}` : undefined"
    >
      <span class="grafico-barras__rotulo">{{ g.rotulo }}</span>
      <div class="grafico-barras__barras">
        <div v-for="(b, i) in g.barras" :key="i" class="grafico-barras__linha">
          <span class="grafico-barras__trilho">
            <span class="grafico-barras__barra" :style="{ width: largura(b.valor), background: b.cor }" />
          </span>
          <span class="grafico-barras__valor">{{ b.texto }}</span>
        </div>
      </div>
    </div>
  </figure>
</template>
