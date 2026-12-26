<script setup lang="ts">
import type { MensagemConversa } from '~/utils/mensagens'

/**
 * «Apagar mensagem?»: só para mim ou, nas que enviei, para todos (e, num envio a
 * várias pessoas, em todas as conversas desse envio).
 */
const props = defineProps<{ mensagem: MensagemConversa | null }>()
const emit = defineEmits<{ apagar: [modo: 'mim' | 'todos' | 'difusao']; fechar: [] }>()
const { t } = useI18n()

const paraTodos = computed(() => !!props.mensagem?.minha && !props.mensagem.apagada)
const varios = computed(() => (props.mensagem?.minha ? props.mensagem.destinatarios : 1))

useBloquearScroll(() => !!props.mensagem)

function aoTeclar(e: KeyboardEvent) {
  if (props.mensagem && e.key === 'Escape') emit('fechar')
}
onMounted(() => document.addEventListener('keydown', aoTeclar))
onBeforeUnmount(() => document.removeEventListener('keydown', aoTeclar))
</script>

<template>
  <Teleport to="body">
    <div v-if="mensagem" class="modal-fundo" @click.self="emit('fechar')">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="apagar-mensagem-titulo" data-testid="mensagem-apagar">
        <h2 id="apagar-mensagem-titulo">{{ t('mensagens.apagarTitulo') }}</h2>
        <div class="opcoes">
          <button class="btn opcoes__item" type="button" data-testid="apagar-mim" @click="emit('apagar', 'mim')">
            <strong>{{ t('mensagens.apagarMim') }}</strong>
            <small>{{ t('mensagens.apagarMimNota') }}</small>
          </button>
          <button v-if="paraTodos" class="btn btn--perigo opcoes__item" type="button" data-testid="apagar-todos" @click="emit('apagar', 'todos')">
            <strong>{{ t('mensagens.apagarTodos') }}</strong>
            <small>{{ t('mensagens.apagarTodosNota') }}</small>
          </button>
          <button v-if="varios > 1" class="btn btn--perigo opcoes__item" type="button" data-testid="apagar-difusao" @click="emit('apagar', 'difusao')">
            <strong>{{ t('mensagens.apagarDifusao', { n: varios }) }}</strong>
            <small>{{ t('mensagens.apagarDifusaoNota') }}</small>
          </button>
          <button class="btn" type="button" @click="emit('fechar')">{{ t('comum.cancelar') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.opcoes {
  display: flex;
  flex-direction: column;
  gap: var(--espaco-2);
}

.opcoes__item {
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
}
</style>
