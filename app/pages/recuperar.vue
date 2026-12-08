<script setup lang="ts">
/**
 * Recuperar a password por email (sem sessão).
 *
 * - Sem `?token=`: pede o email e envia o link (a resposta é a mesma, exista ou
 *   não a conta).
 * - Com `?token=` (o link do email): pede a nova password; ao guardar, termina
 *   todas as sessões da conta e volta a /entrar.
 */
definePageMeta({ layout: false })

const { t, lingua } = useI18n()
const route = useRoute()

useHead({ title: computed(() => `${t('recuperar.titulo')} — Personal Management`) })

const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const email = ref('')
const password = ref('')
const confirmar = ref('')
const erro = ref('')
const aProcessar = ref(false)
const enviado = ref(false)
const concluido = ref(false)
/** null = a verificar; false = link inválido/expirado. */
const linkValido = ref<boolean | null>(null)

onMounted(async () => {
  if (!token.value) return
  try {
    const r = await $fetch<{ valido: boolean }>('/api/conta/recuperar/validar', { method: 'POST', body: { token: token.value } })
    linkValido.value = r.valido
  } catch {
    linkValido.value = false
  }
})

async function pedir() {
  erro.value = ''
  aProcessar.value = true
  try {
    await $fetch('/api/conta/recuperar', { method: 'POST', body: { email: email.value, lingua: lingua.value } })
    enviado.value = true
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function concluir() {
  erro.value = ''
  if (password.value !== confirmar.value) {
    erro.value = t('entrar.erroPasswordsDiferentes')
    return
  }
  aProcessar.value = true
  try {
    await $fetch('/api/conta/recuperar/concluir', { method: 'POST', body: { token: token.value, password: password.value } })
    password.value = ''
    confirmar.value = ''
    concluido.value = true
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao recuperar" data-testid="recuperar">
    <h1>{{ t('recuperar.titulo') }}</h1>

    <!-- Pedir o email -->
    <template v-if="!token">
      <p v-if="enviado" class="aviso aviso--ok" role="status" data-testid="recuperar-enviado">
        {{ t('recuperar.enviado') }}
      </p>
      <template v-else>
        <p class="fraco">{{ t('recuperar.pedirDescricao') }}</p>
        <Avisos :erro="erro" />
        <form @submit.prevent="pedir">
          <div class="campo">
            <label for="recuperar-email">{{ t('entrar.email') }}</label>
            <input id="recuperar-email" v-model="email" type="email" autocomplete="email" required autofocus />
          </div>
          <button class="btn btn--primario" type="submit" :disabled="aProcessar" data-testid="recuperar-pedir">
            {{ aProcessar ? t('entrar.aProcessar') : t('recuperar.enviarLink') }}
          </button>
        </form>
      </template>
    </template>

    <!-- Nova password (link do email) -->
    <template v-else>
      <p v-if="concluido" class="aviso aviso--ok" role="status" data-testid="recuperar-concluido">
        {{ t('recuperar.concluido') }}
      </p>
      <p v-else-if="linkValido === false" class="aviso aviso--erro" role="alert" data-testid="recuperar-link-invalido">
        {{ t('recuperar.linkInvalido') }}
        <NuxtLink to="/recuperar">{{ t('recuperar.pedirNovo') }}</NuxtLink>
      </p>
      <template v-else>
        <p class="fraco">{{ t('recuperar.novaDescricao') }}</p>
        <Avisos :erro="erro" />
        <form @submit.prevent="concluir">
          <div class="campo">
            <label for="recuperar-password">{{ t('recuperar.novaPassword') }}</label>
            <input id="recuperar-password" v-model="password" type="password" autocomplete="new-password" minlength="8" required autofocus />
          </div>
          <div class="campo">
            <label for="recuperar-confirmar">{{ t('entrar.confirmarPassword') }}</label>
            <input id="recuperar-confirmar" v-model="confirmar" type="password" autocomplete="new-password" minlength="8" required />
          </div>
          <button class="btn btn--primario" type="submit" :disabled="aProcessar || linkValido === null" data-testid="recuperar-guardar">
            {{ aProcessar ? t('entrar.aProcessar') : t('recuperar.guardar') }}
          </button>
        </form>
      </template>
    </template>

    <p class="fraco recuperar__nota">
      <NuxtLink to="/entrar" data-testid="recuperar-voltar">{{ t('recuperar.voltar') }}</NuxtLink>
    </p>
  </section>
</template>

<style scoped>
.recuperar {
  max-width: 26rem;
  margin: 2rem auto;
}

.recuperar__nota {
  margin-top: 1rem;
  text-align: center;
}
</style>
