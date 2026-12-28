<script setup lang="ts">
/**
 * Linha do rodapé de um card («Inserido por: Ana · …», «Creditado em: Ordem · …»).
 *
 * Se couber fica numa só linha. Se não couber, passa a duas linhas alinhadas às
 * margens: rótulo | nome e, por baixo, o conteúdo do slot (`.rodape__direita` encosta
 * à direita, `.rodape__inteiro` usa a linha toda; `.rodape__ponto` leva «·» antes, só numa linha).
 */
const props = defineProps<{ rotulo: string; nome: string; resto?: string | null }>()

const raiz = ref<HTMLElement | null>(null)
useQuebraLinha(raiz, 'rodape--quebrado', () => [props.rotulo, props.nome, props.resto])
</script>

<template>
  <div ref="raiz" class="rodape">
    <span class="fraco">{{ rotulo }}</span>
    <strong class="rodape__direita">{{ nome }}</strong>
    <slot />
  </div>
</template>

<style scoped>
.rodape {
  min-width: 0;
  flex-wrap: nowrap;
  white-space: nowrap;
}

.rodape > *,
.rodape > :slotted(*) {
  flex-shrink: 0;
}

.rodape:not(.rodape--quebrado) > :slotted(.rodape__ponto)::before {
  content: '· ';
}

.rodape--quebrado {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--espaco-1) var(--espaco-3);
}

.rodape--quebrado > .rodape__direita,
.rodape--quebrado > :slotted(.rodape__direita) {
  grid-column: 2;
  text-align: right;
  white-space: normal;
}

/* Textos compridos (IBAN): a linha de baixo toda. */
.rodape--quebrado > :slotted(.rodape__inteiro) {
  grid-column: 1 / -1;
}
</style>
