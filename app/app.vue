<script setup lang="ts">
// O link do manifest é injetado estaticamente no `nuxt.config.ts` (app.head.link)
// para o browser o detetar no HTML inicial (necessário ao `beforeinstallprompt`).

import { concluirProgresso } from '~/utils/progresso'

const { lingua } = useI18n()

// Reflete a língua atual no atributo `lang` do <html> (acessibilidade/SEO).
useHead({
  htmlAttrs: {
    lang: computed(() => lingua.value),
  },
})

// Termina o progresso do arranque (100%) e remove o ecrã de carregamento
// (splash) mostrado pelo plugin `00.splash.client`.
onMounted(() => {
  concluirProgresso()
  document.querySelector('.splash')?.remove()
})
</script>

<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <!-- Fora do layout: o aviso de nova versão aparece em todas as páginas,
         também nas que não usam o layout (ex.: /entrar). -->
    <AtualizacaoDisponivel />
    <!-- Carregamentos longos depois do arranque (entrar, mudar de espaço). -->
    <ProgressoGlobal />
    <!-- Chamada de voz a tocar ou em curso. -->
    <ChamadaVoz />
    <!-- Spinner e popup do resultado das operações (gastos, rendimentos). -->
    <EstadoOperacao />
  </div>
</template>
