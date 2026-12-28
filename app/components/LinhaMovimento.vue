<script setup lang="ts">
/**
 * Linha por baixo da descrição de um gasto ou rendimento: tipo (slot), subtipo (gastos) ·
 * plano · conta · extra (IBAN ou data).
 *
 * Se couber fica numa só linha. Se não couber, ocupa a largura do card em duas linhas
 * alinhadas às margens: tipo | plano e, por baixo, conta | extra (a posição no card está
 * em `main.css`, `.item__principal:has(> .movimento--quebrado)`).
 *
 * Com subtipo, a primeira linha é tipo | subtipo ao centro | plano; se o subtipo for
 * comprido e não couber, vai para a direita, com o plano por baixo dele.
 */
const props = defineProps<{ tipo: string; subtipo?: string; plano: string; conta: string; extra?: string | null }>()

const raiz = ref<HTMLElement | null>(null)
useQuebraLinha(raiz, 'movimento--quebrado', () => [props.tipo, props.subtipo, props.plano, props.conta, props.extra])

// Depois da de cima: numa só linha, este elemento não tem caixa e nunca «transborda».
const cimo = ref<HTMLElement | null>(null)
useQuebraLinha(cimo, 'movimento__linha--subtipo-longo', () => [props.tipo, props.subtipo, props.plano])
</script>

<template>
  <small ref="raiz" class="movimento" data-testid="linha-movimento">
    <span ref="cimo" class="movimento__linha">
      <span class="movimento__parte" data-testid="movimento-tipo"><slot>{{ tipo }}</slot></span>
      <span v-if="subtipo" class="movimento__parte movimento__subtipo" data-testid="movimento-subtipo">{{ subtipo }}</span>
      <span class="movimento__parte movimento__ponto" data-testid="movimento-plano">{{ plano }}</span>
    </span>
    <span class="movimento__linha">
      <span class="movimento__parte movimento__ponto" data-testid="movimento-conta">{{ conta }}</span>
      <span v-if="extra" class="movimento__parte movimento__ponto" data-testid="movimento-extra">{{ extra }}</span>
    </span>
  </small>
</template>

<style scoped>
.movimento {
  flex-wrap: nowrap;
  white-space: nowrap;
}

.movimento__linha {
  display: contents;
}

.movimento__parte {
  flex-shrink: 0;
}

.movimento:not(.movimento--quebrado) .movimento__ponto::before {
  content: '· ';
}

.movimento--quebrado {
  flex-direction: column;
  align-items: stretch;
  white-space: normal;
}

/* Lado a lado sempre: se não couberem, a da esquerda continua na linha de baixo. */
.movimento--quebrado .movimento__linha {
  display: flex;
  align-items: baseline;
  gap: var(--espaco-3);
}

.movimento--quebrado .movimento__parte:first-child {
  flex: 1 1 0;
  min-width: 4.5rem;
}

.movimento--quebrado .movimento__parte + .movimento__parte {
  flex: 0 1 auto;
  min-width: 0;
  text-align: right;
}

/* Tipo | subtipo ao centro do card (ou entre os dois, se não chegar) | plano. */
.movimento--quebrado .movimento__linha:has(> .movimento__subtipo) {
  display: grid;
  grid-template-columns: minmax(max-content, 1fr) max-content minmax(max-content, 1fr);
  column-gap: var(--espaco-2);
  white-space: nowrap;
}

/* Subtipo comprido: à direita do tipo, com o plano por baixo. */
.movimento--quebrado .movimento__linha--subtipo-longo:has(> .movimento__subtipo) {
  grid-template-columns: auto 1fr;
  row-gap: var(--espaco-1);
  white-space: normal;
}

.movimento__linha--subtipo-longo > .movimento__ponto {
  grid-column: 1 / -1;
}
</style>
