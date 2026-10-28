<script setup lang="ts">
const { mensagem, aberto, responder } = usarConfirmacao()
const { t } = useI18n()
</script>

<template>
  <Teleport to="body">
    <div v-if="aberto" class="modal-fundo" @click.self="responder(false)">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="confirmar-titulo">
        <h2 id="confirmar-titulo">{{ t('comum.confirmar') }}</h2>
        <p class="modal__texto">{{ mensagem }}</p>
        <div class="acoes">
          <button class="btn" type="button" @click="responder(false)">{{ t('comum.cancelar') }}</button>
          <button class="btn btn--perigo" type="button" @click="responder(true)">{{ t('comum.confirmar') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
