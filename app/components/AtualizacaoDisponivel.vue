<script setup lang="ts">
const { t } = useI18n()
const { $pwa } = useNuxtApp()
const config = useRuntimeConfig()
const aAtualizar = ref(false)

// Versão embutida no build deste cliente vs versão servida pelo servidor.
// Quando diferem, o cliente está desatualizado — cobre também dispositivos em
// que o service worker não deteta a atualização (iOS Safari, SW "preso").
const versaoLocal = config.public.appVersion
const versaoRemota = ref<string | null>(null)
const desatualizado = computed(
  () => versaoRemota.value !== null && versaoRemota.value !== versaoLocal,
)

async function verificarVersao() {
  try {
    const resposta = await $fetch<{ versao: string }>('/api/versao')
    versaoRemota.value = resposta.versao
  } catch {
    // offline ou falha temporária: mantém o último estado conhecido.
  }
}

let intervalo: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  verificarVersao()
  intervalo = setInterval(verificarVersao, 60_000)
})

onUnmounted(() => {
  if (intervalo) clearInterval(intervalo)
})

// "Fechar" dispensa o aviso nesta sessão (volta a aparecer após um reload).
const dispensado = ref(false)

const mostrar = computed(
  () => !dispensado.value && (Boolean($pwa?.needRefresh) || desatualizado.value),
)

function fechar() {
  $pwa?.cancelPrompt()
  dispensado.value = true
}

/** Força a atualização: remove o service worker e as caches antigas e recarrega. */
async function atualizar() {
  aAtualizar.value = true
  try {
    if ('serviceWorker' in navigator) {
      const registros = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registros.map((registo) => registo.unregister()))
    }
    if ('caches' in window) {
      const chaves = await caches.keys()
      await Promise.all(chaves.map((chave) => caches.delete(chave)))
    }
    window.location.reload()
  } finally {
    aAtualizar.value = false
  }
}
</script>

<template>
  <div v-if="mostrar" class="atualizacao" role="status">
    <div class="atualizacao__texto">
      <strong>{{ t('pwa.atualizacaoDisponivel') }}</strong>
      <span class="fraco">{{ t('pwa.funcionaOffline') }}</span>
    </div>
    <div class="atualizacao__acoes">
      <button class="btn btn--primario" type="button" :disabled="aAtualizar" @click="atualizar">
        {{ aAtualizar ? t('pwa.aAtualizar') : t('pwa.atualizar') }}
      </button>
      <button class="btn btn--link" type="button" @click="fechar">
        {{ t('comum.fechar') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.atualizacao {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  max-width: 48rem;
  margin: 0.75rem auto 0;
  padding: 0.6rem 1rem;
  background: var(--fundo-3);
  border: 1px solid var(--ok);
  border-radius: 10px;
}

.atualizacao__texto {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.atualizacao__acoes {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: none;
}

@media (max-width: 480px) {
  .atualizacao {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
