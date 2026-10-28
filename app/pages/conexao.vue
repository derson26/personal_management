<script setup lang="ts">
import {
  obterOuRegistarDispositivo,
  obterEstado,
  emparelharCom,
  desemparelharDe,
  guardarNome,
  estaOnline,
  type DispositivoConexao,
} from '~/composables/useConexao'

useHead({ title: 'Conexão — Personal Management' })

const dispositivo = ref<DispositivoConexao | null>(null)
const pares = ref<DispositivoConexao[]>([])
const codigo = ref('')
const nome = ref('')
const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const aGuardarNome = ref(false)
const intervalo = ref<number | null>(null)

const { conexoes, presenca, sincronizar, remover: removerSala } = useSync()
const { pares: paresGlobais } = useEstadoConexao()

function salaDe(par: DispositivoConexao): string {
  if (!dispositivo.value) return ''
  return [dispositivo.value.id, par.id].sort().join(':')
}

function souIniciadorDe(par: DispositivoConexao): boolean {
  if (!dispositivo.value) return false
  return dispositivo.value.id < par.id
}

function estadoDe(par: DispositivoConexao): 'desligado' | 'a-ligar' | 'ligado' | 'erro' {
  return conexoes.value[salaDe(par)]?.estado ?? 'desligado'
}

function erroDe(par: DispositivoConexao): string {
  return conexoes.value[salaDe(par)]?.erro ?? ''
}

const ROTULO_ESTADO: Record<string, string> = {
  'a-ligar': 'A sincronizar…',
  ligado: 'Sincronizado',
  erro: 'Erro',
  desligado: 'Desligado',
}

/** Domínio/endereço onde a app está a correr (servidor de sinalização). */
const dominio = computed(() => window.location.host)

onMounted(async () => {
  try {
    dispositivo.value = await obterOuRegistarDispositivo('Dispositivo')
    // Pré-preenche o nome (se já tiver um nome próprio, senão fica vazio).
    nome.value = dispositivo.value.nome && dispositivo.value.nome !== 'Dispositivo'
      ? dispositivo.value.nome
      : ''
    await atualizarEstado()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }

  // Verifica periodicamente novos emparelhamentos (o outro lado pode emparelhar).
  intervalo.value = window.setInterval(async () => {
    if (dispositivo.value) {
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
  const estado = await obterEstado(dispositivo.value.id)
  pares.value = estado.pares ?? []
  paresGlobais.value = pares.value

  // Ativa a presença de cada par (para receber sincronizações automáticas).
  for (const par of pares.value) {
    presenca(salaDe(par), souIniciadorDe(par))
  }
}

function copiarCodigo() {
  if (!dispositivo.value) return
  navigator.clipboard.writeText(dispositivo.value.id)
  sucesso.value = 'Código copiado.'
}

async function guardarNomeLocal() {
  if (!dispositivo.value || !nome.value.trim()) return
  aGuardarNome.value = true
  erro.value = ''
  sucesso.value = ''
  try {
    await guardarNome(dispositivo.value.id, nome.value.trim())
    dispositivo.value.nome = nome.value.trim()
    sucesso.value = 'Nome guardado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aGuardarNome.value = false
  }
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

async function remover(par: DispositivoConexao) {
  if (!dispositivo.value) return
  if (!(await confirmar(`Deixar de partilhar dados com ${par.nome} (${par.id})?`))) return

  erro.value = ''
  sucesso.value = ''
  try {
    await desemparelharDe(dispositivo.value.id, par.id)
    removerSala(salaDe(par))
    await atualizarEstado()
    sucesso.value = 'Emparelhamento removido.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

function sincronizarCom(par: DispositivoConexao) {
  const sala = salaDe(par)
  if (sala) sincronizar(sala, souIniciadorDe(par))
}

function sincronizarTodos() {
  for (const par of pares.value) {
    const sala = salaDe(par)
    if (sala) sincronizar(sala, souIniciadorDe(par))
  }
}
</script>

<template>
  <section>
    <h1>Conexão</h1>
    <p class="fraco">
      Sincroniza os teus dados com outros dispositivos através de uma base central
      encriptada ponta-a-ponta (o servidor guarda os eventos cifrados e não os lê).
    </p>
    <p class="fraco">
      A correr em <strong>{{ dominio }}</strong>
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <h2>O teu código</h2>
    <p class="fraco">Partilha este código com quem queres sincronizar.</p>
    <div class="linha">
      <code class="codigo-conexao">{{ dispositivo?.id ?? '…' }}</code>
      <button class="btn" type="button" :disabled="!dispositivo" @click="copiarCodigo">Copiar</button>
    </div>
    <div class="campo" style="margin-top: 0.75rem">
      <label for="conexao-nome">O teu nome</label>
      <div class="linha">
        <input
          id="conexao-nome"
          v-model="nome"
          type="text"
          autocomplete="off"
          placeholder="ex.: João"
          maxlength="40"
        />
        <button
          class="btn"
          type="button"
          :disabled="!dispositivo || !nome.trim() || aGuardarNome"
          @click="guardarNomeLocal"
        >
          {{ aGuardarNome ? 'A guardar…' : 'Guardar' }}
        </button>
      </div>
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
    <h2>Dispositivos ligados</h2>
    <p v-if="!pares.length" class="fraco">Ainda não tens nenhum dispositivo emparelhado.</p>

    <ul v-else class="lista-base">
      <li v-for="par in pares" :key="par.id" class="conexao-par">
        <div class="conexao-par__info">
          <span
            class="presenca"
            :class="estaOnline(par) ? 'presenca--online' : 'presenca--offline'"
            :title="estaOnline(par) ? 'Online' : 'Offline'"
            role="img"
            :aria-label="estaOnline(par) ? 'Online' : 'Offline'"
          ></span>
          <strong>{{ par.nome }}</strong>
          <span class="fraco">({{ par.id }})</span>
          <span class="badge" :class="estadoDe(par) === 'ligado' ? 'badge--ativo' : 'badge--arquivado'">
            {{ ROTULO_ESTADO[estadoDe(par)] }}
          </span>
          <span v-if="erroDe(par)" class="fraco" style="color: var(--perigo)">{{ erroDe(par) }}</span>
        </div>
        <div class="acoes">
          <button class="btn btn--primario" type="button" @click="sincronizarCom(par)">
            Sincronizar
          </button>
          <button class="btn btn--perigo" type="button" @click="remover(par)">Remover</button>
        </div>
      </li>
    </ul>

    <div v-if="pares.length" class="acoes" style="margin-top: 1rem">
      <button class="btn" type="button" @click="sincronizarTodos">Sincronizar todos</button>
    </div>
  </section>
</template>

<style scoped>
.codigo-conexao {
  font-size: 1.4rem;
  letter-spacing: 0.15em;
  padding: 0.3rem 0.6rem;
}

/* Em ecrãs pequenos o código e o botão "Copiar" empilham — dá espaço entre eles. */
.linha {
  gap: 0.6rem;
}

.conexao-par {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.75rem 0;
}

.conexao-par + .conexao-par {
  border-top: 1px solid var(--borda);
}

.conexao-par__info {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.presenca {
  width: 0.65rem;
  height: 0.65rem;
  border-radius: 50%;
  flex: none;
}

.presenca--online {
  background: var(--ok);
  box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.22);
}

.presenca--offline {
  background: var(--erro);
}
</style>
