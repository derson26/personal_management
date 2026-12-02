<script setup lang="ts">
/**
 * Aviso de nova versão, em modal ao centro e por cima da app. Não tem «Fechar»:
 * o utilizador escolhe **Atualizar** ou **Adiar**. Adiar esconde o aviso durante
 * 5 minutos (também depois de recarregar a página) e depois volta a aparecer,
 * enquanto a versão continuar desatualizada.
 */
const { t } = useI18n()
const { $pwa } = useNuxtApp()
const config = useRuntimeConfig()
const aAtualizar = ref(false)


const ADIAR_MS = 5 * 60_000
const CHAVE_ADIADO = 'pm.atualizacao.adiadaAte'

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
    // `no-store`: pede sempre ao servidor (nunca a uma resposta em cache).
    const resposta = await $fetch<{ versao: string }>('/api/versao', { cache: 'no-store' })
    versaoRemota.value = resposta.versao
  } catch {
    // offline ou falha temporária: mantém o último estado conhecido.
  }
}

// Até quando o aviso está adiado (epoch ms); 0 = não adiado.
const adiadoAte = ref(0)
const agora = ref(Date.now())

function lerAdiado(): number {
  try {
    return Number(localStorage.getItem(CHAVE_ADIADO)) || 0
  } catch {
    return 0
  }
}

function gravarAdiado(valor: number) {
  try {
    if (valor) localStorage.setItem(CHAVE_ADIADO, String(valor))
    else localStorage.removeItem(CHAVE_ADIADO)
  } catch {
    // sem storage (modo privado): o adiamento fica só nesta página.
  }
}

let intervaloVersao: ReturnType<typeof setInterval> | null = null
let intervaloRelogio: ReturnType<typeof setInterval> | null = null

/**
 * Verifica de imediato quando a app volta a ficar visível (ou volta a ter
 * internet). Uma PWA instalada no telemóvel raramente é reaberta do zero: fica
 * suspensa em segundo plano, com os temporizadores parados, e sem isto só
 * descobria a nova versão muito depois de voltar ao ecrã. Também pede ao
 * service worker para procurar uma versão nova.
 */
function aoVoltar() {
  if (document.visibilityState !== 'visible') return
  agora.value = Date.now()
  verificarVersao()
  navigator.serviceWorker?.getRegistration().then((registo) => registo?.update()).catch(() => {})
}

onMounted(() => {
  adiadoAte.value = lerAdiado()
  verificarVersao()
  intervaloVersao = setInterval(verificarVersao, 60_000)
  // Relógio para o aviso voltar quando acabam os 5 minutos de adiamento.
  intervaloRelogio = setInterval(() => (agora.value = Date.now()), 15_000)
  document.addEventListener('visibilitychange', aoVoltar)
  window.addEventListener('focus', aoVoltar)
  window.addEventListener('online', aoVoltar)
})

onUnmounted(() => {
  if (intervaloVersao) clearInterval(intervaloVersao)
  if (intervaloRelogio) clearInterval(intervaloRelogio)
  document.removeEventListener('visibilitychange', aoVoltar)
  window.removeEventListener('focus', aoVoltar)
  window.removeEventListener('online', aoVoltar)
})

const haNovaVersao = computed(() => Boolean($pwa?.needRefresh) || desatualizado.value)
const mostrar = computed(() => haNovaVersao.value && agora.value >= adiadoAte.value)

/** Esconde o aviso durante 5 minutos; depois volta a aparecer. */
function adiar() {
  agora.value = Date.now()
  adiadoAte.value = agora.value + ADIAR_MS
  gravarAdiado(adiadoAte.value)
}

/** Força a atualização: remove o service worker e as caches antigas e recarrega. */
async function atualizar() {
  aAtualizar.value = true
  gravarAdiado(0)
  try {
    if ('serviceWorker' in navigator) {
      const registros = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registros.map((registo) => registo.unregister()))
    }
    if ('caches' in window) {
      const chaves = await caches.keys()
      await Promise.all(chaves.map((chave) => caches.delete(chave)))
    }
    // Atualiza a cópia da página na cache HTTP do browser antes de recarregar.
    try {
      await fetch(window.location.href, { cache: 'reload' })
    } catch {
      // offline: recarrega na mesma.
    }
    window.location.reload()
  } finally {
    aAtualizar.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="mostrar" class="modal-fundo atualizacao" data-testid="atualizacao-modal">
      <div
        class="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="atualizacao-titulo"
        aria-describedby="atualizacao-texto"
      >
        <h2 id="atualizacao-titulo">{{ t('pwa.atualizacaoDisponivel') }}</h2>
        <p id="atualizacao-texto" class="modal__texto">{{ t('pwa.atualizacaoTexto') }}</p>
        <div class="acoes">
          <button class="btn" type="button" data-testid="atualizacao-adiar" :disabled="aAtualizar" @click="adiar">
            {{ t('pwa.adiar') }}
          </button>
          <button
            class="btn btn--primario"
            type="button"
            data-testid="atualizacao-atualizar"
            :disabled="aAtualizar"
            @click="atualizar"
          >
            {{ aAtualizar ? t('pwa.aAtualizar') : t('pwa.atualizar') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Por cima de tudo na app (barra superior: 30; outros modais: 50). */
.atualizacao {
  z-index: 60;
}
</style>
