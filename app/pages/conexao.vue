<script setup lang="ts">
import {
  obterOuRegistarDispositivo,
  obterEstado,
  emparelharCom,
  type DispositivoConexao,
} from '~/composables/useConexao'

useHead({ title: 'Conexão — Personal Management' })

const dispositivo = ref<DispositivoConexao | null>(null)
const par = ref<DispositivoConexao | null>(null)
const codigo = ref('')
const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const intervalo = ref<number | null>(null)

const { estado: estadoSync, erro: erroSync, sincronizar, parar } = useSync()
const { emparelhado: emparelhadoGlobal } = useEstadoConexao()

const sala = computed(() => {
  if (!dispositivo.value || !par.value) return ''
  return [dispositivo.value.id, par.value.id].sort().join(':')
})

const souIniciador = computed(() => {
  if (!dispositivo.value || !par.value) return false
  return dispositivo.value.id < par.value.id
})

const rotuloEstadoSync = computed(() => {
  switch (estadoSync.value) {
    case 'a-ligar':
      return 'A ligar…'
    case 'ligado':
      return 'Ligado'
    case 'erro':
      return 'Erro'
    default:
      return 'Desligado'
  }
})

onMounted(async () => {
  try {
    dispositivo.value = await obterOuRegistarDispositivo('Dispositivo')
    await atualizarEstado()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }

  // Verifica periodicamente se o outro dispositivo já emparelhou (para este lado
  // ver o par sem precisar de recarregar).
  intervalo.value = window.setInterval(async () => {
    if (dispositivo.value && !par.value) {
      try {
        await atualizarEstado()
      } catch {
        // silencioso
      }
    }
  }, 5000)
})

onUnmounted(() => {
  if (intervalo.value) window.clearInterval(intervalo.value)
})

async function atualizarEstado() {
  if (!dispositivo.value) return
  par.value = (await obterEstado(dispositivo.value.id)).par
  emparelhadoGlobal.value = !!par.value
}

function copiarCodigo() {
  if (!dispositivo.value) return
  navigator.clipboard.writeText(dispositivo.value.id)
  sucesso.value = 'Código copiado.'
}

async function emparelhar() {
  erro.value = ''
  sucesso.value = ''
  const id = dispositivo.value?.id
  if (!id || !codigo.value.trim()) return

  aProcessar.value = true
  try {
    await emparelharCom(id, codigo.value.trim())
    await atualizarEstado()
    codigo.value = ''
    sucesso.value = 'Dispositivos emparelhados.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

function sincronizarAgora() {
  if (!sala.value) return
  sincronizar(sala.value, souIniciador.value)
}
</script>

<template>
  <section>
    <h1>Conexão</h1>
    <p class="fraco">
      Sincroniza os teus dados com outro dispositivo, diretamente entre os dois
      (P2P). O servidor só faz o aperto de mão inicial.
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <h2>O teu código</h2>
    <p class="fraco">Partilha este código com a pessoa com quem queres sincronizar.</p>
    <div class="linha">
      <code class="codigo-conexao">{{ dispositivo?.id ?? '…' }}</code>
      <button class="btn" type="button" :disabled="!dispositivo" @click="copiarCodigo">Copiar</button>
    </div>
  </section>

  <section class="cartao">
    <h2>Emparelhar com outro dispositivo</h2>
    <form @submit.prevent="emparelhar">
      <div class="campo">
        <label for="conexao-codigo">Código do outro dispositivo</label>
        <input
          id="conexao-codigo"
          v-model="codigo"
          type="text"
          autocomplete="off"
          placeholder="ex.: A1B2C3"
          style="text-transform: uppercase"
        />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar || !codigo.trim()">
        {{ aProcessar ? 'A emparelhar…' : 'Emparelhar' }}
      </button>
    </form>
  </section>

  <section class="cartao">
    <h2>Dispositivo ligado</h2>
    <p v-if="par">
      Estás emparelhado com <strong>{{ par.nome }}</strong>
      <span class="fraco">({{ par.id }})</span>.
    </p>
    <p v-else class="fraco">Ainda não tens nenhum dispositivo emparelhado.</p>
  </section>

  <section v-if="par" class="cartao">
    <div class="cartao__topo">
      <h2>Sincronizar</h2>
      <span class="badge" :class="estadoSync === 'ligado' ? 'badge--ativo' : 'badge--arquivado'">
        {{ rotuloEstadoSync }}
      </span>
    </div>
    <p class="fraco">
      Ambos os dispositivos devem estar nesta página e premir «Sincronizar». Os
      dados são transferidos diretamente entre os dois (P2P).
    </p>
    <Avisos :erro="erroSync" />
    <div class="acoes">
      <button
        class="btn btn--primario"
        type="button"
        :disabled="estadoSync === 'a-ligar' || estadoSync === 'ligado'"
        @click="sincronizarAgora"
      >
        {{ estadoSync === 'ligado' ? 'Ligado' : 'Sincronizar' }}
      </button>
      <button
        v-if="estadoSync === 'ligado' || estadoSync === 'a-ligar'"
        class="btn"
        type="button"
        @click="parar"
      >
        Parar
      </button>
    </div>
  </section>
</template>

<style scoped>
.codigo-conexao {
  font-size: 1.4rem;
  letter-spacing: 0.15em;
  padding: 0.3rem 0.6rem;
}
</style>
