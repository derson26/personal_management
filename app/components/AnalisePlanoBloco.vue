<script setup lang="ts">
/**
 * Um bloco vertical da análise dos planos: título e uma linha por valor
 * (rótulo à esquerda, valor à direita). Um valor que não caiba ao lado do
 * rótulo passa inteiro para a linha de baixo, encostado à direita.
 */
defineProps<{
  bloco: {
    titulo: string
    valores: { chave: string; rotulo: string; valor: number | null; destaque?: boolean }[]
  }
  formatar: (valor: number | null) => string
  total?: boolean
}>()
</script>

<template>
  <article class="bloco" :class="{ 'bloco--total': total }">
    <h3 class="bloco__titulo">{{ bloco.titulo }}</h3>
    <dl class="bloco__lista">
      <div
        v-for="v in bloco.valores"
        :key="v.chave"
        class="bloco__linha"
        :class="{ 'bloco__linha--destaque': v.destaque }"
        :data-testid="`analise-${v.chave}`"
      >
        <dt class="bloco__rotulo">{{ v.rotulo }}</dt>
        <dd
          class="bloco__valor"
          :class="{ 'bloco__valor--negativo': v.valor !== null && v.valor < 0 }"
        >
          {{ formatar(v.valor) }}
        </dd>
      </div>
    </dl>
  </article>
</template>

<style scoped>
.bloco {
  border: 1px solid var(--borda);
  border-radius: 14px;
  background: var(--fundo-3);
  padding: 0.6rem 0.75rem;
  min-width: 0;
}

.bloco--total {
  border-color: var(--primaria);
}

.bloco__titulo {
  font-size: 1rem;
  margin: 0 0 0.4rem;
}

.bloco__lista {
  margin: 0;
}

.bloco__linha {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 0.5rem;
  padding: 0.3rem 0;
  border-top: 1px solid var(--borda);
}

.bloco__linha:first-child {
  border-top: 0;
}

.bloco__rotulo {
  color: var(--texto-fraco);
  font-size: 0.85rem;
}

.bloco__valor {
  margin: 0 0 0 auto;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-align: right;
}

.bloco__linha--destaque .bloco__rotulo {
  color: var(--texto);
  font-weight: 600;
}

.bloco__linha--destaque .bloco__valor {
  font-weight: 700;
}

.bloco__valor--negativo {
  color: var(--erro);
}
</style>
