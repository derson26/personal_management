<script setup lang="ts">
/**
 * Gráfico circular (donut) com o total ao centro e a legenda (cor, nome, valor e
 * %) ao lado — o mesmo do PDF (`circular` em `pdf-painel.ts`). As fatias a 0 (ou
 * negativas) não aparecem.
 */
const props = defineProps<{
  fatias: { chave: string; nome: string; cor: string; valor: number; texto: string }[]
  centro?: { valor: string; rotulo: string }
  rotulo: string
  testid?: string
}>()

const RAIO = 15.9155 // perímetro 100: o dasharray fica em percentagem
const visiveis = computed(() => props.fatias.filter((f) => f.valor > 0))
const total = computed(() => visiveis.value.reduce((s, f) => s + f.valor, 0))
const arcos = computed(() => {
  let inicio = 0
  return visiveis.value.map((f) => {
    const pct = (f.valor / total.value) * 100
    const arco = { ...f, pct, inicio }
    inicio += pct
    return arco
  })
})
</script>

<template>
  <figure class="grafico-circular" role="img" :aria-label="rotulo" :data-testid="testid">
    <div class="grafico-circular__anel">
      <svg viewBox="0 0 42 42" aria-hidden="true">
        <circle class="grafico-circular__fundo" cx="21" cy="21" :r="RAIO" />
        <circle
          v-for="a in arcos"
          :key="a.chave"
          class="grafico-circular__fatia"
          cx="21"
          cy="21"
          :r="RAIO"
          :stroke="a.cor"
          :stroke-dasharray="`${a.pct} ${100 - a.pct}`"
          :stroke-dashoffset="25 - a.inicio"
        />
      </svg>
      <div v-if="centro" class="grafico-circular__centro">
        <strong>{{ centro.valor }}</strong>
        <small>{{ centro.rotulo }}</small>
      </div>
    </div>
    <ul class="grafico-legenda grafico-legenda--lista">
      <li v-for="f in visiveis" :key="f.chave" :data-testid="testid ? `${testid}-${f.chave}` : undefined">
        <span class="grafico-legenda__cor" :style="{ background: f.cor }" />
        <span class="grafico-legenda__nome">{{ f.nome }}</span>
        <strong class="grafico-legenda__valor">{{ f.texto }}</strong>
      </li>
    </ul>
  </figure>
</template>

<style scoped>
.grafico-circular {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--espaco-4) var(--espaco-5);
}

.grafico-circular__anel {
  position: relative;
  width: 9.5rem;
  height: 9.5rem;
  flex: none;
  margin: 0 auto;
}

.grafico-circular__anel svg {
  width: 100%;
  height: 100%;
}

.grafico-circular__fundo,
.grafico-circular__fatia {
  fill: none;
  stroke-width: 6;
}

.grafico-circular__fundo {
  stroke: var(--fundo-3);
}

.grafico-circular__centro {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  text-align: center;
  padding: var(--espaco-5);
}

.grafico-circular__centro strong {
  font-size: var(--letra-sm);
  overflow-wrap: anywhere;
}

.grafico-circular__centro small {
  font-size: var(--letra-xs);
  color: var(--texto-fraco);
}
</style>
