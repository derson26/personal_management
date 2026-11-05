<script setup lang="ts">
/**
 * Conta: nome, password e dispositivos com sessão iniciada.
 */
type SessaoDispositivo = {
  id: number
  dispositivo: string
  browser: string
  sistema: string
  criado_em: string
  visto_em: string
  atual: boolean
}

const { t, lingua } = useI18n()
const { conta, atualizarConta, escolherEspaco, sair } = useConta()
const { online } = useEstadoConexao()

useHead({ title: computed(() => `${t('conta.titulo')} — Personal Management`) })

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const nome = ref(conta.value?.utilizador.nome ?? '')
const formPassword = reactive({ atual: '', nova: '', confirmar: '' })
const sessoes = ref<SessaoDispositivo[]>([])

function limparAvisos() {
  erro.value = ''
  sucesso.value = ''
}

async function carregarSessoes() {
  if (!navigator.onLine) return
  try {
    sessoes.value = await $fetch<SessaoDispositivo[]>('/api/conta/sessoes')
  } catch {
    // sem rede: a lista fica vazia
  }
}

onMounted(carregarSessoes)

function quando(iso: string): string {
  try {
    return new Intl.DateTimeFormat(lingua.value, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
  } catch {
    return iso
  }
}

async function guardarNome() {
  limparAvisos()
  aProcessar.value = true
  try {
    await $fetch('/api/conta/nome', { method: 'POST', body: { nome: nome.value } })
    await atualizarConta()
    sucesso.value = t('conta.nomeGuardado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function mudarPassword() {
  limparAvisos()
  if (formPassword.nova !== formPassword.confirmar) {
    erro.value = t('entrar.erroPasswordsDiferentes')
    return
  }
  aProcessar.value = true
  try {
    await $fetch('/api/conta/password', {
      method: 'POST',
      body: { atual: formPassword.atual, nova: formPassword.nova },
    })
    formPassword.atual = ''
    formPassword.nova = ''
    formPassword.confirmar = ''
    sucesso.value = t('conta.passwordAlterada')
    const eraTemporaria = conta.value?.utilizador.passwordTemporaria === true
    await atualizarConta()
    await carregarSessoes()
    // Já com password própria: abre os dados do espaço.
    if (eraTemporaria) await escolherEspaco()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function terminar(sessao: SessaoDispositivo) {
  limparAvisos()
  if (!(await confirmar(t('conta.confirmarTerminar', { dispositivo: sessao.dispositivo || sessao.browser })))) return
  try {
    await $fetch('/api/conta/sessoes/terminar', { method: 'POST', body: { id: sessao.id } })
    await carregarSessoes()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function terminarSessao() {
  await sair()
  await navigateTo('/entrar')
}
</script>

<template>
  <section>
    <h1>{{ t('conta.titulo') }}</h1>
    <p class="fraco">{{ conta?.utilizador.email }}</p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <p v-if="conta?.utilizador.passwordTemporaria" class="aviso aviso--erro" data-testid="aviso-temporaria">
    {{ t('conta.passwordTemporaria') }}
  </p>

  <section class="cartao">
    <h2>{{ t('conta.nome') }}</h2>
    <form class="linha" @submit.prevent="guardarNome">
      <input id="conta-nome" v-model="nome" type="text" maxlength="60" :aria-label="t('conta.nome')" />
      <button class="btn" type="submit" :disabled="aProcessar || !online || !nome.trim()">
        {{ t('comum.guardar') }}
      </button>
    </form>
  </section>

  <section class="cartao">
    <h2>{{ t('conta.mudarPassword') }}</h2>
    <p class="fraco">{{ t('conta.mudarPasswordDescricao') }}</p>
    <form @submit.prevent="mudarPassword">
      <div class="campo">
        <label for="conta-atual">{{ t('conta.passwordAtual') }}</label>
        <input id="conta-atual" v-model="formPassword.atual" type="password" autocomplete="current-password" required />
      </div>
      <div class="linha">
        <div class="campo">
          <label for="conta-nova">{{ t('conta.passwordNova') }}</label>
          <input id="conta-nova" v-model="formPassword.nova" type="password" autocomplete="new-password" minlength="8" required />
        </div>
        <div class="campo">
          <label for="conta-confirmar">{{ t('entrar.confirmarPassword') }}</label>
          <input id="conta-confirmar" v-model="formPassword.confirmar" type="password" autocomplete="new-password" minlength="8" required />
        </div>
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar || !online">
        {{ t('conta.mudarPassword') }}
      </button>
    </form>
  </section>

  <section class="cartao">
    <h2>{{ t('conta.dispositivos') }}</h2>
    <p class="fraco">{{ t('conta.dispositivosDescricao') }}</p>
    <p v-if="!online" class="fraco">{{ t('layout.semInternet') }}</p>
    <ul v-else class="lista-itens">
      <li v-for="sessao in sessoes" :key="sessao.id" class="sessao">
        <div>
          <strong>{{ sessao.dispositivo || t('conta.dispositivoSemNome') }}</strong>
          <!-- O sistema só aparece quando o nome escolhido não é já o sistema. -->
          <span v-if="sessao.sistema && sessao.sistema !== sessao.dispositivo" class="fraco" data-testid="sessao-sistema">
            · {{ sessao.sistema }}</span>
          <span class="fraco"> · {{ sessao.browser }}</span>
          <span v-if="sessao.atual" class="badge badge--ativo">{{ t('conta.esteDispositivo') }}</span>
          <div class="fraco">{{ t('conta.ultimoAcesso', { quando: quando(sessao.visto_em) }) }}</div>
        </div>
        <button v-if="!sessao.atual" class="btn btn--perigo" type="button" @click="terminar(sessao)">
          {{ t('conta.terminar') }}
        </button>
      </li>
    </ul>
  </section>

  <section class="cartao">
    <h2>{{ t('nav.sair') }}</h2>
    <p class="fraco">{{ t('conta.sairDescricao') }}</p>
    <button class="btn btn--perigo" type="button" @click="terminarSessao">{{ t('nav.sair') }}</button>
  </section>
</template>

<style scoped>
.lista-itens {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
}

.sessao {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.6rem 0;
}

.sessao + .sessao {
  border-top: 1px solid var(--borda);
}

.badge {
  margin-left: 0.4rem;
}
</style>
