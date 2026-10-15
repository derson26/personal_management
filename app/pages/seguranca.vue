<script setup lang="ts">
useHead({ title: 'Segurança — Personal Management' })

const { data: estado, refresh } = await useFetch<{ definida: boolean }>('/api/seguranca')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const formDefinir = reactive({ password: '', confirmar: '', passwordAtual: '' })
const formRemover = reactive({ passwordAtual: '' })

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
    await $fetch('/api/seguranca', {
      method: 'POST',
      body: { password: formDefinir.password, passwordAtual: formDefinir.passwordAtual },
    })
    formDefinir.password = ''
    formDefinir.confirmar = ''
    formDefinir.passwordAtual = ''
    esquecerEstadoPassword()
    marcarDesbloqueada()
    await refresh()
    sucesso.value = estado.value?.definida ? 'Password alterada.' : 'Password definida.'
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
    await $fetch('/api/seguranca', {
      method: 'DELETE',
      body: { passwordAtual: formRemover.passwordAtual },
    })
    formRemover.passwordAtual = ''
    esquecerEstadoPassword()
    bloquearSessao()
    await refresh()
    sucesso.value = 'Password removida.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

function bloquear() {
  bloquearSessao()
  return navigateTo('/entrar')
}
</script>

<template>
  <section>
    <h1>Segurança</h1>
    <p class="fraco">
      A password é guardada na base de dados como hash <code>scrypt</code> (nunca em claro).
      <template v-if="estado?.definida">
        O desbloqueio é pedido no início de cada sessão do browser.
      </template>
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ estado?.definida ? 'Alterar password' : 'Definir password' }}</h2>
      <span class="badge" :class="estado?.definida ? 'badge--ativo' : 'badge--arquivado'">
        {{ estado?.definida ? 'definida' : 'sem password' }}
      </span>
    </div>

    <form @submit.prevent="definir">
      <div v-if="estado?.definida" class="campo">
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
          {{ estado?.definida ? 'Alterar password' : 'Definir password' }}
        </button>
        <button v-if="estado?.definida" class="btn" type="button" @click="bloquear">
          Bloquear agora
        </button>
      </div>
    </form>
  </section>

  <section v-if="estado?.definida" class="cartao">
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
      <li>Sem password definida, a app abre diretamente no painel.</li>
      <li>
        Com password, o middleware redireciona para <code>/entrar</code> até desbloqueares na sessão
        atual do browser.
      </li>
      <li>
        Este bloqueio é uma proteção de <strong>UX</strong> (marca a sessão no browser); não substitui
        autenticação real do servidor.
      </li>
    </ul>
  </section>
</template>
