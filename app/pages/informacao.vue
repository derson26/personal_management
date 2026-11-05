<script setup lang="ts">
const { t } = useI18n()
const { conta } = useConta()
const versao = useRuntimeConfig().public.appVersion

useHead({ title: computed(() => `${t('informacao.titulo')} — Personal Management`) })
</script>

<template>
  <div v-if="!conta" class="acoes" style="justify-content: flex-end">
    <NuxtLink class="btn btn--primario" to="/entrar" data-testid="botao-login">{{ t('informacao.login') }}</NuxtLink>
  </div>

  <section>
    <h1>{{ t('informacao.titulo') }}</h1>
    <p class="fraco">{{ t('informacao.subtitulo') }}</p>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.oQueE') }}</h2>
    <p v-html="t('informacao.oQueETexto')"></p>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.autor') }}</h2>
    <p v-html="t('informacao.autorTexto')"></p>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.contactos') }}</h2>
    <ul class="fraco" style="padding-left: 1.1rem; margin: 0">
      <li>
        {{ t('informacao.email') }}:
        <a href="mailto:ussuale26@gmail.com">ussuale26@gmail.com</a>
      </li>
      <li>Facebook: Derson Aly Ussuale</li>
      <li>Instagram: Derson Aly Ussuale</li>
    </ul>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.objetivo') }}</h2>
    <p>{{ t('informacao.objetivo1') }}</p>
    <p v-html="t('informacao.objetivo2')"></p>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.privacidade') }}</h2>
    <p v-html="t('informacao.privacidade1')"></p>
    <p v-html="t('informacao.privacidade2')"></p>
    <p v-html="t('informacao.privacidade3')"></p>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.termos') }}</h2>
    <p v-html="t('informacao.termos1')"></p>
    <p>{{ t('informacao.termos2') }}</p>
  </section>

  <footer class="fraco" style="margin-top: 1.5rem; text-align: center; font-size: 0.9rem">
    {{ t('informacao.rodape', { versao }) }}
  </footer>
</template>
