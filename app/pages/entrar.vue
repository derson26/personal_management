<script setup lang="ts">
import { desbloquear, recuperar as recuperarComChave, definirPinNovo } from '~/db/cliente'
import { ehPinValido } from '~/db/cifra'

const { t } = useI18n()
const { sincronizar } = useSync()
const { emparelhado } = useEstadoConexao()

useHead({ title: computed(() => `${t('entrar.titulo')} — Personal Management`) })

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
    if (emparelhado.value) sincronizar()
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
    await recuperarComChave(chaveRecuperacao.value.trim())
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
    erro.value = t('entrar.erroPinSeis')
    return
  }
  if (novoPin.value !== confirmarPin.value) {
    erro.value = t('entrar.erroPinsNaoCoincidem')
    return
  }
  aProcessar.value = true
  try {
    await definirPinNovo(novoPin.value)
    marcarDesbloqueada()
    if (emparelhado.value) sincronizar()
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
    <h1>🔒 {{ t('entrar.cabecalho') }}</h1>
    <p v-if="modo === 'entrar'" class="fraco">{{ t('entrar.subtituloEntrar') }}</p>
    <p v-else-if="modo === 'recuperar'" class="fraco">{{ t('entrar.subtituloRecuperar') }}</p>
    <p v-else class="fraco">{{ t('entrar.subtituloNovoPin') }}</p>

    <Avisos :erro="erro" />

    <form v-if="modo === 'entrar'" @submit.prevent="entrar">
      <div class="campo">
        <label for="entrar-password">{{ t('comum.pin') }}</label>
        <PinInput id="entrar-password" v-model="password" autocomplete="current-password" autofocus />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? t('entrar.verificar') : t('entrar.entrar') }}
      </button>
      <button class="btn btn--link" type="button" @click="modo = 'recuperar'">
        {{ t('entrar.esqueciPin') }}
      </button>
    </form>

    <form v-else-if="modo === 'recuperar'" @submit.prevent="recuperar">
      <div class="campo">
        <label for="entrar-chave">{{ t('entrar.chaveMestre') }}</label>
        <input
          id="entrar-chave"
          v-model="chaveRecuperacao"
          type="text"
          autocomplete="off"
          autofocus
          :placeholder="t('entrar.placeholderChave')"
        />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? t('entrar.aRecuperar') : t('entrar.recuperar') }}
      </button>
      <button class="btn btn--link" type="button" @click="modo = 'entrar'">
        {{ t('comum.voltar') }}
      </button>
    </form>

    <form v-else @submit.prevent="definirNovoPin">
      <div class="campo">
        <label for="entrar-novo-pin">{{ t('comum.novoPin') }}</label>
        <PinInput id="entrar-novo-pin" v-model="novoPin" autocomplete="new-password" autofocus />
      </div>
      <div class="campo">
        <label for="entrar-confirmar">{{ t('comum.confirmar') }}</label>
        <PinInput id="entrar-confirmar" v-model="confirmarPin" autocomplete="new-password" />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? t('entrar.aDefinir') : t('entrar.definirNovoPin') }}
      </button>
    </form>
  </section>
</template>
