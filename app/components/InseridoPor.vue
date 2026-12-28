<script setup lang="ts">
/**
 * Rodapé «Inserido por: Ana · 16/11/2026 14:32» de um gasto.
 *
 * Se couber fica numa só linha. Se não couber (nome comprido, telemóvel), passa a
 * duas linhas alinhadas às margens: «Inserido por:» | nome e, por baixo, data | hora.
 */
const props = defineProps<{ nome: string; em?: string | null }>()

const { t } = useI18n()

const raiz = ref<HTMLElement | null>(null)
const quebrado = ref(false)
/** Largura que o texto pede numa só linha. */
let larguraNatural = 0

const partes = computed(() => (props.em ? formatarDataHoraUtc(props.em).split(' ') : []))

function ajustar() {
  if (raiz.value) quebrado.value = larguraNatural > raiz.value.clientWidth
}

/** Mede o texto numa só linha (só ao montar e quando o texto ou a letra mudam). */
async function medir() {
  quebrado.value = false
  await nextTick()
  if (!raiz.value) return
  larguraNatural = raiz.value.scrollWidth
  ajustar()
}

let observador: ResizeObserver | undefined

onMounted(() => {
  void medir()
  if (document.fonts.status !== 'loaded') void document.fonts.ready.then(medir)
  observador = new ResizeObserver(ajustar)
  observador.observe(raiz.value!)
})
onBeforeUnmount(() => observador?.disconnect())
watch(() => [props.nome, props.em, t('comum.inseridoPor')], medir)
</script>

<template>
  <div ref="raiz" class="item__autor autor" :class="{ 'autor--quebrado': quebrado }" data-testid="inserido-por">
    <span class="fraco">{{ t('comum.inseridoPor') }}</span>
    <strong class="autor__direita">{{ nome }}</strong>
    <template v-if="partes.length">
      <span class="fraco" data-testid="inserido-em"><template v-if="!quebrado">· </template>{{ partes[0] }}</span>
      <span class="fraco autor__direita" data-testid="inserido-hora">{{ partes[1] }}</span>
    </template>
  </div>
</template>

<style scoped>
.autor {
  min-width: 0;
  flex-wrap: nowrap;
  white-space: nowrap;
}

.autor > * {
  flex-shrink: 0;
}

.autor--quebrado {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--espaco-1) var(--espaco-3);
}

.autor--quebrado .autor__direita {
  text-align: right;
  white-space: normal;
}
</style>
