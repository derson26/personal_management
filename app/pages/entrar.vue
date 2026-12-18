<script setup lang="ts">
/**
 * Entrar / criar conta (email + password).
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
import { guardarNomeDispositivo, nomeDispositivo } from '~/composables/useConta'

definePageMeta({ layout: false })

const { t } = useI18n()
const { entrar: entrarConta, registar } = useConta()

useHead({ title: computed(() => `${t('entrar.titulo')} — Personal Management`) })

const modo = ref<'entrar' | 'registar' | 'importar'>('entrar')
const email = ref('')
const password = ref('')
const confirmarPassword = ref('')
const nome = ref('')
const dispositivo = ref('')
const pinAntigo = ref('')
const antigoEncriptado = ref(false)
const erro = ref('')
const aProcessar = ref(false)

onMounted(() => {
  dispositivo.value = nomeDispositivo()
})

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
  if (modo.value === 'registar' && password.value !== confirmarPassword.value) {
    erro.value = t('entrar.erroPasswordsDiferentes')
    return
  }
  aProcessar.value = true
  try {
    if (dispositivo.value.trim()) guardarNomeDispositivo(dispositivo.value)
    if (modo.value === 'registar') await registar(email.value, password.value, nome.value)
    else await entrarConta(email.value, password.value)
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
          @click="modo = 'entrar'"
        >
          {{ t('entrar.entrar') }}
        </button>
        <button
          type="button"
          role="tab"
          class="btn"
          :class="{ 'btn--primario': modo === 'registar' }"
          :aria-selected="modo === 'registar'"
          @click="modo = 'registar'"
        >
          {{ t('entrar.criarConta') }}
        </button>
      </div>
      <p class="fraco">{{ modo === 'entrar' ? t('entrar.subtituloEntrar') : t('entrar.subtituloRegistar') }}</p>

      <Avisos :erro="erro" />

      <form @submit.prevent="submeter">
        <div v-if="modo === 'registar'" class="campo">
          <label for="entrar-nome">{{ t('entrar.nome') }}</label>
          <input id="entrar-nome" v-model="nome" type="text" autocomplete="name" maxlength="60" />
        </div>
        <div class="campo">
          <label for="entrar-email">{{ t('entrar.email') }}</label>
          <input id="entrar-email" v-model="email" type="email" autocomplete="email" required autofocus />
        </div>
        <div class="campo">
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
        <div v-if="modo === 'registar'" class="campo">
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
        <div class="campo">
          <label for="entrar-dispositivo">{{ t('entrar.dispositivo') }}</label>
          <input id="entrar-dispositivo" v-model="dispositivo" type="text" maxlength="60" />
        </div>
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{
            aProcessar
              ? t('entrar.aProcessar')
              : modo === 'registar'
                ? t('entrar.criarConta')
                : t('entrar.entrar')
          }}
        </button>
      </form>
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
