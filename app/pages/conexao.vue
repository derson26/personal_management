<script setup lang="ts">
import {
  obterOuRegistarConexao,
  emparelharCom,
  desemparelharDe,
  guardarNome,
  estaOnline,
  type DispositivoConexao,
} from '~/composables/useConexao'

const { t, lingua } = useI18n()

useHead({ title: computed(() => `${t('conexao.titulo')} — Personal Management`) })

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
const { pares: paresGlobais, codigo: codigoPartilha } = useEstadoConexao()

function estadoDe(): 'desligado' | 'a-ligar' | 'ligado' | 'erro' {
  return conexoes.value[codigoPartilha.value]?.estado ?? 'desligado'
}

function erroDe(): string {
  return conexoes.value[codigoPartilha.value]?.erro ?? ''
}

/** Código ISO do país -> nome localizado (ex.: "PT" -> "Portugal"). */
function nomeDoPais(codigo?: string): string {
  if (!codigo) return '—'
  try {
    return new Intl.DisplayNames([lingua.value], { type: 'region' }).of(codigo) ?? codigo
  } catch {
    return codigo
  }
}

const ROTULO_ESTADO = computed<Record<string, string>>(() => ({
  'a-ligar': t('conexao.estadoALigar'),
  ligado: t('conexao.estadoLigado'),
  erro: t('conexao.estadoErro'),
  desligado: t('conexao.estadoDesligado'),
}))

/** Domínio/endereço onde a app está a correr (servidor de sinalização). */
const dominio = computed(() => window.location.host)

onMounted(async () => {
  try {
    const { dispositivo: d, pares: p } = await obterOuRegistarConexao('Dispositivo')
    dispositivo.value = d
    pares.value = p
    paresGlobais.value = p
    // Pré-preenche o nome (se já tiver um nome próprio, senão fica vazio).
    nome.value = d?.nome && d.nome !== 'Dispositivo' ? d.nome : ''
    ativarPresencaDosPares()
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
  // Re-lê o estado com a mesma lógica de recuperação do plugin (re-regista e
  // re-emparelha se o servidor perdeu o registo num deploy).
  const { pares: novos } = await obterOuRegistarConexao('Dispositivo')
  pares.value = novos
  paresGlobais.value = novos
  ativarPresencaDosPares()
}

/** Ativa a presença do grupo (para receber sincronizações automáticas). */
function ativarPresencaDosPares() {
  presenca()
}

function copiarCodigo() {
  if (!dispositivo.value) return
  navigator.clipboard.writeText(dispositivo.value.id)
  sucesso.value = t('conexao.codigoCopiado')
}

async function guardarNomeLocal() {
  if (!dispositivo.value || !nome.value.trim()) return
  aGuardarNome.value = true
  erro.value = ''
  sucesso.value = ''
  try {
    await guardarNome(dispositivo.value.id, nome.value.trim())
    dispositivo.value.nome = nome.value.trim()
    sucesso.value = t('conexao.nomeGuardado')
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
    sucesso.value = t('conexao.emparelhados')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function remover(par: DispositivoConexao) {
  if (!dispositivo.value) return
  if (!(await confirmar(t('conexao.confirmarRemover', { nome: par.nome, id: par.id })))) return

  erro.value = ''
  sucesso.value = ''
  try {
    await desemparelharDe(dispositivo.value.id, par.id)
    removerSala()
    await atualizarEstado()
    sucesso.value = t('conexao.removido')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

function sincronizarCom() {
  sincronizar()
}

function sincronizarTodos() {
  sincronizar()
}
</script>

<template>
  <section>
    <h1>{{ t('conexao.titulo') }}</h1>
    <p class="fraco">{{ t('conexao.descricao') }}</p>
    <p class="fraco">
      {{ t('conexao.aCorrer') }} <strong>{{ dominio }}</strong>
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <h2>{{ t('conexao.teuCodigo') }}</h2>
    <p class="fraco">{{ t('conexao.partilhaCodigo') }}</p>
    <div class="linha">
      <code class="codigo-conexao">{{ dispositivo?.id ?? '…' }}</code>
      <button class="btn" type="button" :disabled="!dispositivo" @click="copiarCodigo">
        {{ t('conexao.copiar') }}
      </button>
    </div>
    <div class="campo" style="margin-top: 0.75rem">
      <label for="conexao-nome">{{ t('conexao.teuNome') }}</label>
      <div class="linha">
        <input
          id="conexao-nome"
          v-model="nome"
          type="text"
          autocomplete="off"
          :placeholder="t('conexao.placeholderNome')"
          maxlength="40"
        />
        <button
          class="btn"
          type="button"
          :disabled="!dispositivo || !nome.trim() || aGuardarNome"
          @click="guardarNomeLocal"
        >
          {{ aGuardarNome ? t('conexao.aGuardar') : t('conexao.guardar') }}
        </button>
      </div>
    </div>
  </section>

  <section class="cartao">
    <h2>{{ t('conexao.emparelhar') }}</h2>
    <form @submit.prevent="emparelhar">
      <div class="campo">
        <label for="conexao-codigo">{{ t('conexao.codigoOutro') }}</label>
        <input
          id="conexao-codigo"
          v-model="codigo"
          type="text"
          autocomplete="off"
          :placeholder="t('conexao.placeholderCodigo')"
          style="text-transform: uppercase"
        />
      </div>
      <button class="btn btn--primario" type="submit" :disabled="aProcessar || !codigo.trim()">
        {{ aProcessar ? t('conexao.aEmparelhar') : t('conexao.emparelharBtn') }}
      </button>
    </form>
  </section>

  <section class="cartao">
    <h2>{{ t('conexao.dispositivosLigados') }}</h2>
    <p v-if="!pares.length" class="fraco">{{ t('conexao.semDispositivos') }}</p>

    <ul v-if="pares.length" class="lista-base">
      <li v-for="par in pares" :key="par.id" class="conexao-par">
        <div class="conexao-par__info">
          <span
            class="presenca"
            :class="estaOnline(par) ? 'presenca--online' : 'presenca--offline'"
            :title="estaOnline(par) ? t('conexao.online') : t('conexao.offline')"
            role="img"
            :aria-label="estaOnline(par) ? t('conexao.online') : t('conexao.offline')"
          ></span>
          <strong>{{ par.nome }}</strong>
          <span class="fraco">({{ par.id }})</span>
          <span class="badge" :class="estadoDe() === 'ligado' ? 'badge--ativo' : 'badge--arquivado'">
            {{ ROTULO_ESTADO[estadoDe()] }}
          </span>
          <span v-if="erroDe()" class="fraco" style="color: var(--erro)">{{ erroDe() }}</span>
        </div>
        <dl class="conexao-par__meta">
          <div>
            <dt>{{ t('conexao.browser') }}</dt>
            <dd>{{ par.browser || '—' }}</dd>
          </div>
          <div>
            <dt>{{ t('conexao.ip') }}</dt>
            <dd>{{ par.ip || '—' }}</dd>
          </div>
          <div>
            <dt>{{ t('conexao.pais') }}</dt>
            <dd>{{ nomeDoPais(par.pais) }}</dd>
          </div>
        </dl>
        <div class="acoes">
          <button class="btn btn--primario" type="button" @click="sincronizarCom">
            {{ t('conexao.sincronizar') }}
          </button>
          <button class="btn btn--perigo" type="button" @click="remover(par)">
            {{ t('conexao.remover') }}
          </button>
        </div>
      </li>
    </ul>

    <div v-if="pares.length" class="acoes" style="margin-top: 1rem">
      <button class="btn" type="button" @click="sincronizarTodos">
        {{ t('conexao.sincronizarTodos') }}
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

.conexao-par__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.25rem;
  margin: 0;
}

.conexao-par__meta > div {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.conexao-par__meta dt {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--texto-fraco);
}

.conexao-par__meta dd {
  margin: 0;
  color: var(--texto);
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
