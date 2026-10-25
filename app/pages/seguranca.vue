<script setup lang="ts">
import {
  estado,
  definirPassword,
  alterarPassword,
  removerPassword,
  bloquear as bloquearBase,
  obterEmail,
  definirEmail,
} from '~/db/cliente'
import { ehPinValido } from '~/db/cifra'

useHead({ title: 'Segurança — Personal Management' })

const encriptada = ref(false)
const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const chaveRecuperacaoGerada = ref('')

const formDefinir = reactive({ password: '', confirmar: '', passwordAtual: '', email: '' })
const formRemover = reactive({ passwordAtual: '' })

async function copiarChave() {
  try {
    await navigator.clipboard.writeText(chaveRecuperacaoGerada.value)
    sucesso.value = 'Chave de recuperação copiada.'
  } catch {
    erro.value = 'Não foi possível copiar. Copia manualmente.'
  }
}

async function atualizarEstado() {
  encriptada.value = (await estado()).encriptada
}

onMounted(async () => {
  await atualizarEstado()
  formDefinir.email = (await obterEmail()) ?? ''
})

function emailValido(email: string): boolean {
  return /^\S+@\S+\.\S+$/.test(email)
}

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
  if (formDefinir.email && !emailValido(formDefinir.email)) {
    erro.value = 'Indica um email de recuperação válido.'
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
    await definirEmail(formDefinir.email.trim())
    formDefinir.password = ''
    formDefinir.confirmar = ''
    formDefinir.passwordAtual = ''
    esquecerEstadoPassword()
    marcarDesbloqueada()
    await atualizarEstado()
    if (chaveNova) {
      chaveRecuperacaoGerada.value = chaveNova
    }
    sucesso.value = encriptada.value ? 'PIN alterado.' : 'PIN definido.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function remover() {
  erro.value = ''
  sucesso.value = ''

  if (!(await confirmar('Remover o PIN? A app deixa de pedir desbloqueio.'))) return

  aProcessar.value = true
  try {
    await removerPassword(formRemover.passwordAtual)
    formRemover.passwordAtual = ''
    esquecerEstadoPassword()
    bloquearSessao()
    await atualizarEstado()
    sucesso.value = 'PIN removido.'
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

  <section v-if="chaveRecuperacaoGerada" class="cartao cartao--destaque">
    <h2>Guarda a tua chave de recuperação</h2>
    <p class="fraco">
      Se esqueceres o PIN, precisas desta chave para recuperar o acesso aos teus dados.
      Guarda-a num sítio seguro — não a partilhes.
    </p>
    <div class="linha">
      <code class="chave-recuperacao">{{ chaveRecuperacaoGerada }}</code>
      <button class="btn" type="button" @click="copiarChave">Copiar</button>
    </div>
    <button class="btn" type="button" @click="chaveRecuperacaoGerada = ''">Já guardei</button>
  </section>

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
        <PinInput id="seg-atual" v-model="formDefinir.passwordAtual" autocomplete="current-password" />
      </div>

      <div class="linha">
        <div class="campo">
          <label for="seg-nova">Novo PIN</label>
          <PinInput id="seg-nova" v-model="formDefinir.password" autocomplete="new-password" />
        </div>
        <div class="campo">
          <label for="seg-confirmar">Confirmar</label>
          <PinInput id="seg-confirmar" v-model="formDefinir.confirmar" autocomplete="new-password" />
        </div>
      </div>

      <div class="campo">
        <label for="seg-email">Email de recuperação (opcional)</label>
        <input
          id="seg-email"
          v-model="formDefinir.email"
          type="email"
          inputmode="email"
          placeholder="ex.: o-seu-email@exemplo.com"
          autocomplete="email"
        />
        <small class="fraco">
          Se esqueceres o PIN, poderás recuperar o acesso através deste email.
        </small>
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
        <PinInput id="seg-remover" v-model="formRemover.passwordAtual" autocomplete="current-password" />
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
