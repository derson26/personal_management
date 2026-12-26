<script setup lang="ts">
import type { Gravacao } from '~/composables/useGravador'
import { formatarDuracao, MAX_DURACAO_AUDIO_MS } from '~/utils/mensagens'

/**
 * Grava uma mensagem de voz: o botão do microfone e, a gravar, a barra com o tempo,
 * Apagar e Enviar. `enviar` devolve se correu bem; se falhar, a gravação não se perde.
 */
const props = defineProps<{
  enviar: (gravacao: Gravacao) => Promise<boolean>
  desativado?: boolean
  /** Mostra «Gravar mensagem de voz» no botão, e não só o ícone. */
  comTexto?: boolean
}>()
const emit = defineEmits<{ erro: [mensagem: string]; ativo: [ativo: boolean] }>()

const { t } = useI18n()
const { estado, duracaoMs, iniciar, parar, cancelar } = useGravador()
const aEnviar = ref(false)
const ativo = computed(() => estado.value === 'a-gravar' || estado.value === 'gravada')
watch(ativo, (v) => emit('ativo', v))

async function gravar() {
  emit('erro', '')
  try {
    await iniciar()
  } catch (e) {
    emit('erro', mensagemDeErro(e))
  }
}

async function enviarGravacao() {
  if (aEnviar.value) return
  aEnviar.value = true
  try {
    const gravacao = await parar()
    if (!gravacao || gravacao.duracaoMs < 500) {
      cancelar()
      emit('erro', t('mensagens.vozCurta'))
      return
    }
    if (await props.enviar(gravacao)) cancelar()
  } finally {
    aEnviar.value = false
  }
}
</script>

<template>
  <button
    v-if="!ativo"
    class="btn"
    :class="{ 'btn--primario': !comTexto }"
    type="button"
    :disabled="desativado || estado === 'a-pedir'"
    :aria-label="t('mensagens.gravar')"
    :title="t('mensagens.gravar')"
    data-testid="voz-gravar"
    @click="gravar"
  >
    <Icone nome="microfone" /> <template v-if="comTexto">{{ t('mensagens.gravar') }}</template>
  </button>
  <div v-else class="gravador" data-testid="voz-a-gravar">
    <button class="btn" type="button" :disabled="aEnviar" :aria-label="t('mensagens.vozApagar')" :title="t('mensagens.vozApagar')" data-testid="voz-cancelar" @click="cancelar">
      <Icone nome="lixo" />
    </button>
    <span class="gravador__estado" role="status">
      <span v-if="estado === 'a-gravar'" class="gravador__luz" />
      {{ t(aEnviar ? 'mensagens.aEnviar' : estado === 'a-gravar' ? 'mensagens.aGravar' : 'mensagens.vozGravada') }}
    </span>
    <span class="gravador__tempo" data-testid="voz-tempo">{{ formatarDuracao(duracaoMs) }} / {{ formatarDuracao(MAX_DURACAO_AUDIO_MS) }}</span>
    <button
      class="btn btn--primario"
      type="button"
      :disabled="aEnviar || desativado"
      :aria-label="t('mensagens.vozEnviar')"
      :title="t('mensagens.vozEnviar')"
      data-testid="voz-enviar"
      @click="enviarGravacao"
    >
      <Icone nome="enviar" />
    </button>
  </div>
</template>

<style scoped>
.gravador {
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
  width: 100%;
}

.gravador__estado {
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
  flex: 1;
  min-width: 0;
}

.gravador__luz {
  flex-shrink: 0;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 50%;
  background: var(--erro);
  animation: gravar-piscar 1.2s ease-in-out infinite;
}

.gravador__tempo {
  color: var(--texto-fraco);
  font-size: var(--letra-sm);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

@keyframes gravar-piscar {
  50% {
    opacity: 0.25;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gravador__luz {
    animation: none;
  }
}
</style>
