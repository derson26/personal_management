<script setup lang="ts">
import { podeGravar, type Gravacao } from '~/composables/useGravador'
import {
  diaLocal,
  enviarVoz,
  MAX_TEXTO_MENSAGEM,
  MENSAGENS_POR_PAGINA,
  nomeContacto,
  resumoChamada,
  resumoMensagem,
  type ConversaAberta,
  type ConversaResumo,
  type MensagemConversa,
} from '~/utils/mensagens'

/**
 * Messenger interno: a lista das conversas e a conversa aberta (`?com=<id>`) — lado
 * a lado a partir de 768 px, uma de cada vez no telemóvel. Um user só fala com os
 * admins e com quem partilha os dados; um admin fala com qualquer conta e tem «Nova mensagem» para escrever a
 * várias pessoas ou a todas. As regras estão no servidor (`server/lib/mensagens.ts`).
 */
const INTERVALO_MS = 5_000

const { t, lingua } = useI18n()
const route = useRoute()
const { ehAdmin } = useConta()
const { online } = useEstadoConexao()
const { atualizarNaoLidas } = useNaoLidas()

useHead({ title: computed(() => `${t('mensagens.titulo')} — Personal Management`) })

const com = computed(() => Number(route.query.com) || null)
const conversas = ref<ConversaResumo[] | null>(null)
const conversa = ref<ConversaAberta | null>(null)
const limite = ref(MENSAGENS_POR_PAGINA)
const erro = ref('')
const sucesso = ref('')
const novaAberta = ref(false)
const aApagar = ref<MensagemConversa | null>(null)
const aEnviar = ref(false)
const aGravar = ref(false)
const comMicrofone = podeGravar()
const comChamadas = podeLigar()
const { chamada, ligar } = useChamada()
const emChamada = computed(() => chamada.value.fase !== 'livre' && chamada.value.fase !== 'terminada')
// O registo da chamada aparece logo na conversa.
watch(emChamada, (sim) => !sim && setTimeout(atualizar, 500))
const listaRef = ref<HTMLElement | null>(null)

/** Texto por enviar em cada conversa (não se perde ao mudar de conversa). */
const rascunhos = reactive<Record<number, string>>({})
const texto = computed({
  get: () => (com.value ? (rascunhos[com.value] ?? '') : ''),
  set: (valor: string) => {
    if (com.value) rascunhos[com.value] = valor
  },
})

async function carregarConversas(): Promise<void> {
  conversas.value = await $fetch<ConversaResumo[]>('/api/mensagens')
}

/** Só a resposta ao pedido mais recente conta (mudar de conversa, enviar, apagar…). */
let pedido = 0
async function carregarConversa(): Promise<void> {
  const id = com.value
  if (!id) return
  const este = ++pedido
  const nova = await $fetch<ConversaAberta>(`/api/mensagens/conversa/${id}`, { query: { limite: limite.value } })
  if (este !== pedido || com.value !== id) return
  const el = listaRef.value
  const ultimaAntes = conversa.value?.mensagens.at(-1)?.id
  // Só acompanha as mensagens novas se já estava no fim (não interrompe quem lê para trás).
  const noFim = !conversa.value || !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80
  conversa.value = nova
  const ultima = nova.mensagens.at(-1)
  if (noFim && ultima?.id !== ultimaAntes) await irParaOFim()
  if (document.visibilityState === 'visible') void fecharAvisos(id)
  await marcarLidas(id, nova)
}

async function marcarLidas(id: number, aberta: ConversaAberta): Promise<void> {
  const ultimaRecebida = aberta.mensagens.findLast((m) => !m.minha)
  const porLer = conversas.value?.find((c) => c.contacto.id === id)?.naoLidas ?? 1
  if (!ultimaRecebida || !porLer || document.visibilityState !== 'visible') return
  await $fetch('/api/mensagens/ler', { method: 'POST', body: { de: id, ate: ultimaRecebida.id } })
  await Promise.all([carregarConversas(), atualizarNaoLidas()])
}

async function irParaOFim(): Promise<void> {
  await nextTick()
  if (listaRef.value) listaRef.value.scrollTop = listaRef.value.scrollHeight
}

async function verAnteriores(): Promise<void> {
  const el = listaRef.value
  const distancia = el ? el.scrollHeight - el.scrollTop : 0
  limite.value += MENSAGENS_POR_PAGINA
  await tentar(carregarConversa)
  await nextTick()
  // Fica na mensagem onde estava.
  if (listaRef.value) listaRef.value.scrollTop = listaRef.value.scrollHeight - distancia
}

async function tentar(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn()
    return true
  } catch (e) {
    erro.value = mensagemDeErro(e)
    return false
  }
}

/** Atualização periódica: as falhas de rede não mostram erro, tenta no próximo ciclo. */
let aAtualizar = false
async function atualizar(): Promise<void> {
  if (aAtualizar || !navigator.onLine || document.visibilityState !== 'visible') return
  aAtualizar = true
  try {
    await carregarConversas()
    await carregarConversa()
  } catch {
    // sem rede
  } finally {
    aAtualizar = false
  }
}

watch(com, () => {
  pedido++
  conversa.value = null
  aGravar.value = false
  limite.value = MENSAGENS_POR_PAGINA
  erro.value = ''
  if (com.value) sucesso.value = ''
  if (online.value) void tentar(carregarConversa)
})
watch(online, (v) => v && void atualizar())

let temporizador: ReturnType<typeof setInterval> | undefined
onMounted(async () => {
  temporizador = setInterval(atualizar, INTERVALO_MS)
  document.addEventListener('visibilitychange', atualizar)
  if (!navigator.onLine) return
  await tentar(async () => {
    await carregarConversas()
    // Um user com um só contacto entra logo na conversa.
    const unica = conversas.value?.length === 1 ? conversas.value[0] : null
    if (!com.value && !ehAdmin.value && unica) await abrir(unica.contacto.id)
    else await carregarConversa()
  })
})
onUnmounted(() => {
  clearInterval(temporizador)
  document.removeEventListener('visibilitychange', atualizar)
})

function abrir(id: number) {
  return navigateTo({ path: '/mensagens', query: { com: id } })
}

async function enviar(): Promise<void> {
  const id = com.value
  const conteudo = texto.value.trim()
  if (!id || !conteudo || aEnviar.value || !online.value) return
  erro.value = ''
  aEnviar.value = true
  const enviado = await tentar(() =>
    $fetch('/api/mensagens', { method: 'POST', body: { para: [id], texto: conteudo } }),
  )
  aEnviar.value = false
  if (!enviado) return
  rascunhos[id] = ''
  await mostrarEnviada()
}

async function mostrarEnviada(): Promise<void> {
  await tentar(async () => {
    await carregarConversa()
    await irParaOFim()
    await carregarConversas()
  })
}

async function enviarGravacao({ som, duracaoMs }: Gravacao): Promise<boolean> {
  const id = com.value
  if (!id) return false
  erro.value = ''
  if (!(await tentar(() => enviarVoz([id], som, duracaoMs)))) return false
  await mostrarEnviada()
  return true
}

/** Com teclado físico, Enter envia e Shift+Enter muda de linha; no telemóvel, Enter muda de linha. */
function aoTeclar(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || window.matchMedia('(pointer: coarse)').matches) return
  e.preventDefault()
  void enviar()
}

async function apagar(modo: 'mim' | 'todos' | 'difusao'): Promise<void> {
  const mensagem = aApagar.value
  aApagar.value = null
  if (!mensagem) return
  erro.value = ''
  await tentar(async () => {
    await $fetch('/api/mensagens/apagar', { method: 'POST', body: { id: mensagem.id, modo } })
    await carregarConversa()
    await carregarConversas()
  })
}

async function aoEnviarNova({ enviadas, id }: { enviadas: number; id: number | null }) {
  novaAberta.value = false
  await tentar(carregarConversas)
  if (id && id !== com.value) await abrir(id)
  else if (com.value) await tentar(carregarConversa)
  sucesso.value = t('mensagens.enviadaA', { n: enviadas })
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString(lingua.value, { hour: '2-digit', minute: '2-digit' })
const dia = (iso: string) => new Date(iso).toLocaleDateString(lingua.value, { day: 'numeric', month: 'long', year: 'numeric' })
const quando = (iso: string) =>
  diaLocal(iso) === diaLocal(new Date().toISOString())
    ? hora(iso)
    : new Date(iso).toLocaleDateString(lingua.value, { day: '2-digit', month: '2-digit' })
function mudaDeDia(indice: number): boolean {
  const lista = conversa.value!.mensagens
  return !indice || diaLocal(lista[indice]!.criadaEm) !== diaLocal(lista[indice - 1]!.criadaEm)
}
</script>

<template>
  <div>
    <p v-if="!online" class="aviso aviso--info">{{ t('mensagens.semInternet') }}</p>
    <Avisos v-if="erro || sucesso" :erro="erro" :sucesso="sucesso" />

    <div class="messenger" :class="{ 'messenger--aberta': com }" data-testid="messenger">
      <NotificacoesPush faixa class="messenger__faixa" />
      <section class="messenger__conversas" :aria-label="t('mensagens.titulo')">
        <header class="messenger__topo">
          <h1>{{ t('mensagens.titulo') }}</h1>
          <button
            v-if="ehAdmin"
            class="btn btn--primario btn--pequeno"
            type="button"
            :disabled="!online"
            data-testid="mensagem-nova"
            @click="novaAberta = true"
          >
            <Icone nome="mais" /> {{ t('mensagens.nova') }}
          </button>
        </header>
        <Carregando v-if="!conversas && online && !erro" />
        <p v-else-if="conversas && !conversas.length" class="vazio" data-testid="conversas-vazio">
          {{ t(ehAdmin ? 'mensagens.semConversas' : 'mensagens.semAdmin') }}
        </p>
        <ul v-else class="messenger__lista">
          <li v-for="c in conversas ?? []" :key="c.contacto.id">
            <NuxtLink
              :to="{ path: '/mensagens', query: { com: c.contacto.id } }"
              class="conversa"
              :class="{ 'conversa--ativa': c.contacto.id === com, 'conversa--por-ler': c.naoLidas }"
              data-testid="conversa"
            >
              <span class="conversa__nome">{{ nomeContacto(c.contacto) }}</span>
              <time v-if="c.ultima" class="conversa__quando" :datetime="c.ultima.criadaEm">{{ quando(c.ultima.criadaEm) }}</time>
              <span class="conversa__resumo">{{ c.ultima ? resumoMensagem(c.ultima) : t(c.contacto.partilha ? 'mensagens.partilha' : 'mensagens.vazia') }}</span>
              <span
                v-if="c.naoLidas"
                class="menu__badge"
                :title="t('nav.mensagensPorLer', { n: c.naoLidas })"
                data-testid="conversa-por-ler"
              >{{ c.naoLidas }}</span>
            </NuxtLink>
          </li>
        </ul>
      </section>

      <section class="messenger__conversa">
        <p v-if="!com" class="vazio messenger__centro">{{ t('mensagens.escolher') }}</p>
        <template v-else>
          <header class="messenger__topo messenger__topo--conversa">
            <NuxtLink to="/mensagens" class="btn btn--pequeno messenger__voltar" :aria-label="t('mensagens.voltar')" data-testid="mensagens-voltar">
              <Icone nome="seta" />
            </NuxtLink>
            <div v-if="conversa" class="messenger__quem">
              <h2 data-testid="conversa-titulo">{{ nomeContacto(conversa.contacto) }}</h2>
              <small v-if="conversa.contacto.partilha" class="fraco" data-testid="conversa-partilha">{{ t('mensagens.partilha') }}</small>
              <small v-if="conversa.contacto.email" class="fraco">{{ conversa.contacto.email }}</small>
            </div>
            <button
              v-if="conversa?.podeEnviar && comChamadas"
              class="btn messenger__ligar"
              type="button"
              :disabled="!online || emChamada || aGravar"
              :aria-label="t('chamada.ligar', { nome: nomeContacto(conversa.contacto) })"
              :title="t('chamada.ligar', { nome: nomeContacto(conversa.contacto) })"
              data-testid="chamada-ligar"
              @click="ligar(conversa.contacto)"
            >
              <Icone nome="telefone" />
            </button>
          </header>

          <div ref="listaRef" class="messenger__mensagens" role="log" tabindex="0" :aria-label="t('mensagens.titulo')" data-testid="mensagens-lista">
            <Carregando v-if="!conversa && online && !erro" />
            <template v-else-if="conversa">
              <button v-if="conversa.haMais" class="btn btn--pequeno messenger__anteriores" type="button" @click="verAnteriores">
                {{ t('mensagens.anteriores') }}
              </button>
              <p v-if="!conversa.mensagens.length" class="vazio messenger__centro">{{ t('mensagens.vazia') }}</p>
              <template v-for="(m, i) in conversa.mensagens" :key="m.id">
                <p v-if="mudaDeDia(i)" class="messenger__dia">{{ dia(m.criadaEm) }}</p>
                <div class="mensagem" :class="{ 'mensagem--minha': m.minha, 'mensagem--apagada': m.apagada }" data-testid="mensagem">
                  <div class="mensagem__balao">
                    <MensagemVoz v-if="m.audio" :id="m.id" :duracao-ms="m.audio.duracaoMs" />
                    <p v-else-if="m.chamada" class="mensagem__texto mensagem__chamada" data-testid="mensagem-chamada">
                      <Icone nome="telefone" /> {{ resumoChamada(m) }}
                    </p>
                    <p v-else class="mensagem__texto" data-testid="mensagem-texto">{{ m.apagada ? resumoMensagem(m) : m.texto }}</p>
                    <small class="mensagem__rodape">
                      <time :datetime="m.criadaEm">{{ hora(m.criadaEm) }}</time>
                      <template v-if="m.minha && !m.apagada">
                        · <span data-testid="mensagem-estado">{{ t(m.lida ? 'mensagens.vista' : 'mensagens.enviada') }}</span>
                        <template v-if="m.destinatarios > 1"> · {{ t('mensagens.paraVarios', { n: m.destinatarios }) }}</template>
                      </template>
                    </small>
                  </div>
                  <button
                    class="mensagem__opcoes"
                    type="button"
                    :aria-label="t('mensagens.opcoes')"
                    :title="t('mensagens.opcoes')"
                    :disabled="!online"
                    data-testid="mensagem-opcoes"
                    @click="aApagar = m"
                  >
                    <Icone nome="maisOpcoes" />
                  </button>
                </div>
              </template>
            </template>
          </div>

          <p v-if="conversa && !conversa.podeEnviar" class="fraco messenger__escrever" data-testid="conversa-so-leitura">
            {{ t('mensagens.soLeitura') }}
          </p>
          <form v-else-if="conversa" class="messenger__escrever" @submit.prevent="enviar">
            <textarea
              v-show="!aGravar"
              v-model="texto"
              rows="2"
              :maxlength="MAX_TEXTO_MENSAGEM"
              :placeholder="t('mensagens.escrever')"
              :aria-label="t('mensagens.escrever')"
              data-testid="mensagem-campo"
              @keydown="aoTeclar"
            />
            <!-- Sem texto escrito, o botão é o do microfone (também enquanto grava). -->
            <GravadorVoz
              v-if="comMicrofone && (aGravar || !texto.trim())"
              :key="com"
              :enviar="enviarGravacao"
              :desativado="!online"
              @ativo="aGravar = $event"
              @erro="erro = $event"
            />
            <button
              v-else
              class="btn btn--primario"
              type="submit"
              :disabled="aEnviar || !online || !texto.trim()"
              :aria-label="t('mensagens.enviar')"
              :title="t('mensagens.enviar')"
              data-testid="mensagem-enviar"
            >
              <Icone nome="enviar" />
            </button>
          </form>
        </template>
      </section>
    </div>

    <ModalApagarMensagem :mensagem="aApagar" @apagar="apagar" @fechar="aApagar = null" />
    <ModalNovaMensagem v-if="novaAberta" @enviada="aoEnviarNova" @fechar="novaAberta = false" />
  </div>
</template>

<style scoped>
/* Ocupa o ecrã por baixo da barra superior; só a lista e as mensagens deslizam. A
   margem negativa compensa o espaço do fundo do layout, para a página não deslizar. */
.messenger {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  height: calc(100dvh - var(--altura-topo) - env(safe-area-inset-top, 0px) - var(--altura-chamada, 0px) - 2 * var(--espaco-4) - 2px);
  min-height: 20rem;
  margin-bottom: calc(var(--espaco-4) - 3rem);
  background: var(--fundo-2);
  border: 1px solid var(--borda);
  border-radius: var(--raio);
  overflow: hidden;
}

.messenger__faixa {
  grid-column: 1 / -1;
}

.messenger__conversas,
.messenger__conversa {
  grid-row: 2;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* Telemóvel: a lista ou a conversa. */
.messenger--aberta .messenger__conversas,
.messenger:not(.messenger--aberta) .messenger__conversa {
  display: none;
}

.messenger__topo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--espaco-2);
  padding: var(--espaco-3) var(--espaco-4);
  border-bottom: 1px solid var(--borda);
}

.messenger__topo h1,
.messenger__topo h2 {
  margin: 0;
  font-size: var(--letra-lg);
}

.messenger__topo--conversa {
  justify-content: flex-start;
  min-height: 3.6rem;
}

.messenger__ligar {
  flex-shrink: 0;
  margin-left: auto;
}

.mensagem__chamada {
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
}

.messenger__quem {
  min-width: 0;
}

.messenger__quem > * {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.messenger__lista {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: var(--espaco-2);
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
}

.conversa {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--espaco-1) var(--espaco-2);
  align-items: center;
  padding: var(--espaco-2) var(--espaco-3);
  border-radius: 10px;
  color: var(--texto);
}

.conversa:hover,
.conversa--ativa {
  background: var(--fundo-3);
}

.conversa__nome,
.conversa__resumo {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conversa__quando,
.conversa__resumo {
  color: var(--texto-fraco);
  font-size: var(--letra-sm);
}

/* Sem mensagens não há hora: o resumo fica na mesma por baixo do nome. */
.conversa__resumo {
  grid-column: 1;
}

.conversa__quando {
  font-size: var(--letra-xs);
  text-align: right;
}

.conversa--por-ler .conversa__nome,
.conversa--por-ler .conversa__resumo {
  color: var(--texto);
  font-weight: 700;
}

.conversa .menu__badge {
  justify-self: end;
}

.messenger__mensagens {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--espaco-2);
  padding: var(--espaco-3);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.messenger__centro {
  margin: auto;
}

.messenger__anteriores {
  align-self: center;
  flex-shrink: 0;
}

.messenger__dia {
  margin: var(--espaco-2) 0 0;
  color: var(--texto-fraco);
  font-size: var(--letra-xs);
  text-align: center;
}

.mensagem {
  display: flex;
  align-items: center;
  gap: var(--espaco-1);
  align-self: flex-start;
  max-width: 88%;
}

/* As minhas à direita, com o botão das opções do lado de dentro. */
.mensagem--minha {
  flex-direction: row-reverse;
  align-self: flex-end;
}

.mensagem__balao {
  min-width: 0;
  padding: var(--espaco-2) var(--espaco-3);
  border-radius: var(--raio);
  border-bottom-left-radius: var(--espaco-1);
  background: var(--fundo-3);
}

.mensagem--minha .mensagem__balao {
  border-bottom-left-radius: var(--raio);
  border-bottom-right-radius: var(--espaco-1);
  background: var(--primaria-forte);
  color: #fff;
}

.mensagem--apagada .mensagem__balao {
  background: none;
  border: 1px solid var(--borda);
  color: var(--texto-fraco);
  font-style: italic;
}

.mensagem__texto {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.mensagem__rodape {
  display: block;
  margin-top: var(--espaco-1);
  font-size: var(--letra-xs);
  opacity: 0.8;
}

.mensagem--minha .mensagem__rodape {
  text-align: right;
}

.mensagem__opcoes {
  flex-shrink: 0;
  padding: var(--espaco-2);
  border: none;
  border-radius: 999px;
  background: none;
  color: var(--texto-fraco);
  cursor: pointer;
}

.mensagem__opcoes:hover {
  background: var(--fundo-3);
  color: var(--texto);
}

.messenger__escrever {
  display: flex;
  align-items: flex-end;
  gap: var(--espaco-2);
  margin: 0;
  padding: var(--espaco-3);
  border-top: 1px solid var(--borda);
}

.messenger__escrever textarea {
  flex: 1;
  resize: none;
  /* 16 px: abaixo disso o iPhone amplia a página ao tocar no campo. */
  font: inherit;
  font-size: var(--letra-base);
}

@media (min-width: 768px) {
  .messenger {
    grid-template-columns: 17rem minmax(0, 1fr);
    height: calc(100dvh - var(--altura-topo) - env(safe-area-inset-top, 0px) - var(--altura-chamada, 0px) - 2 * var(--espaco-5) - 2px);
    margin-bottom: calc(var(--espaco-5) - 4rem);
  }

  .messenger .messenger__conversas,
  .messenger .messenger__conversa,
  .messenger:not(.messenger--aberta) .messenger__conversa {
    display: flex;
  }

  .messenger__conversas {
    border-right: 1px solid var(--borda);
  }

  .messenger__conversas .messenger__topo {
    flex-wrap: wrap;
  }

  .messenger__voltar {
    display: none;
  }
}
</style>
