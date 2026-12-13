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
