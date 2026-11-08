<script setup lang="ts">
/**
 * Paginação de uma lista: escolher quantos itens por página (0 = todos) e
 * navegar entre páginas. A página é corrigida quando a lista encolhe.
 */
const props = withDefaults(
  defineProps<{ total: number; opcoes?: number[]; id: string }>(),
  { opcoes: () => [5, 10, 20] },
)
const pagina = defineModel<number>('pagina', { required: true })
const porPagina = defineModel<number>('porPagina', { required: true })

const { t } = useI18n()

const totalPaginas = computed(() =>
  porPagina.value > 0 ? Math.max(1, Math.ceil(props.total / porPagina.value)) : 1,
)

watch(porPagina, () => {
  pagina.value = 1
})
watch(totalPaginas, (total) => {
  if (pagina.value > total) pagina.value = total
})
</script>

<template>
  <div v-if="total > 0" class="paginacao" data-testid="paginacao">
    <div class="paginacao__por-pagina">
      <label :for="id">{{ t('comum.porPagina') }}</label>
      <select :id="id" v-model.number="porPagina">
        <option v-for="n in opcoes" :key="n" :value="n">{{ n }}</option>
        <option :value="0">{{ t('comum.todos') }}</option>
      </select>
    </div>

    <div v-if="porPagina > 0 && totalPaginas > 1" class="paginacao__nav">
      <button class="btn btn--pequeno" type="button" :disabled="pagina <= 1" @click="pagina = pagina - 1">
        ‹ {{ t('comum.anterior') }}
      </button>
      <span class="paginacao__info">{{ t('comum.paginacao', { pagina, total: totalPaginas }) }}</span>
      <button
        class="btn btn--pequeno"
        type="button"
        :disabled="pagina >= totalPaginas"
        @click="pagina = pagina + 1"
      >
        {{ t('comum.seguinte') }} ›
      </button>
    </div>
  </div>
</template>
