<script setup lang="ts">
/**
 * Carregamento por cima de tudo (anel com a percentagem ao centro) enquanto o
 * progresso global está ativo: entrar/criar conta e mudar de espaço (descarregar
 * a fotografia). O arranque usa o splash (`00.splash.client.ts`), com o mesmo
 * progresso.
 */
import { aoMudarProgresso, type EstadoProgresso } from '~/utils/progresso'

const { t } = useI18n()
const estado = ref<EstadoProgresso>({ ativo: false, valor: 0, rotulo: null })
let parar: (() => void) | null = null

onMounted(() => {
  parar = aoMudarProgresso((novo) => {
    estado.value = novo
  })
})
onBeforeUnmount(() => parar?.())
</script>

<template>
  <Teleport to="body">
    <div
      v-if="estado.ativo"
      class="progresso-global"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(estado.valor)"
      :aria-label="estado.rotulo ?? t('comum.aCarregar')"
      data-testid="progresso-global"
    >
      <div class="progresso-global__cartao">
        <AnelProgresso :valor="estado.valor" grande />
        <span>{{ estado.rotulo ?? t('comum.aCarregar') }}</span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Carregamento global por cima de tudo (entrar, mudar de espaço). */
.progresso-global {
  position: fixed;
  inset: 0;
  z-index: 950;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.75);
}

.progresso-global__cartao {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--espaco-3);
  padding: var(--espaco-5) var(--espaco-6);
  background: var(--fundo-2, var(--fundo));
  border: 1px solid var(--borda);
  border-radius: 14px;
  color: var(--texto-fraco);
  font-size: var(--letra-md);
}
</style>
