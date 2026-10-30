<script setup lang="ts">
import jsQR from 'jsqr'

const emit = defineEmits<{
  (e: 'detetado', texto: string): void
  (e: 'fechar'): void
}>()

const { t } = useI18n()

const videoEl = ref<HTMLVideoElement | null>(null)
const erro = ref('')
const aLer = ref(false)

let stream: MediaStream | null = null
let raf = 0
let canvas: HTMLCanvasElement | null = null

async function iniciar() {
  erro.value = ''
  if (!navigator.mediaDevices?.getUserMedia) {
    erro.value = t('conexao.erroCamera')
    return
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
    if (!videoEl.value) return
    videoEl.value.srcObject = stream
    await videoEl.value.play()
    aLer.value = true
    ler()
  } catch {
    erro.value = t('conexao.erroCamera')
  }
}

function ler() {
  if (!videoEl.value) return
  const video = videoEl.value
  canvas = canvas ?? document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })

  const passo = () => {
    if (!aLer.value || !ctx || !video) return
    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      canvas!.width = video.videoWidth
      canvas!.height = video.videoHeight
      ctx.drawImage(video, 0, 0, canvas!.width, canvas!.height)
      const img = ctx.getImageData(0, 0, canvas!.width, canvas!.height)
      const codigo = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
      if (codigo?.data) {
        parar()
        emit('detetado', codigo.data)
        return
      }
    }
    raf = requestAnimationFrame(passo)
  }
  raf = requestAnimationFrame(passo)
}

function parar() {
  aLer.value = false
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
}

function fechar() {
  parar()
  emit('fechar')
}

onMounted(iniciar)
onUnmounted(parar)
</script>

<template>
  <div class="modal-fundo" @click.self="fechar">
    <div class="modal">
      <h2>{{ t('conexao.lerQr') }}</h2>
      <p v-if="erro" class="aviso aviso--erro">{{ erro }}</p>
      <video v-show="!erro" ref="videoEl" class="leitor-qr__video" playsinline muted></video>
      <div class="acoes">
        <button class="btn" type="button" @click="fechar">{{ t('comum.cancelar') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.leitor-qr__video {
  display: block;
  width: 100%;
  max-width: 20rem;
  margin: 0 auto;
  border-radius: 12px;
  background: #000;
  aspect-ratio: 1;
  object-fit: cover;
}
</style>
