<script setup lang="ts">
/**
 * Indicador de carregamento das páginas: o anel com a percentagem ao centro.
 *
 * A leitura local não diz quanto falta, por isso, sem `progresso`, a
 * percentagem é estimada: avança depressa no início e abranda perto dos 95%
 * (nunca chega aos 100% sozinha; o componente desaparece quando os dados
 * chegam). Com `progresso` (0–100) mostra o valor real.
 */
const { t } = useI18n()

const props = defineProps<{ rotulo?: string; progresso?: number | null }>()

const estimado = ref(0)
let temporizador: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  temporizador = setInterval(() => {
    estimado.value += (95 - estimado.value) * 0.08
  }, 80)
})
onBeforeUnmount(() => {
  if (temporizador) clearInterval(temporizador)
})

const valor = computed(() => props.progresso ?? estimado.value)
</script>

<template>
  <div
    class="carregando"
    role="progressbar"
    aria-live="polite"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="Math.round(valor)"
    :aria-label="rotulo ?? t('comum.aCarregar')"
    data-testid="carregando"
  >
    <AnelProgresso :valor="valor" />
    <span>{{ rotulo ?? t('comum.aCarregar') }}</span>
  </div>
</template>
