<script setup lang="ts">
const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.posicaoTitulo')} — Personal Management`) })

const route = useRoute()

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const idConta = computed(() => (route.query.id_conta ? Number(route.query.id_conta) : null))

/** Depois de editar, volta a `/contas` com as ações desta conta abertas (popup). */
async function aoGuardar(idContaGuardada: number) {
  await navigateTo(`/contas?acoes=${idContaGuardada}`)
}
</script>

<template>
  <section class="cartao">
    <h2>{{ id !== null ? t('contas.editarPosicao') : t('contas.adicionarPosicao') }}</h2>
    <FormPosicao :id="id" :id-conta="idConta" @guardado="aoGuardar" />
  </section>
</template>
