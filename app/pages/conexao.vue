<script setup lang="ts">
import {
  obterOuRegistarConexao,
  emparelharCom,
  desemparelharDe,
  guardarNome,
  estaOnline,
  registarChavePublica,
  enviarChaveCifrada,
  gerarConvite,
  verificarChavePar,
  confiarNovaChave,
  type DispositivoConexao,
  type EstadoChavePar,
} from '~/composables/useConexao'
import { impressaoDigital } from '~/db/chave-dispositivo'
import {
  obterChaveSync,
  gerarChaveSync,
  definirChaveSync,
  obterChavePublica,
  partilharChaveSync,
  importarChaveSyncPartilhada,
} from '~/db/cliente'
import { ehChaveSyncValida } from '~/db/chave-sync'
import QRCode from 'qrcode'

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

const chaveSync = ref('')
const chaveSyncInput = ref('')
const aGerarChave = ref(false)
const aGuardarChave = ref(false)
const aLerQr = ref(false)
const qrDataUrl = ref('')

// Convite de emparelhamento (uso único, com validade) gerado por este dispositivo.
const convite = ref<{ codigo: string; expira_em: string } | null>(null)
const aGerarConvite = ref(false)

// Impressões digitais das chaves públicas (a deste dispositivo e as dos pares)
// e o estado da chave de cada par face à que ficou fixada no emparelhamento.
const minhaImpressao = ref('')
const impressoes = ref<Record<string, string>>({})
const estadosChave = ref<Record<string, EstadoChavePar>>({})

async function atualizarImpressoes() {
  const novas: Record<string, string> = {}
  const estados: Record<string, EstadoChavePar> = {}
  for (const par of pares.value) {
    estados[par.id] = verificarChavePar(par)
    if (par.chave_publica) {
      try {
        novas[par.id] = await impressaoDigital(par.chave_publica)
      } catch {
        // chave mal formada: fica sem impressão digital
      }
    }
  }
  impressoes.value = novas
  estadosChave.value = estados
}

watch(pares, () => atualizarImpressoes(), { deep: true })

/** Formata a hora de validade do convite na língua atual. */
const validadeConvite = computed(() => {
  if (!convite.value) return ''
  try {
    return new Intl.DateTimeFormat(lingua.value, { hour: '2-digit', minute: '2-digit' }).format(
      new Date(convite.value.expira_em),
    )
  } catch {
    return ''
  }
})

// Gera o QR code da chave para o outro dispositivo ler com a câmara.
watch(chaveSync, async (chave) => {
  if (!chave) {
    qrDataUrl.value = ''
    return
  }
  try {
    qrDataUrl.value = await QRCode.toDataURL(chave, { width: 280, margin: 1 })
  } catch {
    qrDataUrl.value = ''
  }
}, { immediate: true })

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

/** Emparelhado mas sem chave de sincronização neste dispositivo. */
const semChave = computed(() => pares.value.length > 0 && !chaveSync.value)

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
    // Regista a chave pública para os pares poderem partilhar a chave de forma automática.
    await registarChavePublicaLocal()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }

  // Carrega a chave de sincronização (se já existir).
  try {
    chaveSync.value = (await obterChaveSync()) ?? ''
  } catch {
    // sem chave (ou base bloqueada) — o utilizador pode gerar/importar abaixo
  }

  // Importa uma chave partilhada por um par (se ainda não tivermos chave).
  await importarChavePendente(dispositivo.value)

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
  const { dispositivo: d, pares: novos } = await obterOuRegistarConexao('Dispositivo')
  dispositivo.value = d
  pares.value = novos
  paresGlobais.value = novos
  ativarPresencaDosPares()
  await importarChavePendente(d)
  await partilharChaveComPares()
}

/** Regista a chave pública deste dispositivo no servidor (para partilha automática). */
async function registarChavePublicaLocal() {
  if (!dispositivo.value) return
  try {
    const publica = await obterChavePublica()
    if (publica) {
      minhaImpressao.value = await impressaoDigital(publica)
      await registarChavePublica(publica)
    }
  } catch {
    // silencioso — o par pode importar a chave manualmente
  }
}

/** Se o par partilhou a chave connosco, decifra e guarda (uma única vez). */
async function importarChavePendente(d: DispositivoConexao | null) {
  if (!d?.chave_sync_cifrada || chaveSync.value) return
  try {
    await importarChaveSyncPartilhada(d.chave_sync_cifrada)
    chaveSync.value = (await obterChaveSync()) ?? ''
    sucesso.value = t('conexao.chaveRecebida')
    sincronizar()
  } catch {
    // a chave cifrada pode ser de outra altura ou inválida — mantém o estado
  }
}

/** Pares com quem já partilhámos a chave (para não repetir a cada poll). */
const jaPartilhada = ref<Set<string>>(new Set())

/**
 * Partilha a chave de sincronização (cifrada com a chave pública de cada par)
 * com os pares que ainda não a receberam. Idempotente: o relé do servidor só
 * guarda o blob cifrado, e re-partilhar não faz mal.
 */
async function partilharChaveComPares() {
  if (!chaveSync.value || !dispositivo.value) return
  for (const par of pares.value) {
    if (!par.chave_publica || jaPartilhada.value.has(par.id)) continue
    // Só partilha com a chave fixada no emparelhamento: se mudou, pode ser
    // alguém a tentar receber a chave de sincronização no lugar do par.
    if (verificarChavePar(par) !== 'confiavel') continue
    try {
      const cifrado = await partilharChaveSync(par.chave_publica)
      await enviarChaveCifrada(par.id, cifrado)
      jaPartilhada.value = new Set(jaPartilhada.value).add(par.id)
      sucesso.value = t('conexao.chavePartilhada')
    } catch {
      // silencioso — o poll seguinte tenta de novo (ou o par importa manualmente)
    }
  }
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
    await guardarNome(nome.value.trim())
    dispositivo.value.nome = nome.value.trim()
    sucesso.value = t('conexao.nomeGuardado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aGuardarNome.value = false
  }
}

async function gerarChave() {
  erro.value = ''
  sucesso.value = ''
  aGerarChave.value = true
  try {
    chaveSync.value = await gerarChaveSync()
    sucesso.value = t('conexao.chaveGerada')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aGerarChave.value = false
  }
}

async function guardarChave() {
  erro.value = ''
  sucesso.value = ''
  const valor = chaveSyncInput.value.trim()
  if (!ehChaveSyncValida(valor)) {
    erro.value = t('conexao.chaveInvalida')
    return
  }
  aGuardarChave.value = true
  try {
    await definirChaveSync(valor)
    chaveSync.value = valor.toLowerCase()
    chaveSyncInput.value = ''
    sucesso.value = t('conexao.chaveGuardada')
    sincronizar()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aGuardarChave.value = false
  }
}

function copiarChave() {
  if (!chaveSync.value) return
  navigator.clipboard.writeText(chaveSync.value)
  sucesso.value = t('conexao.chaveCopiada')
}

/** Importa a chave (hex) e devolve true em caso de sucesso. */
async function importarChave(texto: string): Promise<boolean> {
  const chave = texto.trim().toLowerCase()
  if (!ehChaveSyncValida(chave)) {
    erro.value = t('conexao.chaveInvalida')
    return false
  }
  try {
    await definirChaveSync(chave)
    chaveSync.value = chave
    sucesso.value = t('conexao.chaveGuardada')
    sincronizar()
    return true
  } catch (e) {
    erro.value = mensagemDeErro(e)
    return false
  }
}

/** Importa a chave lida por QR code (a câmara devolve o texto). */
async function importarChaveQr(texto: string) {
  aLerQr.value = false
  await importarChave(texto)
}

/** Importa a chave diretamente do clipboard (útil entre dois computadores). */
async function colarChave() {
  erro.value = ''
  sucesso.value = ''
  try {
    const texto = await navigator.clipboard.readText()
    if (await importarChave(texto)) chaveSyncInput.value = ''
  } catch {
    erro.value = t('conexao.erroClipboard')
  }
}

async function criarConvite() {
  erro.value = ''
  sucesso.value = ''
  aGerarConvite.value = true
  try {
    convite.value = await gerarConvite()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aGerarConvite.value = false
  }
}

function copiarConvite() {
  if (!convite.value) return
  navigator.clipboard.writeText(convite.value.codigo)
  sucesso.value = t('conexao.conviteCopiado')
}

/** Aceita a nova chave de um par (o utilizador comparou a impressão digital). */
async function confiarChave(par: DispositivoConexao) {
  confiarNovaChave(par)
  jaPartilhada.value = new Set([...jaPartilhada.value].filter((id) => id !== par.id))
  await atualizarImpressoes()
  sucesso.value = t('conexao.chaveConfiada')
  await partilharChaveComPares()
}

async function emparelhar() {
  erro.value = ''
  sucesso.value = ''
  if (!dispositivo.value || !codigo.value.trim()) return

  aProcessar.value = true
  try {
    await emparelharCom(codigo.value.trim())
    await atualizarEstado()
    codigo.value = ''
    sincronizar()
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
    await desemparelharDe(par.id)
    removerSala()
    await atualizarEstado()
    sucesso.value = t('conexao.removido')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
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

  <section v-if="semChave" class="cartao" style="border-color: var(--erro)">
    <p class="fraco" style="margin: 0; color: var(--erro)">
      ⚠️ {{ t('conexao.semChaveAviso') }}
    </p>
  </section>

  <section class="cartao">
    <h2>{{ t('conexao.teuCodigo') }}</h2>
    <p class="fraco">{{ t('conexao.partilhaCodigo') }}</p>
    <div class="linha">
      <code class="codigo-conexao">{{ dispositivo?.id ?? '…' }}</code>
      <button class="btn" type="button" :disabled="!dispositivo" @click="copiarCodigo">
        {{ t('conexao.copiar') }}
      </button>
    </div>
    <p v-if="minhaImpressao" class="fraco impressao">
      {{ t('conexao.impressaoDigital') }}: <code>{{ minhaImpressao }}</code>
      <br />
      <small>{{ t('conexao.impressaoDigitalAjuda') }}</small>
    </p>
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
    <h2>{{ t('conexao.convidar') }}</h2>
    <p class="fraco">{{ t('conexao.convidarDescricao') }}</p>
    <div v-if="convite" class="linha">
      <code class="codigo-conexao codigo-convite">{{ convite.codigo }}</code>
      <button class="btn" type="button" @click="copiarConvite">{{ t('conexao.copiar') }}</button>
    </div>
    <p v-if="convite" class="fraco">{{ t('conexao.conviteValidoAte', { hora: validadeConvite }) }}</p>
    <button
      id="gerar-convite"
      class="btn"
      type="button"
      :disabled="!dispositivo || aGerarConvite"
      @click="criarConvite"
    >
      {{ aGerarConvite ? t('conexao.aGerar') : t('conexao.gerarConvite') }}
    </button>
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
    <h2>{{ t('conexao.chaveSync') }}</h2>
    <p class="fraco">{{ t('conexao.chaveSyncDescricao') }}</p>

    <div v-if="chaveSync" class="chave-sync">
      <img
        v-if="qrDataUrl"
        :src="qrDataUrl"
        class="chave-sync__qr"
        :alt="t('conexao.qrAlt')"
      />
      <div class="linha">
        <code class="codigo-conexao codigo-chave-sync">{{ chaveSync }}</code>
        <button class="btn" type="button" @click="copiarChave">
          {{ t('conexao.copiar') }}
        </button>
      </div>
    </div>
    <button v-else class="btn" type="button" :disabled="aGerarChave" @click="gerarChave">
      {{ aGerarChave ? t('conexao.aGerar') : t('conexao.gerarChave') }}
    </button>

    <div class="campo" style="margin-top: 0.75rem">
      <div class="linha">
        <button class="btn" type="button" @click="aLerQr = true">
          📷 {{ t('conexao.lerQr') }}
        </button>
        <button class="btn" type="button" @click="colarChave">
          📋 {{ t('conexao.colar') }}
        </button>
      </div>
    </div>

    <div class="campo" style="margin-top: 0.75rem">
      <label for="conexao-chave">{{ t('conexao.chaveSyncOutro') }}</label>
      <div class="linha">
        <input
          id="conexao-chave"
          v-model="chaveSyncInput"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :placeholder="t('conexao.placeholderChaveSync')"
        />
        <button
          class="btn"
          type="button"
          :disabled="!chaveSyncInput.trim() || aGuardarChave"
          @click="guardarChave"
        >
          {{ aGuardarChave ? t('conexao.aGuardar') : t('conexao.importarChave') }}
        </button>
      </div>
    </div>
  </section>

  <LeitorQr v-if="aLerQr" @detetado="importarChaveQr" @fechar="aLerQr = false" />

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
          <div v-if="impressoes[par.id]">
            <dt>{{ t('conexao.impressaoDigital') }}</dt>
            <dd><code>{{ impressoes[par.id] }}</code></dd>
          </div>
          <div>
            <dt>{{ t('conexao.pais') }}</dt>
            <dd>{{ nomeDoPais(par.pais) }}</dd>
          </div>
        </dl>
        <p v-if="estadosChave[par.id] === 'alterada'" class="fraco" style="color: var(--erro); margin: 0">
          ⚠️ {{ t('conexao.chaveAlterada') }}
        </p>
        <div class="acoes">
          <button
            v-if="estadosChave[par.id] === 'alterada'"
            class="btn"
            type="button"
            @click="confiarChave(par)"
          >
            {{ t('conexao.confiarChave') }}
          </button>
          <button class="btn btn--perigo" type="button" @click="remover(par)">
            {{ t('conexao.remover') }}
          </button>
        </div>
      </li>
    </ul>

  </section>
</template>

<style scoped>
.codigo-conexao {
  font-size: 1.4rem;
  letter-spacing: 0.15em;
  padding: 0.3rem 0.6rem;
}

.impressao code {
  font-size: 0.8rem;
  word-break: break-all;
}

/* A chave de sincronização (64 hex) é longa: reduz a fonte e quebra em ecrãs pequenos. */
.codigo-chave-sync {
  font-size: 0.8rem;
  letter-spacing: 0.03em;
  word-break: break-all;
  overflow-wrap: anywhere;
  flex: 1;
}

/* QR code da chave: centrado, com fundo branco para boa leitura. */
.chave-sync {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.chave-sync__qr {
  width: 12rem;
  max-width: 100%;
  height: auto;
  border-radius: 10px;
  background: #fff;
  padding: 0.5rem;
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
