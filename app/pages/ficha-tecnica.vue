<script setup lang="ts">
/**
 * Ficha técnica: que tecnologias a app usa em cada cenário. Só para admins (o
 * middleware redireciona os outros); abre-se pelo botão da página Informação.
 */
import { FICHA_TECNICA, rotuloTecnologia, textoCenario, tituloCenario } from '~/utils/ficha-tecnica'

const { t } = useI18n()
const versao = useRuntimeConfig().public.appVersion

useHead({ title: computed(() => `${t('ficha.titulo')} — Personal Management`) })
</script>

<template>
  <PainelCabecalho :titulo="t('ficha.titulo')" :subtitulo="t('ficha.subtitulo')" :direita="`v${versao}`">
    <NuxtLink class="btn btn--pequeno" to="/informacao" data-testid="ficha-voltar">
      <Icone nome="seta" /> {{ t('informacao.titulo') }}
    </NuxtLink>
  </PainelCabecalho>

  <div class="ficha">
    <section
      v-for="cenario in FICHA_TECNICA"
      :key="cenario.id"
      class="cartao"
      :data-testid="`ficha-${cenario.id}`"
    >
      <h2><Icone :nome="cenario.icone" /> {{ t(tituloCenario(cenario)) }}</h2>
      <p>{{ t(textoCenario(cenario)) }}</p>
      <ul class="ficha__tecnologias" :aria-label="t('ficha.tecnologias')">
        <li v-for="tec in cenario.tecnologias" :key="tec.nome" class="badge">{{ rotuloTecnologia(tec) }}</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.ficha {
  display: grid;
  gap: var(--espaco-4);
}

.ficha__tecnologias {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--espaco-2);
}

@media (min-width: 900px) {
  .ficha {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
