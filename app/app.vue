<script setup lang="ts">
// O link do manifest é injetado estaticamente no `nuxt.config.ts` (app.head.link)
// para o browser o detetar no HTML inicial (necessário ao `beforeinstallprompt`).
</script>

<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>
