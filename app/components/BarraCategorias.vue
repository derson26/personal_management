<script setup lang="ts">
/**
 * Barra horizontal empilhada com a repartição por categoria (Necessidade, Lazer e
 * Poupança, nas cores das categorias), por baixo dos indicadores da página
 * Rendimentos (repartição) e da página Gastos (gastos por categoria): dá a
 * proporção num relance, em vez de uma tabela (que fica na Análise e no PDF). As
 * partes a 0 não aparecem.
 */
const props = defineProps<{
  partes: { tipo: string; nome: string; cor: string; valor: number; percentagem: string }[]
  rotulo: string
  /** Prefixo dos `data-testid` (`<prefixo>` e `<prefixo>-<tipo>`). */
  prefixo?: string
}>()

const total = computed(() => props.partes.reduce((s, p) => s + Math.max(p.valor, 0), 0))
const visiveis = computed(() => props.partes.filter((p) => p.valor > 0))
</script>

<template>
  <div v-if="total > 0" class="barra-categorias" :data-testid="prefixo ?? 'rendimentos-barra'" role="img" :aria-label="`${rotulo}: ${visiveis.map((p) => `${p.nome} ${p.percentagem}`).join(', ')}`">
    <div class="barra-categorias__barra">
      <span
        v-for="p in visiveis"
        :key="p.tipo"
        class="barra-categorias__parte"
        :style="{ flexGrow: p.valor, background: p.cor }"
        :title="`${p.nome}: ${p.percentagem}`"
        :data-testid="`${prefixo ?? 'rendimentos-barra'}-${p.tipo}`"
      />
    </div>
    <ul class="barra-categorias__legenda">
      <li v-for="p in visiveis" :key="p.tipo">
        <span class="painel-marca" :style="{ '--cor-marca': p.cor }" />{{ p.nome }}
        <strong>{{ p.percentagem }}</strong>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.barra-categorias {
  background: var(--fundo-2);
  border: 1px solid var(--borda);
  border-radius: var(--raio);
  padding: 0.8rem 1rem;
}

.barra-categorias__barra {
  display: flex;
  gap: 2px;
  height: 0.75rem;
  border-radius: 999px;
  overflow: hidden;
}

.barra-categorias__parte {
  flex-basis: 0;
  min-width: 4px;
}

.barra-categorias__legenda {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1.25rem;
  margin: 0.6rem 0 0;
  padding: 0;
  list-style: none;
  font-size: var(--letra-xs);
  color: var(--texto-fraco);
}

.barra-categorias__legenda strong {
  margin-left: 0.3rem;
  color: var(--texto);
  font-variant-numeric: tabular-nums;
}
</style>
