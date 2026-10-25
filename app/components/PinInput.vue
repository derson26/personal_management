<script setup lang="ts">
/**
 * Campo de PIN numérico (6 algarismos), mascarado. Rejeita qualquer carácter
 * que não seja algarismo ao digitar/colar.
 */
const modelo = defineModel<string>({ required: true })

function aoDigitar(evento: Event) {
  const alvo = evento.target as HTMLInputElement
  const limpo = alvo.value.replace(/\D/g, '').slice(0, 6)
  if (alvo.value !== limpo) {
    alvo.value = limpo
  }
  modelo.value = limpo
}
</script>

<template>
  <input
    :value="modelo"
    type="password"
    inputmode="numeric"
    maxlength="6"
    autocomplete="off"
    @input="aoDigitar"
  />
</template>
