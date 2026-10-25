<script setup lang="ts">
import { desbloquear, recuperar, definirPinNovo } from '~/db/cliente'
import { ehPinValido } from '~/db/cifra'

useHead({ title: 'Entrar — Personal Management' })

const modo = ref<'entrar' | 'recuperar' | 'novo-pin'>('entrar')
const password = ref('')
const chaveRecuperacao = ref('')
const novoPin = ref('')
const confirmarPin = ref('')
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

async function recuperar() {
  erro.value = ''
  aProcessar.value = true
  try {
    await recuperar(chaveRecuperacao.value.trim())
    modo.value = 'novo-pin'
    erro.value = ''
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function definirNovoPin() {
  erro.value = ''
  if (!ehPinValido(novoPin.value)) {
    erro.value = 'O PIN deve ter exatamente 6 algarismos.'
    return
  }
  if (novoPin.value !== confirmarPin.value) {
    erro.value = 'Os PINs não coincidem.'
    return
  }
  aProcessar.value = true
  try {
    await definirPinNovo(novoPin.value)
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
    <p v-if="modo === 'entrar'" class="fraco">Introduz o PIN para acederes aos teus dados.</p>
    <p v-else-if="modo === 'recuperar'" class="fraco">
      Introduz a chave de recuperação que guardaste ao definir o PIN.
    </p>
    <p v-else class="fraco">Define um PIN novo para voltar a aceder.</p>

    <Avisos :erro="erro" />

    <form v-if="modo === 'entrar'" @submit.prevent="entrar">
      <div class="campo">
        <label for="entrar-password">PIN</label>
        <PinInput id="entrar-password" v-model="password" autocomplete="current-password" autofocus />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? 'A verificar…' : 'Entrar' }}
      </button>
      <button class="btn btn--link" type="button" @click="modo = 'recuperar'">
        Esqueci o PIN
      </button>
    </form>

    <form v-else-if="modo === 'recuperar'" @submit.prevent="recuperar">
      <div class="campo">
        <label for="entrar-chave">Chave de recuperação</label>
        <input
          id="entrar-chave"
          v-model="chaveRecuperacao"
          type="text"
          autocomplete="off"
          autofocus
          placeholder="ex.: a1b2c3d4e5f6…"
        />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? 'A recuperar…' : 'Recuperar' }}
      </button>
      <button class="btn btn--link" type="button" @click="modo = 'entrar'">
        Voltar
      </button>
    </form>

    <form v-else @submit.prevent="definirNovoPin">
      <div class="campo">
        <label for="entrar-novo-pin">Novo PIN</label>
        <PinInput id="entrar-novo-pin" v-model="novoPin" autocomplete="new-password" autofocus />
      </div>
      <div class="campo">
        <label for="entrar-confirmar">Confirmar</label>
        <PinInput id="entrar-confirmar" v-model="confirmarPin" autocomplete="new-password" />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? 'A definir…' : 'Definir novo PIN' }}
      </button>
    </form>
  </section>
</template>
