<script setup lang="ts">
import {
  estado,
  definirPassword,
  alterarPassword,
  removerPassword,
  bloquear as bloquearBase,
} from '~/db/cliente'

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

  if (formDefinir.password.length < 4) {
    erro.value = 'A password deve ter pelo menos 4 caracteres.'
    return
  }
  if (formDefinir.password !== formDefinir.confirmar) {
    erro.value = 'As passwords não coincidem.'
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
      A password protege a base de dados local com encriptação <code>AES-GCM</code>
      (chave derivada via <code>PBKDF2</code>; a password nunca é guardada).
      <template v-if="encriptada">
        O desbloqueio é pedido no início de cada sessão do browser.
      </template>
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ encriptada ? 'Alterar password' : 'Definir password' }}</h2>
      <span class="badge" :class="encriptada ? 'badge--ativo' : 'badge--arquivado'">
        {{ encriptada ? 'definida' : 'sem password' }}
      </span>
    </div>

    <form @submit.prevent="definir">
      <div v-if="encriptada" class="campo">
        <label for="seg-atual">Password atual</label>
        <input id="seg-atual" v-model="formDefinir.passwordAtual" type="password" autocomplete="current-password" />
      </div>

      <div class="linha">
        <div class="campo">
          <label for="seg-nova">Nova password</label>
          <input id="seg-nova" v-model="formDefinir.password" type="password" autocomplete="new-password" />
        </div>
        <div class="campo">
          <label for="seg-confirmar">Confirmar</label>
          <input id="seg-confirmar" v-model="formDefinir.confirmar" type="password" autocomplete="new-password" />
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ encriptada ? 'Alterar password' : 'Definir password' }}
        </button>
        <button v-if="encriptada" class="btn" type="button" @click="bloquear">
          Bloquear agora
        </button>
      </div>
    </form>
  </section>

  <section v-if="encriptada" class="cartao">
    <h2>Remover password</h2>
    <form @submit.prevent="remover">
      <div class="campo">
        <label for="seg-remover">Password atual</label>
        <input id="seg-remover" v-model="formRemover.passwordAtual" type="password" autocomplete="current-password" />
      </div>
      <button class="btn btn--perigo" type="submit" :disabled="aProcessar">Remover password</button>
    </form>
  </section>

  <section class="cartao">
    <h2>Como funciona</h2>
    <ul class="fraco" style="padding-left: 1.1rem">
      <li>Sem password definida, a base de dados é guardada sem encriptação e a app abre diretamente no painel.</li>
      <li>
        Com password, a base de dados é encriptada no dispositivo e o middleware redireciona
        para <code>/entrar</code> até desbloqueares na sessão atual do browser.
      </li>
      <li>
        A password nunca é guardada: para desbloquear, deriva-se a chave e tenta-se desencriptar.
        Se a password estiver errada, a desencriptação falha.
      </li>
    </ul>
  </section>
</template>
