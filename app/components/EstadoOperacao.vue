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
        <span class="operacao-resultado__icone"><Icone nome="fechar" /></span>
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
        <span class="operacao-resultado__icone"><Icone nome="certo" /></span>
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

<style scoped>
/* ---------- Operações (gastos, rendimentos): spinner e resultado ---------- */

/* Spinner flutuante enquanto o servidor processa: bloqueia a página por trás. */
.operacao-fundo {
  position: fixed;
  inset: 0;
  z-index: 940;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--espaco-4);
  background: rgba(2, 6, 18, 0.45);
  cursor: progress;
}

.operacao-spinner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--espaco-3);
  padding: var(--espaco-5) var(--espaco-6);
  background: var(--fundo-2);
  border: 1px solid var(--borda);
  border-radius: 14px;
  box-shadow: var(--sombra);
  color: var(--texto-fraco);
  font-size: var(--letra-md);
  animation: operacao-entrar 0.15s ease-out;
}

.operacao-spinner__roda {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  border: 4px solid var(--borda);
  border-top-color: var(--primaria);
  animation: carregando-girar 0.8s linear infinite;
}

/* Popup de sucesso: flutua por cima da página sem a bloquear e fecha sozinho. */
.operacao-flutuante {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 1.5rem;
  z-index: 940;
  display: flex;
  justify-content: center;
  padding: 0 var(--espaco-4);
  pointer-events: none;
}

.operacao-resultado {
  text-align: center;
  animation: operacao-entrar 0.2s ease-out;
}

.operacao-resultado h2 {
  margin: var(--espaco-1) 0 var(--espaco-2);
}

.operacao-resultado__icone {
  display: inline-grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  font-size: var(--letra-xl);
  font-weight: 700;
  color: #fff;
}

.operacao-resultado--sucesso {
  border-color: var(--ok, #16a34a);
}

.operacao-resultado--sucesso .operacao-resultado__icone {
  background: var(--ok, #16a34a);
}

.operacao-resultado--erro {
  border-color: var(--erro);
}

.operacao-resultado--erro .operacao-resultado__icone {
  background: var(--erro);
}

@media (prefers-reduced-motion: reduce) {
  .operacao-spinner__roda {
    animation-duration: 2.5s;
  }

  .operacao-spinner,
  .operacao-resultado {
    animation: none;
  }
}
</style>
