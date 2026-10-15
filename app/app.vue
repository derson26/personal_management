<script setup lang="ts">
// Guarda o link do manifest do PWA: e injetado apenas por este componente.
</script>

<template>
  <div>
    <NuxtRouteAnnouncer />
    <VitePwaManifest />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>
