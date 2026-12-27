<script setup lang="ts">
/**
 * Entrar (email + password) / criar conta em três passos: nome, apelido e email;
 * código recebido no email; password. O passo a meio fica guardado no dispositivo
 * porque, no telemóvel, ir ver o email pode fechar a app.
 *
 * Depois de entrar, se este dispositivo ainda tiver dados do tempo em que
 * viviam só no browser e o espaço estiver vazio, oferece-se para os importar
 * (pede o PIN antigo se a base estava protegida).
 */
import {
  consultar,
  ignorarDadosAntigos,
  importarDadosAntigos,
  verificarDadosAntigos,
} from '~/db/cliente'
import { CHAVE_REGISTO } from '~/utils/chaves'

definePageMeta({ layout: false })

const { t, lingua } = useI18n()
const { entrar: entrarConta, registar } = useConta()

useHead({ title: computed(() => `${t('entrar.titulo')} — Personal Management`) })

const modo = ref<'entrar' | 'registar' | 'importar'>('entrar')
const email = ref('')
const password = ref('')
const confirmarPassword = ref('')
const nome = ref('')
const apelido = ref('')
/** Passo de criar conta. */
const passo = ref<'dados' | 'codigo' | 'password'>('dados')
/** Token do registo a decorrer (dado pelo servidor ao enviar o código). */
const pedido = ref('')
const codigo = ref('')
const sucesso = ref('')
const pinAntigo = ref('')
const antigoEncriptado = ref(false)
const erro = ref('')
const aProcessar = ref(false)

type RegistoGuardado = { pedido: string; passo: 'codigo' | 'password'; email: string; nome: string; apelido: string; ate: number }

function guardarRegisto(minutos: number) {
  const estado = {
    pedido: pedido.value,
    passo: passo.value,
    email: email.value,
    nome: nome.value,
    apelido: apelido.value,
    ate: Date.now() + minutos * 60_000,
  }
  try {
    localStorage.setItem(CHAVE_REGISTO, JSON.stringify(estado))
  } catch {
    // sem armazenamento: só se perde o passo ao recarregar
  }
}

function esquecerRegisto() {
  passo.value = 'dados'
  pedido.value = ''
  codigo.value = ''
  password.value = ''
  confirmarPassword.value = ''
  try {
    localStorage.removeItem(CHAVE_REGISTO)
  } catch {
    // ignora
  }
}

onMounted(() => {
  try {
    const guardado = JSON.parse(localStorage.getItem(CHAVE_REGISTO) ?? 'null') as RegistoGuardado | null
    if (!guardado) return
    if (!guardado.pedido || guardado.ate < Date.now()) return esquecerRegisto()
    modo.value = 'registar'
    passo.value = guardado.passo
    pedido.value = guardado.pedido
    email.value = guardado.email
    nome.value = guardado.nome
    apelido.value = guardado.apelido
  } catch {
    esquecerRegisto()
  }
})

function escolherModo(novo: 'entrar' | 'registar') {
  modo.value = novo
  erro.value = ''
  sucesso.value = ''
}

function voltarAosDados() {
  erro.value = ''
  sucesso.value = ''
  esquecerRegisto()
}

const subtitulo = computed(() => {
  if (modo.value === 'entrar') return t('entrar.subtituloEntrar')
  if (passo.value === 'codigo') return t('entrar.subtituloCodigo', { email: email.value })
  if (passo.value === 'password') return t('entrar.subtituloPassword')
  return t('entrar.subtituloRegistar')
})

const textoBotao = computed(() => {
  if (aProcessar.value) return t('entrar.aProcessar')
  if (modo.value === 'entrar') return t('entrar.entrar')
  return t(passo.value === 'dados' ? 'conta.enviarCodigo' : passo.value === 'codigo' ? 'entrar.confirmarCodigo' : 'entrar.criarConta')
})

async function pedirCodigo() {
  const resposta = await $fetch<{ pedido: string }>('/api/conta/registar/codigo', {
    method: 'POST',
    body: { nome: nome.value, apelido: apelido.value, email: email.value, lingua: lingua.value },
  })
  pedido.value = resposta.pedido
  codigo.value = ''
  passo.value = 'codigo'
  guardarRegisto(15)
}

async function reenviarCodigo() {
  erro.value = ''
  sucesso.value = ''
  aProcessar.value = true
  try {
    await pedirCodigo()
    sucesso.value = t('conta.codigoEnviado', { email: email.value })
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function confirmarCodigo() {
  await $fetch('/api/conta/registar/confirmar', { method: 'POST', body: { pedido: pedido.value, codigo: codigo.value } })
  passo.value = 'password'
  guardarRegisto(30)
}

/** Depois de entrar: oferece a importação se houver dados antigos e o espaço estiver vazio. */
async function depoisDeEntrar() {
  try {
    const antigo = await verificarDadosAntigos()
    if (antigo.existe) {
      const contas = await consultar('SELECT COUNT(*) AS n FROM Conta')
      const planos = await consultar('SELECT COUNT(*) AS n FROM Plano')
      const vazio = Number(contas[0]?.n ?? 0) === 0 && Number(planos[0]?.n ?? 0) === 0
      if (vazio) {
        antigoEncriptado.value = antigo.encriptado
        modo.value = 'importar'
        return
      }
    }
  } catch {
    // sem dados antigos legíveis: segue para a app
  }
  await navigateTo('/')
}

async function submeter() {
  erro.value = ''
  sucesso.value = ''
  const definePassword = modo.value === 'registar' && passo.value === 'password'
  if (definePassword && password.value !== confirmarPassword.value) {
    erro.value = t('entrar.erroPasswordsDiferentes')
    return
  }
  aProcessar.value = true
  try {
    if (modo.value === 'registar') {
      if (passo.value === 'dados') return await pedirCodigo()
      if (passo.value === 'codigo') return await confirmarCodigo()
      await registar(pedido.value, password.value)
      esquecerRegisto()
    } else await entrarConta(email.value, password.value)
    password.value = ''
    confirmarPassword.value = ''
    await depoisDeEntrar()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function importar() {
  erro.value = ''
  aProcessar.value = true
  try {
    await importarDadosAntigos(antigoEncriptado.value ? pinAntigo.value : undefined)
    await navigateTo('/')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function naoImportar() {
  await ignorarDadosAntigos().catch(() => {})
  await navigateTo('/')
}
</script>

<template>
  <section class="cartao entrar">
    <h1>{{ t('marca.nome') }}</h1>

    <template v-if="modo !== 'importar'">
      <div class="entrar__abas" role="tablist">
        <button
          type="button"
          role="tab"
          class="btn"
          :class="{ 'btn--primario': modo === 'entrar' }"
          :aria-selected="modo === 'entrar'"
          @click="escolherModo('entrar')"
        >
          {{ t('entrar.entrar') }}
        </button>
        <button
          type="button"
          role="tab"
          class="btn"
          :class="{ 'btn--primario': modo === 'registar' }"
          :aria-selected="modo === 'registar'"
          @click="escolherModo('registar')"
        >
          {{ t('entrar.criarConta') }}
        </button>
      </div>
      <p v-if="modo === 'registar'" class="entrar__passo" data-testid="registo-passo">
        {{ t('entrar.passo', { n: passo === 'dados' ? 1 : passo === 'codigo' ? 2 : 3 }) }}
      </p>
      <p class="fraco" data-testid="entrar-subtitulo">{{ subtitulo }}</p>

      <Avisos :erro="erro" :sucesso="sucesso" />

      <form @submit.prevent="submeter">
        <template v-if="modo === 'registar' && passo === 'dados'">
          <div class="campo">
            <label for="entrar-nome">{{ t('entrar.nome') }}</label>
            <input id="entrar-nome" v-model="nome" type="text" autocomplete="given-name" maxlength="29" required />
          </div>
          <div class="campo">
            <label for="entrar-apelido">{{ t('entrar.apelido') }}</label>
            <input id="entrar-apelido" v-model="apelido" type="text" autocomplete="family-name" maxlength="30" required />
          </div>
        </template>
        <div v-if="modo === 'entrar' || passo === 'dados'" class="campo">
          <label for="entrar-email">{{ t('entrar.email') }}</label>
          <input id="entrar-email" v-model="email" type="email" autocomplete="email" required autofocus />
        </div>
        <div v-if="modo === 'registar' && passo === 'codigo'" class="campo">
          <label for="entrar-codigo">{{ t('conta.codigo') }}</label>
          <input
            id="entrar-codigo"
            v-model="codigo"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="7"
            pattern="\s*\d{3}\s*\d{3}\s*"
            required
          />
        </div>
        <div v-if="modo === 'entrar' || passo === 'password'" class="campo">
          <label for="entrar-password">{{ t('entrar.password') }}</label>
          <input
            id="entrar-password"
            v-model="password"
            type="password"
            :autocomplete="modo === 'registar' ? 'new-password' : 'current-password'"
            minlength="8"
            required
          />
        </div>
        <div v-if="modo === 'registar' && passo === 'password'" class="campo">
          <label for="entrar-confirmar">{{ t('entrar.confirmarPassword') }}</label>
          <input
            id="entrar-confirmar"
            v-model="confirmarPassword"
            type="password"
            autocomplete="new-password"
            minlength="8"
            required
          />
        </div>
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">{{ textoBotao }}</button>
      </form>
      <p v-if="modo === 'registar' && passo !== 'dados'" class="entrar__opcoes">
        <button class="btn-link" type="button" :disabled="aProcessar" data-testid="registo-voltar" @click="voltarAosDados">
          {{ t('entrar.mudarEmail') }}
        </button>
        <button
          v-if="passo === 'codigo'"
          class="btn-link"
          type="button"
          :disabled="aProcessar"
          data-testid="registo-reenviar"
          @click="reenviarCodigo"
        >
          {{ t('conta.reenviarCodigo') }}
        </button>
      </p>
      <p v-if="modo === 'entrar'" class="entrar__esqueci">
        <NuxtLink to="/recuperar" data-testid="esqueci-password">{{ t('entrar.esqueciPassword') }}</NuxtLink>
      </p>
      <p class="fraco entrar__nota">
        <NuxtLink to="/informacao">{{ t('nav.informacao') }}</NuxtLink>
      </p>
    </template>

    <template v-else>
      <h2>{{ t('entrar.importarTitulo') }}</h2>
      <p class="fraco">{{ t('entrar.importarDescricao') }}</p>
      <Avisos :erro="erro" />
      <form @submit.prevent="importar">
        <div v-if="antigoEncriptado" class="campo">
          <label for="entrar-pin-antigo">{{ t('entrar.pinAntigo') }}</label>
          <PinInput id="entrar-pin-antigo" v-model="pinAntigo" autocomplete="off" autofocus />
        </div>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aProcessar">
            {{ aProcessar ? t('entrar.aProcessar') : t('entrar.importar') }}
          </button>
          <button class="btn" type="button" :disabled="aProcessar" @click="naoImportar">
            {{ t('entrar.naoImportar') }}
          </button>
        </div>
      </form>
    </template>
  </section>
</template>

<style scoped>
.entrar {
  max-width: 26rem;
  margin: 2rem auto;
}

.entrar__abas {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.entrar__abas .btn {
  flex: 1;
}

.entrar__passo {
  margin: 0;
  color: var(--primaria);
  font-size: var(--letra-sm);
  font-weight: 600;
}

.entrar__opcoes {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--espaco-2) var(--espaco-4);
  margin-top: var(--espaco-3);
}

.entrar__esqueci {
  margin-top: 0.75rem;
  text-align: right;
  font-size: var(--letra-md);
}

.entrar__nota {
  margin-top: 1rem;
  text-align: center;
}
</style>
