<script setup lang="ts">
/**
 * Spinner flutuante enquanto uma operação de escrita está a ser processada e,
 * no fim, um popup com o resultado (`useOperacao.ts`). O de sucesso não bloqueia
 * a página e fecha sozinho; o de erro fica até ser fechado (OK, fundo ou Escape).
 */
const { t } = useI18n()
const { processando, rotulo, resultado } = usarEstadoOperacao()

const DURACAO_SUCESSO = 3000
let temporizador: ReturnType<typeof setTimeout> | null = null

watch(resultado, (novo) => {
  if (temporizador) clearTimeout(temporizador)
  temporizador = null
  if (novo?.tipo === 'sucesso') {
    temporizador = setTimeout(fecharResultadoOperacao, DURACAO_SUCESSO)
  }
})

function aoTecla(evento: KeyboardEvent) {
  if (evento.key === 'Escape' && resultado.value) fecharResultadoOperacao()
}
onMounted(() => window.addEventListener('keydown', aoTecla))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', aoTecla)
  if (temporizador) clearTimeout(temporizador)
})

useBloquearScroll(computed(() => processando.value || resultado.value?.tipo === 'erro'))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="processando"
      class="operacao-fundo"
      role="status"
      aria-live="polite"
      data-testid="operacao-processando"
    >
      <div class="operacao-spinner">
        <span class="operacao-spinner__roda" aria-hidden="true" />
        <span>{{ rotulo || t('operacao.aProcessar') }}</span>
      </div>
    </div>

    <div
      v-else-if="resultado?.tipo === 'erro'"
      class="modal-fundo"
      data-testid="operacao-resultado"
      data-resultado="erro"
      @click.self="fecharResultadoOperacao"
    >
      <div class="modal operacao-resultado operacao-resultado--erro" role="alertdialog" aria-modal="true" aria-labelledby="operacao-titulo">
        <span class="operacao-resultado__icone" aria-hidden="true">✕</span>
        <h2 id="operacao-titulo">{{ t('operacao.erroTitulo') }}</h2>
        <p class="modal__texto" data-testid="operacao-mensagem">{{ resultado.mensagem }}</p>
        <div class="acoes">
          <button class="btn btn--primario" type="button" data-testid="operacao-fechar" @click="fecharResultadoOperacao">
            {{ t('operacao.ok') }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-else-if="resultado?.tipo === 'sucesso'"
      class="operacao-flutuante"
      data-testid="operacao-resultado"
      data-resultado="sucesso"
    >
      <div class="modal operacao-resultado operacao-resultado--sucesso" role="status" aria-live="polite">
        <span class="operacao-resultado__icone" aria-hidden="true">✓</span>
        <h2>{{ t('operacao.sucessoTitulo') }}</h2>
        <p class="modal__texto" data-testid="operacao-mensagem">{{ resultado.mensagem }}</p>
        <div class="acoes">
          <button class="btn btn--primario" type="button" data-testid="operacao-fechar" @click="fecharResultadoOperacao">
            {{ t('operacao.ok') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
