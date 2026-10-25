<script setup lang="ts">
import {
  estado,
  definirPassword,
  alterarPassword,
  removerPassword,
  bloquear as bloquearBase,
} from '~/db/cliente'
import { ehPinValido } from '~/db/cifra'

useHead({ title: 'Segurança — Personal Management' })

const encriptada = ref(false)
const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const formDefinir = reactive({ password: '', confirmar: '', passwordAtual: '' })
const formRemover = reactive({ passwordAtual: '' })

async function atualizarEstado() {
  encriptada.value = (await estado()).encriptada
}

onMounted(atualizarEstado)

async function definir() {
  erro.value = ''
  sucesso.value = ''

  if (!ehPinValido(formDefinir.password)) {
    erro.value = 'O PIN deve ter exatamente 6 algarismos.'
    return
  }
  if (formDefinir.password !== formDefinir.confirmar) {
    erro.value = 'Os PINs não coincidem.'
    return
  }

  aProcessar.value = true
  try {
    if (encriptada.value) {
      await alterarPassword(formDefinir.passwordAtual, formDefinir.password)
    } else {
      await definirPassword(formDefinir.password)
    }
    formDefinir.password = ''
    formDefinir.confirmar = ''
    formDefinir.passwordAtual = ''
    esquecerEstadoPassword()
    marcarDesbloqueada()
    await atualizarEstado()
    sucesso.value = encriptada.value ? 'Password alterada.' : 'Password definida.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function remover() {
  erro.value = ''
  sucesso.value = ''

  if (!(await confirmar('Remover a password? A app deixa de pedir desbloqueio.'))) return

  aProcessar.value = true
  try {
    await removerPassword(formRemover.passwordAtual)
    formRemover.passwordAtual = ''
    esquecerEstadoPassword()
    bloquearSessao()
    await atualizarEstado()
    sucesso.value = 'Password removida.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function bloquear() {
  bloquearSessao()
  await bloquearBase()
  return navigateTo('/entrar')
}
</script>

<template>
  <section>
    <h1>Segurança</h1>
    <p class="fraco">
      O PIN protege a base de dados local com encriptação <code>AES-GCM</code>
      (chave derivada via <code>PBKDF2</code>; o PIN nunca é guardado).
      <template v-if="encriptada">
        O desbloqueio é pedido no início de cada sessão do browser.
      </template>
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ encriptada ? 'Alterar PIN' : 'Definir PIN' }}</h2>
      <span class="badge" :class="encriptada ? 'badge--ativo' : 'badge--arquivado'">
        {{ encriptada ? 'definido' : 'sem PIN' }}
      </span>
    </div>

    <form @submit.prevent="definir">
      <div v-if="encriptada" class="campo">
        <label for="seg-atual">PIN atual</label>
        <input id="seg-atual" v-model="formDefinir.passwordAtual" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" />
      </div>

      <div class="linha">
        <div class="campo">
          <label for="seg-nova">Novo PIN</label>
          <input id="seg-nova" v-model="formDefinir.password" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" />
        </div>
        <div class="campo">
          <label for="seg-confirmar">Confirmar</label>
          <input id="seg-confirmar" v-model="formDefinir.confirmar" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" />
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ encriptada ? 'Alterar PIN' : 'Definir PIN' }}
        </button>
        <button v-if="encriptada" class="btn" type="button" @click="bloquear">
          Bloquear agora
        </button>
      </div>
    </form>
  </section>

  <section v-if="encriptada" class="cartao">
    <h2>Remover PIN</h2>
    <form @submit.prevent="remover">
      <div class="campo">
        <label for="seg-remover">PIN atual</label>
        <input id="seg-remover" v-model="formRemover.passwordAtual" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" />
      </div>
      <button class="btn btn--perigo" type="submit" :disabled="aProcessar">Remover PIN</button>
    </form>
  </section>

  <section class="cartao">
    <h2>Como funciona</h2>
    <ul class="fraco" style="padding-left: 1.1rem">
      <li>Sem PIN definido, a base de dados é guardada sem encriptação e a app abre diretamente no painel.</li>
      <li>
        Com PIN, a base de dados é encriptada no dispositivo e o middleware redireciona
        para <code>/entrar</code> até desbloqueares na sessão atual do browser.
      </li>
      <li>
        O PIN nunca é guardado: para desbloquear, deriva-se a chave e tenta-se desencriptar.
        Se o PIN estiver errado, a desencriptação falha.
      </li>
    </ul>
  </section>
</template>
