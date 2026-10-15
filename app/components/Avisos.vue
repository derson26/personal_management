<script setup lang="ts">
defineProps<{
  erro?: string
  sucesso?: string
}>()
</script>

<template>
  <p v-if="erro" class="aviso aviso--erro">{{ erro }}</p>
  <p v-if="sucesso" class="aviso aviso--ok">{{ sucesso }}</p>
</template>
