<script setup lang="ts">
import { GUIA, type GuiaItem } from '~/utils/guia'

const { t } = useI18n()
const { conta, ehAdmin } = useConta()
const versao = useRuntimeConfig().public.appVersion

/** Ordem de utilização (cada passo depende do anterior), com o guia de cada um. */
const passos = GUIA
/** Item cujo «passo a passo» está aberto. */
const guiaAberto = ref<GuiaItem | null>(null)

useHead({ title: computed(() => `${t('informacao.titulo')} — Personal Management`) })
</script>

<template>
  <div v-if="!conta" class="acoes" style="justify-content: flex-end">
    <NuxtLink class="btn btn--primario" to="/entrar" data-testid="botao-login">{{ t('informacao.login') }}</NuxtLink>
  </div>

  <section>
    <h1>{{ t('informacao.titulo') }}</h1>
    <p class="fraco">{{ t('informacao.subtitulo') }}</p>
    <NuxtLink class="btn btn--pequeno" to="/instalar" data-testid="botao-instalar">{{ t('instalar.titulo') }}</NuxtLink>
    <NuxtLink v-if="ehAdmin" class="btn btn--pequeno" to="/ficha-tecnica" data-testid="botao-ficha-tecnica">
      <Icone nome="codigo" /> {{ t('ficha.botao') }}
    </NuxtLink>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.oQueE') }}</h2>
    <p v-html="t('informacao.oQueETexto')"></p>

    <h3>{{ t('informacao.comoUtilizar') }}</h3>
    <ol class="passos" data-testid="como-utilizar">
      <li v-for="item in passos" :key="item.id">
        <span v-html="t(item.passo)"></span>
        <div>
          <button
            class="btn btn--pequeno passos__botao"
            type="button"
            :data-testid="`ver-passos-${item.id}`"
            @click="guiaAberto = item"
          >
            <Icone nome="camara" /> {{ t('informacao.verPassos') }}
          </button>
        </div>
      </li>
    </ol>
  </section>

  <GuiaPassos :item="guiaAberto" @fechar="guiaAberto = null" />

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
    <p v-html="t('informacao.privacidade4')"></p>
    <p v-html="t('informacao.privacidade5')"></p>
  </section>

  <section class="cartao">
    <h2>{{ t('informacao.termos') }}</h2>
    <p v-html="t('informacao.termos1')"></p>
    <p>{{ t('informacao.termos2') }}</p>
  </section>

  <footer class="fraco" style="margin-top: 1.5rem; text-align: center; font-size: var(--letra-md)">
    {{ t('informacao.rodape', { versao }) }}
  </footer>
</template>

<style scoped>
/* Ordem de utilização da app (passos numerados). */
.passos {
  margin: 0;
  padding-left: 1.3rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.passos__botao {
  margin-top: 0.35rem;
}
</style>
