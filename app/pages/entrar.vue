<script setup lang="ts">
useHead({ title: 'Entrar — Personal Management' })

const password = ref('')
const erro = ref('')
const aProcessar = ref(false)

async function entrar() {
  erro.value = ''
  aProcessar.value = true
  try {
    const resultado = await $fetch<{ ok: boolean }>('/api/seguranca/verificar', {
      method: 'POST',
      body: { password: password.value },
    })
    if (!resultado.ok) {
      erro.value = 'Password incorreta.'
      return
    }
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
    <p class="fraco">Introduz a password para acederes aos teus dados.</p>

    <Avisos :erro="erro" />

    <form @submit.prevent="entrar">
      <div class="campo">
        <label for="entrar-password">Password</label>
        <input
          id="entrar-password"
          v-model="password"
          type="password"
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
