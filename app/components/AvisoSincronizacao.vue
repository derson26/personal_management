<script setup lang="ts">
/**
 * Aviso (toast) de sincronização/reposição de dados.
 * Aparece quando o sync aplica eventos vindos de outro dispositivo.
 */
import { CHAVE_AVISO_SINCRONIZACAO } from '~/utils/chaves'

const aviso = useState<{ mensagem: string; id: number }>(CHAVE_AVISO_SINCRONIZACAO, () => ({
  mensagem: '',
  id: 0,
}))

const visivel = ref(false)
let temporizador: ReturnType<typeof setTimeout> | null = null

watch(
  () => aviso.value.id,
  () => {
    if (!aviso.value.mensagem) return
    visivel.value = true
    if (temporizador) clearTimeout(temporizador)
    temporizador = setTimeout(() => {
      visivel.value = false
    }, 5000)
  },
)

onUnmounted(() => {
  if (temporizador) clearTimeout(temporizador)
})
</script>

<template>
  <Transition name="aviso-sync">
    <div v-if="visivel" class="aviso-sync" role="status">
      <span aria-hidden="true">🔁</span>
      <span>{{ aviso.mensagem }}</span>
    </div>
  </Transition>
</template>

<style scoped>
.aviso-sync {
  position: fixed;
  bottom: 1rem;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: min(90vw, 30rem);
  padding: 0.6rem 1rem;
  background: var(--fundo-3);
  border: 1px solid var(--primaria);
  border-radius: 999px;
  box-shadow: var(--sombra);
  font-size: 0.9rem;
  z-index: 60;
}

.aviso-sync-enter-active,
.aviso-sync-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.aviso-sync-enter-from,
.aviso-sync-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(0.5rem);
}
</style>
