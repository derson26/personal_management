<script setup lang="ts">
import { desbloquear } from '~/db/cliente'

useHead({ title: 'Entrar — Personal Management' })

const password = ref('')
const erro = ref('')
const aProcessar = ref(false)

async function entrar() {
  erro.value = ''
  aProcessar.value = true
  try {
    await desbloquear(password.value)
    marcarDesbloqueada()
    await navigateTo('/')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao" style="max-width: 24rem; margin: 2rem auto">
    <h1>🔒 Desbloquear</h1>
    <p class="fraco">Introduz o PIN para acederes aos teus dados.</p>

    <Avisos :erro="erro" />

    <form @submit.prevent="entrar">
      <div class="campo">
        <label for="entrar-password">PIN</label>
        <input
          id="entrar-password"
          v-model="password"
          type="password"
          inputmode="numeric"
          maxlength="6"
          autocomplete="current-password"
          autofocus
        />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? 'A verificar…' : 'Entrar' }}
      </button>
    </form>
  </section>
</template>
