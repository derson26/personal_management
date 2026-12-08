<script setup lang="ts">
/**
 * Botões «Descarregar PDF» e «Imprimir» de um relatório: `gerar` devolve os
 * bytes do PDF (gerado com o pdf-lib, `app/utils/analise.ts`) e `nome` é o nome
 * do ficheiro descarregado.
 *
 * Com `email` (o título do relatório, usado no assunto) aparece também
 * **«Enviar por email»**: o PDF vai para o email da própria conta
 * (`POST /api/conta/enviar-pdf`). Precisa de internet.
 */
import { descarregar, imprimirPdf } from '~/utils/download'

const props = defineProps<{ gerar: () => Promise<Uint8Array>; nome: string; desativado?: boolean; email?: string }>()
const { t, lingua } = useI18n()
const { online } = useEstadoConexao()
const aGerar = ref(false)
const aEnviar = ref(false)
const estadoEmail = ref<{ ok: boolean; texto: string } | null>(null)

async function executar(acao: 'descarregar' | 'imprimir') {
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
  <div class="acoes botoes-pdf" data-testid="botoes-pdf">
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
</style>
