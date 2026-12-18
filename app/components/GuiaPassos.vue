<script setup lang="ts">
/**
 * Modal «passo a passo» de um item de «Como utilizar» (página Informação):
 * cada passo com o texto e a captura do ecrã. Fecha no botão, no fundo ou com
 * Escape; enquanto está aberto a página por trás não desliza.
 */
import { passosGuia, tituloGuia, type GuiaItem } from '~/utils/guia'

const props = defineProps<{ item: GuiaItem | null }>()
const emit = defineEmits<{ fechar: [] }>()
const { t } = useI18n()

const passos = computed(() => (props.item ? passosGuia(props.item) : []))

useBloquearScroll(() => !!props.item)

function aoCarregarTecla(evento: KeyboardEvent) {
  if (evento.key === 'Escape' && props.item) emit('fechar')
}
onMounted(() => document.addEventListener('keydown', aoCarregarTecla))
onBeforeUnmount(() => document.removeEventListener('keydown', aoCarregarTecla))
</script>

<template>
  <Teleport to="body">
    <div v-if="item" class="modal-fundo" @click.self="emit('fechar')">
      <div
        class="modal modal--guia"
        role="dialog"
        aria-modal="true"
        :aria-label="t(tituloGuia(item))"
        data-testid="guia-passos"
      >
        <div class="guia__topo">
          <h3 style="margin: 0">{{ t(tituloGuia(item)) }}</h3>
          <button class="btn btn--pequeno" type="button" :aria-label="t('comum.fechar')" @click="emit('fechar')">
            <Icone nome="fechar" />
          </button>
        </div>
        <ol class="guia__lista">
          <li v-for="(passo, i) in passos" :key="passo.imagem" class="guia__passo" data-testid="guia-passo">
            <p class="guia__numero">{{ t('informacao.guiaPasso', { n: i + 1, total: passos.length }) }}</p>
            <p class="guia__texto" v-html="t(passo.texto)"></p>
            <img
              class="guia__imagem"
              :src="passo.imagem"
              :alt="t('informacao.guiaImagem', { n: i + 1 })"
              loading="lazy"
              width="585"
              height="1140"
            />
          </li>
        </ol>
        <div class="acoes" style="justify-content: flex-end">
          <button class="btn" type="button" @click="emit('fechar')">{{ t('comum.fechar') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal--guia {
  max-width: 30rem;
}

.guia__topo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.guia__lista {
  list-style: none;
  margin: 0 0 0.75rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.guia__numero {
  margin: 0 0 0.2rem;
  font-size: var(--letra-xs);
  font-weight: 600;
  color: var(--texto-fraco);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.guia__texto {
  margin: 0 0 0.6rem;
}

/* Captura de telemóvel: no máximo 18rem de largura, ao centro. */
.guia__imagem {
  display: block;
  width: 100%;
  max-width: 18rem;
  height: auto;
  margin: 0 auto;
  border: 1px solid var(--borda);
  border-radius: 12px;
}
</style>
