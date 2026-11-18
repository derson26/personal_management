<script setup lang="ts">
/**
 * Botões «Descarregar PDF» e «Imprimir» de um relatório: `gerar` devolve os
 * bytes do PDF (gerado com o pdf-lib, `app/utils/analise.ts`) e `nome` é o nome
 * do ficheiro descarregado.
 */
import { descarregar, imprimirPdf } from '~/utils/download'

const props = defineProps<{ gerar: () => Promise<Uint8Array>; nome: string; desativado?: boolean }>()
const { t } = useI18n()
const aGerar = ref(false)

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
</script>

<template>
  <div class="acoes" data-testid="botoes-pdf">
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
  </div>
</template>
