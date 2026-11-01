<script setup lang="ts">
import {
  estado,
  definirPassword,
  alterarPassword,
  removerPassword,
} from '~/db/cliente'
import { ehPinValido } from '~/db/cifra'
import { bloquearAgora, bloquearSessao } from '~/utils/desbloqueio'

const { t } = useI18n()

useHead({ title: computed(() => `${t('seguranca.titulo')} — Personal Management`) })

// Destino para onde voltar depois de definir o PIN (quando o utilizador foi
// encaminhado para cá a partir de uma página de escrita, ex.: inserir).
const route = useRoute()
const redirect = computed(() => (typeof route.query.redirect === 'string' ? route.query.redirect : ''))

function jaGuardei() {
  chaveRecuperacaoGerada.value = ''
  if (redirect.value) navigateTo(redirect.value)
}

const encriptada = ref(false)
const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const chaveRecuperacaoGerada = ref('')

const formDefinir = reactive({ password: '', confirmar: '', passwordAtual: '' })
const formRemover = reactive({ passwordAtual: '' })

async function copiarChave() {
  try {
    await navigator.clipboard.writeText(chaveRecuperacaoGerada.value)
    sucesso.value = t('seguranca.sucessoChaveCopiada')
  } catch {
    erro.value = t('seguranca.erroCopiar')
  }
}

async function atualizarEstado() {
  encriptada.value = (await estado()).encriptada
}

onMounted(async () => {
  await atualizarEstado()
})

async function definir() {
  erro.value = ''
  sucesso.value = ''

  if (!ehPinValido(formDefinir.password)) {
    erro.value = t('entrar.erroPinSeis')
    return
  }
  if (formDefinir.password !== formDefinir.confirmar) {
    erro.value = t('entrar.erroPinsNaoCoincidem')
    return
  }

  aProcessar.value = true
  try {
    let chaveNova = ''
    if (encriptada.value) {
      await alterarPassword(formDefinir.passwordAtual, formDefinir.password)
    } else {
      const resultado = await definirPassword(formDefinir.password)
      chaveNova = resultado.chaveRecuperacao
    }
    formDefinir.password = ''
    formDefinir.confirmar = ''
    formDefinir.passwordAtual = ''
    esquecerEstadoPassword()
    marcarDesbloqueada()
    await atualizarEstado()
    if (chaveNova) {
      chaveRecuperacaoGerada.value = chaveNova
    }
    sucesso.value = encriptada.value ? t('seguranca.sucessoPinAlterado') : t('seguranca.sucessoPinDefinido')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function remover() {
  erro.value = ''
  sucesso.value = ''

  if (!(await confirmar(t('seguranca.confirmarRemover')))) return

  aProcessar.value = true
  try {
    await removerPassword(formRemover.passwordAtual)
    formRemover.passwordAtual = ''
    esquecerEstadoPassword()
    bloquearSessao()
    await atualizarEstado()
    sucesso.value = t('seguranca.sucessoPinRemovido')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function bloquear() {
  await bloquearAgora()
  return navigateTo('/entrar')
}
</script>

<template>
  <section>
    <h1>{{ t('seguranca.titulo') }}</h1>
    <p class="fraco" v-html="t('seguranca.descricao')"></p>
    <p v-if="encriptada" class="fraco">{{ t('seguranca.descricaoDesbloqueio') }}</p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section v-if="chaveRecuperacaoGerada" class="cartao cartao--destaque">
    <h2>{{ t('seguranca.guardaChave') }}</h2>
    <p class="fraco">{{ t('seguranca.descricaoChave') }}</p>
    <div class="linha">
      <code class="chave-recuperacao">{{ chaveRecuperacaoGerada }}</code>
      <button class="btn" type="button" @click="copiarChave">{{ t('seguranca.copiar') }}</button>
    </div>
    <button class="btn" type="button" @click="jaGuardei">
      {{ t('seguranca.jaGuardei') }}
    </button>
  </section>

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ encriptada ? t('seguranca.alterarPin') : t('seguranca.definirPin') }}</h2>
      <span class="badge" :class="encriptada ? 'badge--ativo' : 'badge--arquivado'">
        {{ encriptada ? t('seguranca.badgeDefinido') : t('seguranca.badgeSemPin') }}
      </span>
    </div>

    <form @submit.prevent="definir">
      <div v-if="encriptada" class="campo">
        <label for="seg-atual">{{ t('comum.pinAtual') }}</label>
        <PinInput id="seg-atual" v-model="formDefinir.passwordAtual" autocomplete="current-password" />
      </div>

      <div class="linha">
        <div class="campo">
          <label for="seg-nova">{{ t('comum.novoPin') }}</label>
          <PinInput id="seg-nova" v-model="formDefinir.password" autocomplete="new-password" />
        </div>
        <div class="campo">
          <label for="seg-confirmar">{{ t('comum.confirmar') }}</label>
          <PinInput id="seg-confirmar" v-model="formDefinir.confirmar" autocomplete="new-password" />
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ encriptada ? t('seguranca.alterarPin') : t('seguranca.definirPin') }}
        </button>
        <button v-if="encriptada" class="btn" type="button" @click="bloquear">
          {{ t('seguranca.bloquearAgora') }}
        </button>
      </div>
    </form>
  </section>

  <section v-if="encriptada" class="cartao">
    <h2>{{ t('seguranca.removerPin') }}</h2>
    <form @submit.prevent="remover">
      <div class="campo">
        <label for="seg-remover">{{ t('comum.pinAtual') }}</label>
        <PinInput id="seg-remover" v-model="formRemover.passwordAtual" autocomplete="current-password" />
      </div>
      <button class="btn btn--perigo" type="submit" :disabled="aProcessar">{{ t('seguranca.removerPin') }}</button>
    </form>
  </section>

  <section class="cartao">
    <h2>{{ t('seguranca.comoFunciona') }}</h2>
    <ul class="fraco" style="padding-left: 1.1rem">
      <li>{{ t('seguranca.comoFunciona1') }}</li>
      <li v-html="t('seguranca.comoFunciona2')"></li>
      <li>{{ t('seguranca.comoFunciona3') }}</li>
    </ul>
  </section>
</template>
