<script setup lang="ts">
const { data: status } = await useFetch('/api/db/status')
</script>

<template>
  <NuxtRouteAnnouncer />
  <VitePwaManifest />
  <main class="page">
    <h1>Personal Management</h1>
    <p>PWA Nuxt + SQLite. Base de dados: <code>{{ status?.file }}</code></p>
    <p>
      Tabelas:
      <span v-if="status?.tables?.length">{{ status.tables.join(', ') }}</span>
      <em v-else>nenhuma ainda — define o schema com o MCP <code>sqlite</code>.</em>
    </p>
  </main>
</template>

<style scoped>
.page {
  max-width: 40rem;
  margin: 4rem auto;
  padding: 0 1.5rem;
  font-family: system-ui, sans-serif;
  line-height: 1.6;
}
</style>
