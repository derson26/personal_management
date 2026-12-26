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
    return new Date(iso).toLocaleString(lingua.value)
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

/**
 * Sem a password atual: envia um código de 6 dígitos para o email da conta e
 * define a nova password com ele (`/api/conta/password-codigo`).
 */
const modoCodigo = ref(false)
const codigoEnviado = ref(false)
const formCodigo = reactive({ codigo: '', nova: '', confirmar: '' })

function abrirModoCodigo(abrir: boolean) {
  limparAvisos()
  modoCodigo.value = abrir
  codigoEnviado.value = false
  formCodigo.codigo = ''
  formCodigo.nova = ''
  formCodigo.confirmar = ''
}

async function enviarCodigo() {
  limparAvisos()
  aProcessar.value = true
  try {
    await $fetch('/api/conta/password-codigo', { method: 'POST', body: { lingua: lingua.value } })
    codigoEnviado.value = true
    sucesso.value = t('conta.codigoEnviado', { email: conta.value?.utilizador.email ?? '' })
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function confirmarCodigo() {
  limparAvisos()
  if (formCodigo.nova !== formCodigo.confirmar) {
    erro.value = t('entrar.erroPasswordsDiferentes')
    return
  }
  aProcessar.value = true
  try {
    await $fetch('/api/conta/password-codigo/confirmar', {
      method: 'POST',
      body: { codigo: formCodigo.codigo, nova: formCodigo.nova },
    })
    const eraTemporaria = conta.value?.utilizador.passwordTemporaria === true
    abrirModoCodigo(false)
    sucesso.value = t('conta.passwordAlterada')
    await atualizarConta()
    await carregarSessoes()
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

  <Avisos v-if="!modoCodigo" :erro="erro" :sucesso="sucesso" />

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
    <template v-if="!modoCodigo">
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
      <p class="conta__esqueci">
        <button class="btn-link" type="button" :disabled="!online" data-testid="esqueci-password-atual" @click="abrirModoCodigo(true)">
          {{ t('conta.esqueciPasswordAtual') }}
        </button>
      </p>
    </template>
    <div v-else data-testid="password-por-codigo">
      <Avisos :erro="erro" :sucesso="sucesso" />
      <p class="fraco">{{ t('conta.codigoDescricao', { email: conta?.utilizador.email ?? '' }) }}</p>
      <button
        v-if="!codigoEnviado"
        class="btn btn--primario"
        type="button"
        :disabled="aProcessar || !online"
        data-testid="enviar-codigo"
        @click="enviarCodigo"
      >
        {{ aProcessar ? t('entrar.aProcessar') : t('conta.enviarCodigo') }}
      </button>
      <form v-else @submit.prevent="confirmarCodigo">
        <div class="campo">
          <label for="conta-codigo">{{ t('conta.codigo') }}</label>
          <input
            id="conta-codigo"
            v-model="formCodigo.codigo"
            class="conta__codigo"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxlength="7"
            required
          />
        </div>
        <div class="linha">
          <div class="campo">
            <label for="conta-codigo-nova">{{ t('conta.passwordNova') }}</label>
            <input id="conta-codigo-nova" v-model="formCodigo.nova" type="password" autocomplete="new-password" minlength="8" required />
          </div>
          <div class="campo">
            <label for="conta-codigo-confirmar">{{ t('entrar.confirmarPassword') }}</label>
            <input id="conta-codigo-confirmar" v-model="formCodigo.confirmar" type="password" autocomplete="new-password" minlength="8" required />
          </div>
        </div>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aProcessar || !online" data-testid="confirmar-codigo">
            {{ aProcessar ? t('entrar.aProcessar') : t('conta.definirPassword') }}
          </button>
          <button class="btn" type="button" :disabled="aProcessar || !online" data-testid="reenviar-codigo" @click="enviarCodigo">
            {{ t('conta.reenviarCodigo') }}
          </button>
        </div>
      </form>
      <p class="conta__esqueci">
        <button class="btn-link" type="button" data-testid="cancelar-codigo" @click="abrirModoCodigo(false)">
          {{ t('conta.usarPasswordAtual') }}
        </button>
      </p>
    </div>
  </section>

  <NotificacoesPush />

  <section class="cartao">
    <h2>{{ t('conta.dispositivos') }}</h2>
    <p class="fraco">{{ t('conta.dispositivosDescricao') }}</p>
    <p v-if="!online" class="fraco">{{ t('layout.semInternet') }}</p>
    <ul v-else class="lista" style="margin-top: 0.5rem">
      <!-- Mesmo formato dos cartões da página Admin: nome, sistema · browser, datas e ações. -->
      <li v-for="sessao in sessoes" :key="sessao.id" class="item" data-testid="sessao-dispositivo">
        <span class="item__principal">
          <span>
            {{ sessao.dispositivo || t('conta.dispositivoSemNome') }}
            <span v-if="sessao.atual" class="badge badge--ativo">{{ t('conta.esteDispositivo') }}</span>
          </span>
          <small data-testid="sessao-sistema">
            {{ [sessao.sistema, sessao.browser].filter(Boolean).join(' · ') }}
          </small>
          <small class="fraco">
            {{ t('conta.criada', { quando: quando(sessao.criado_em) }) }} ·
            {{ t('conta.ultimoAcesso', { quando: quando(sessao.visto_em) }) }}
          </small>
        </span>
        <div v-if="!sessao.atual" class="acoes">
          <button class="btn btn--pequeno btn--perigo" type="button" @click="terminar(sessao)">
            {{ t('conta.terminar') }}
          </button>
        </div>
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
.badge {
  margin-left: 0.4rem;
}

.conta__esqueci {
  margin: 0.75rem 0 0;
}

.btn-link {
  background: none;
  border: none;
  padding: 0;
  color: var(--primaria);
  text-decoration: underline;
  cursor: pointer;
  font: inherit;
}

.btn-link:disabled {
  opacity: 0.5;
  cursor: default;
}

.conta__codigo {
  max-width: 10rem;
  font-family: monospace;
  font-size: var(--letra-lg);
  letter-spacing: 0.3em;
}
</style>
