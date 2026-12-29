<script setup lang="ts">
import type { ChaveMensagem } from '~/i18n'
import { plataformaDeInstalacao, PLATAFORMAS } from '~/utils/instalar'

/** Como instalar a app em cada dispositivo; o que está a ser usado aparece primeiro. */
const { t } = useI18n()
const apk = useRuntimeConfig().public.apkUrl
const naApp = !!nativo()
const minha = plataformaDeInstalacao(navigator.userAgent, navigator.maxTouchPoints)
const ordem = [minha, ...PLATAFORMAS.filter((p) => p !== minha)]

const passos: Record<(typeof PLATAFORMAS)[number], ChaveMensagem[]> = {
  android: apk
    ? ['instalar.android.passo1', 'instalar.android.passo2', 'instalar.android.passo3']
    : ['instalar.android.web1', 'instalar.android.web2'],
  iphone: ['instalar.iphone.passo1', 'instalar.iphone.passo2', 'instalar.iphone.passo3'],
  computador: ['instalar.computador.passo1', 'instalar.computador.passo2'],
}

useHead({ title: computed(() => `${t('instalar.titulo')} — Personal Management`) })
</script>

<template>
  <section>
    <h1>{{ t('instalar.titulo') }}</h1>
    <p class="fraco">{{ t(naApp ? 'instalar.jaInstalada' : 'instalar.subtitulo') }}</p>
  </section>

  <section v-for="p in ordem" :key="p" class="cartao" :data-testid="`instalar-${p}`">
    <h2>{{ t(`instalar.${p}.titulo`) }}</h2>
    <p v-if="p === minha && !naApp" class="tom--positivo" data-testid="instalar-este">{{ t('instalar.este') }}</p>
    <a v-if="p === 'android' && apk && !naApp" class="btn btn--primario" :href="apk" rel="noreferrer" data-testid="instalar-apk">
      {{ t('instalar.android.descarregar') }}
    </a>
    <ol class="instalar-passos">
      <li v-for="passo in passos[p]" :key="passo">{{ t(passo) }}</li>
    </ol>
    <p class="fraco">{{ t(p === 'android' && !apk ? 'instalar.android.brevemente' : `instalar.${p}.chamadas`) }}</p>
  </section>
</template>

<style scoped>
.instalar-passos {
  padding-left: var(--espaco-5);
}
</style>
