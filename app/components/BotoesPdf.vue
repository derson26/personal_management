<script setup lang="ts">
/**
 * Botões «Descarregar PDF» e «Imprimir» de um relatório: `gerar` devolve os
 * bytes do PDF (gerado com o pdf-lib, `app/utils/analise.ts`) e `nome` é o nome
 * do ficheiro descarregado.
 *
 * Com `email` (o título do relatório, usado no assunto) aparece também
 * **«Enviar por email»**: o PDF vai para o email da própria conta
 * (`POST /api/conta/enviar-pdf`). Precisa de internet.
 *
 * Com `recolhido` os botões ficam num menu «⋯» (`pdf-menu`), para o cabeçalho
 * mostrar só as ações principais (ex.: página Rendimentos). Um menu aberto de
 * cada vez (`useMenuAberto`); fecha ao escolher, ao clicar fora ou com Escape.
 */
import { descarregar, imprimirPdf } from '~/utils/download'

const props = defineProps<{ gerar: () => Promise<Uint8Array>; nome: string; desativado?: boolean; email?: string; recolhido?: boolean }>()
const { t, lingua } = useI18n()
const { online } = useEstadoConexao()
const aGerar = ref(false)
const aEnviar = ref(false)
const estadoEmail = ref<{ ok: boolean; texto: string } | null>(null)

const aberto = ref(false)
const raiz = ref<HTMLElement | null>(null)
const menuAberto = useMenuAberto('pdf', () => (aberto.value = false))
function alternar() {
  aberto.value = !aberto.value
  menuAberto.abrir(aberto.value ? 'menu' : '')
}
function fechar() {
  if (!aberto.value) return
  aberto.value = false
  menuAberto.abrir('')
}
function aoClicarFora(e: MouseEvent) {
  if (aberto.value && raiz.value && !raiz.value.contains(e.target as Node)) fechar()
}
function aoTeclar(e: KeyboardEvent) {
  if (e.key === 'Escape') fechar()
}
onMounted(() => {
  if (!props.recolhido) return
  document.addEventListener('click', aoClicarFora)
  document.addEventListener('keydown', aoTeclar)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', aoClicarFora)
  document.removeEventListener('keydown', aoTeclar)
})

async function executar(acao: 'descarregar' | 'imprimir') {
  fechar()
  aGerar.value = true
  try {
    const bytes = await props.gerar()
    if (acao === 'descarregar') descarregar(bytes, props.nome, 'application/pdf')
    else imprimirPdf(bytes)
  } finally {
    aGerar.value = false
  }
}

/** Bytes → base64 (aos bocados, para PDFs grandes). */
function paraBase64(bytes: Uint8Array): string {
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binario)
}

async function enviarEmail() {
  fechar()
  estadoEmail.value = null
  aEnviar.value = true
  try {
    const bytes = await props.gerar()
    const r = await $fetch<{ para: string }>('/api/conta/enviar-pdf', {
      method: 'POST',
      body: { pdf: paraBase64(bytes), nome: props.nome, titulo: props.email, lingua: lingua.value },
    })
    estadoEmail.value = { ok: true, texto: t('comum.pdfEnviado', { email: r.para }) }
  } catch (e) {
    estadoEmail.value = { ok: false, texto: mensagemDeErro(e) }
  } finally {
    aEnviar.value = false
  }
}
</script>

<template>
  <div ref="raiz" class="acoes botoes-pdf" :class="{ 'botoes-pdf--recolhido': recolhido }" data-testid="botoes-pdf">
    <button
      v-if="recolhido"
      class="btn btn--pequeno botoes-pdf__alternar"
      type="button"
      data-testid="pdf-menu"
      :aria-label="t('comum.maisAcoes')"
      :title="t('comum.maisAcoes')"
      :aria-expanded="aberto"
      aria-haspopup="true"
      @click="alternar"
    >
      <Icone nome="maisOpcoes" />
    </button>
    <div v-show="!recolhido || aberto" :class="recolhido ? 'botoes-pdf__menu' : 'botoes-pdf__botoes'">
    <button
      class="btn btn--pequeno"
      type="button"
      data-testid="pdf-descarregar"
      :disabled="aGerar || desativado"
      @click="executar('descarregar')"
    >
      {{ aGerar ? t('comum.aGerar') : t('comum.descargarPdf') }}
    </button>
    <button
      class="btn btn--pequeno"
      type="button"
      data-testid="pdf-imprimir"
      :disabled="aGerar || desativado"
      @click="executar('imprimir')"
    >
      {{ t('comum.imprimir') }}
    </button>
    <button
      v-if="email"
      class="btn btn--pequeno"
      type="button"
      data-testid="pdf-email"
      :disabled="aEnviar || desativado || !online"
      :title="online ? t('comum.enviarEmailDica') : t('layout.semInternet')"
      @click="enviarEmail"
    >
      {{ aEnviar ? t('comum.aEnviar') : t('comum.enviarEmail') }}
    </button>
    </div>
    <small
      v-if="estadoEmail"
      class="botoes-pdf__estado"
      :class="estadoEmail.ok ? 'tom--positivo' : 'tom--negativo'"
      :role="estadoEmail.ok ? 'status' : 'alert'"
      data-testid="pdf-email-estado"
    >
      {{ estadoEmail.texto }}
    </small>
  </div>
</template>

<style scoped>
.botoes-pdf__estado {
  flex-basis: 100%;
}

/* Sem menu: os botões continuam lado a lado, como antes. */
.botoes-pdf__botoes {
  display: contents;
}

.botoes-pdf--recolhido {
  position: relative;
}

.botoes-pdf__alternar {
  min-width: 2.5rem;
  font-weight: 700;
  letter-spacing: 0.08em;
}

/* Menu «⋯»: lista por baixo do botão, alinhada à direita. */
.botoes-pdf__menu {
  position: absolute;
  top: calc(100% + 0.35rem);
  right: 0;
  z-index: 20;
  display: grid;
  gap: 0.35rem;
  min-width: 12rem;
  padding: 0.5rem;
  background: var(--fundo-2);
  border: 1px solid var(--borda);
  border-radius: var(--raio);
  box-shadow: var(--sombra);
}

.botoes-pdf__menu .btn {
  justify-content: flex-start;
  width: 100%;
}
</style>
