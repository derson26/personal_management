<script setup lang="ts">
/**
 * Cartão da chave de sincronização: mostra a chave (texto + QR code) ou o botão
 * para a gerar, e permite importar a chave de outro dispositivo (QR, colar ou
 * escrever). A validação e a gravação ficam na página (prop `importar`).
 */
import QRCode from 'qrcode'

const props = defineProps<{
  chave: string
  aGerar: boolean
  /** Valida e guarda a chave; devolve true em caso de sucesso. */
  importar: (texto: string) => Promise<boolean>
}>()

const emit = defineEmits<{
  gerar: []
  sucesso: [mensagem: string]
  erro: [mensagem: string]
}>()

const { t } = useI18n()

const chaveSyncInput = ref('')
const aGuardarChave = ref(false)
const aLerQr = ref(false)
const qrDataUrl = ref('')

// Gera o QR code da chave para o outro dispositivo ler com a câmara.
watch(
  () => props.chave,
  async (chave) => {
    if (!chave) {
      qrDataUrl.value = ''
      return
    }
    try {
      qrDataUrl.value = await QRCode.toDataURL(chave, { width: 280, margin: 1 })
    } catch {
      qrDataUrl.value = ''
    }
  },
  { immediate: true },
)

async function guardar() {
  aGuardarChave.value = true
  try {
    if (await props.importar(chaveSyncInput.value)) chaveSyncInput.value = ''
  } finally {
    aGuardarChave.value = false
  }
}

function copiarChave() {
  if (!props.chave) return
  navigator.clipboard.writeText(props.chave)
  emit('sucesso', t('conexao.chaveCopiada'))
}

/** Importa a chave lida por QR code (a câmara devolve o texto). */
async function lerQr(texto: string) {
  aLerQr.value = false
  await props.importar(texto)
}

/** Importa a chave diretamente do clipboard (útil entre dois computadores). */
async function colarChave() {
  try {
    const texto = await navigator.clipboard.readText()
    if (await props.importar(texto)) chaveSyncInput.value = ''
  } catch {
    emit('erro', t('conexao.erroClipboard'))
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ t('conexao.chaveSync') }}</h2>
    <p class="fraco">{{ t('conexao.chaveSyncDescricao') }}</p>

    <div v-if="chave" class="chave-sync">
      <img
        v-if="qrDataUrl"
        :src="qrDataUrl"
        class="chave-sync__qr"
        :alt="t('conexao.qrAlt')"
      />
      <div class="linha">
        <code class="codigo-conexao codigo-chave-sync">{{ chave }}</code>
        <button class="btn" type="button" @click="copiarChave">
          {{ t('conexao.copiar') }}
        </button>
      </div>
    </div>
    <button v-else class="btn" type="button" :disabled="aGerar" @click="emit('gerar')">
      {{ aGerar ? t('conexao.aGerar') : t('conexao.gerarChave') }}
    </button>

    <div class="campo" style="margin-top: 0.75rem">
      <div class="linha">
        <button class="btn" type="button" @click="aLerQr = true">
          📷 {{ t('conexao.lerQr') }}
        </button>
        <button class="btn" type="button" @click="colarChave">
          📋 {{ t('conexao.colar') }}
        </button>
      </div>
    </div>

    <div class="campo" style="margin-top: 0.75rem">
      <label for="conexao-chave">{{ t('conexao.chaveSyncOutro') }}</label>
      <div class="linha">
        <input
          id="conexao-chave"
          v-model="chaveSyncInput"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :placeholder="t('conexao.placeholderChaveSync')"
        />
        <button
          class="btn"
          type="button"
          :disabled="!chaveSyncInput.trim() || aGuardarChave"
          @click="guardar"
        >
          {{ aGuardarChave ? t('conexao.aGuardar') : t('conexao.importarChave') }}
        </button>
      </div>
    </div>
  </section>

  <LeitorQr v-if="aLerQr" @detetado="lerQr" @fechar="aLerQr = false" />
</template>

<style scoped>
.codigo-conexao {
  font-size: 1.4rem;
  letter-spacing: 0.15em;
  padding: 0.3rem 0.6rem;
}

.linha {
  gap: 0.6rem;
}

/* A chave de sincronização (64 hex) é longa: reduz a fonte e quebra em ecrãs pequenos. */
.codigo-chave-sync {
  font-size: 0.8rem;
  letter-spacing: 0.03em;
  word-break: break-all;
  overflow-wrap: anywhere;
  flex: 1;
}

/* QR code da chave: centrado, com fundo branco para boa leitura. */
.chave-sync {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.chave-sync__qr {
  width: 12rem;
  max-width: 100%;
  height: auto;
  border-radius: 10px;
  background: #fff;
  padding: 0.5rem;
}
</style>
