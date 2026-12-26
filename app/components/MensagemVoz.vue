<script setup lang="ts">
import { formatarDuracao } from '~/utils/mensagens'

/** Leitor de uma mensagem de voz. Só toca uma de cada vez. */
const props = defineProps<{ id: number; duracaoMs: number }>()
const { t } = useI18n()

/** Mensagem que está a tocar, em toda a app. */
const aTocar = useState<number | null>('pm.mensagens.a-tocar', () => null)
const som = ref<HTMLAudioElement | null>(null)
const tocando = ref(false)
const decorridoMs = ref(0)
const falhou = ref(false)
// A duração vem do servidor: o ficheiro gravado no Chrome não a traz.
const pct = computed(() => Math.min((decorridoMs.value / props.duracaoMs) * 100, 100))

watch(aTocar, (id) => {
  if (id !== props.id) som.value?.pause()
})

async function alternar() {
  const el = som.value
  if (!el) return
  if (tocando.value) {
    el.pause()
    return
  }
  // Depois de falhar (ex.: sem rede), volta a pedir o som.
  if (falhou.value) el.load()
  falhou.value = false
  aTocar.value = props.id
  try {
    await el.play()
  } catch (e) {
    // Interrompida por uma pausa: não é uma falha.
    if ((e as DOMException)?.name !== 'AbortError') falhou.value = true
  }
}

function acabou() {
  tocando.value = false
  decorridoMs.value = 0
  if (som.value) som.value.currentTime = 0
}

onBeforeUnmount(() => som.value?.pause())
</script>

<template>
  <div class="voz" data-testid="mensagem-voz" :data-tocando="tocando ? '1' : undefined">
    <button
      class="voz__botao"
      type="button"
      :aria-label="t(tocando ? 'mensagens.vozPausa' : 'mensagens.vozOuvir')"
      data-testid="voz-ouvir"
      @click="alternar"
    >
      <Icone :nome="tocando ? 'pausa' : 'tocar'" />
    </button>
    <span class="voz__barra" aria-hidden="true"><span :style="{ width: `${pct}%` }" /></span>
    <span class="voz__tempo">{{ formatarDuracao(tocando || decorridoMs ? decorridoMs : duracaoMs) }}</span>
    <audio
      ref="som"
      :src="`/api/mensagens/audio/${id}`"
      preload="none"
      @play="tocando = true"
      @pause="tocando = false"
      @ended="acabou"
      @timeupdate="decorridoMs = (som?.currentTime ?? 0) * 1000"
    />
  </div>
  <small v-if="falhou" role="alert" data-testid="voz-falhou">{{ t('mensagens.vozFalhou') }}</small>
</template>

<style scoped>
.voz {
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
  width: 13rem;
  max-width: 100%;
}

.voz__botao {
  display: inline-flex;
  flex-shrink: 0;
  padding: var(--espaco-2);
  border: 1px solid currentColor;
  border-radius: 50%;
  background: none;
  color: inherit;
  font-size: var(--letra-base);
  cursor: pointer;
}

.voz__barra {
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.25);
  overflow: hidden;
}

.voz__barra span {
  display: block;
  height: 100%;
  background: currentColor;
}

.voz__tempo {
  font-size: var(--letra-xs);
  font-variant-numeric: tabular-nums;
}
</style>
