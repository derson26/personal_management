<script setup lang="ts">
/**
 * Poupança (menu Finanças › Poupança, só «Ver»): o valor atual, o valor líquido e as
 * contas Poupança e Investimento, como no Desafio (os mesmos componentes e dados), sem
 * precisar de um desafio criado.
 */
const { t } = useI18n()

useHead({ title: computed(() => `${t('poupanca.titulo')} — Personal Management`) })

const { moedasVisiveis } = useValorBase()
const { data: contas } = useDados('contas')
</script>

<template>
  <section>
    <h1>{{ t('poupanca.titulo') }}</h1>
    <p class="fraco">{{ t('poupanca.descricao') }}</p>
    <SeletorMoeda />
  </section>

  <Carregando v-if="!contas" />
  <p v-else-if="!moedasVisiveis.length" class="vazio" data-testid="poupanca-vazia">
    {{ t('poupanca.vazia') }}
    <NuxtLink to="/contas/inserir">{{ t('comum.criarConta') }}</NuxtLink>
  </p>
  <template v-else>
    <section
      v-for="grupo in moedasVisiveis"
      :key="grupo.sigla_da_moeda"
      class="cartao"
      :data-testid="`poupanca-${grupo.sigla_da_moeda}`"
    >
      <h2>{{ grupo.moeda }} <span class="badge">{{ grupo.sigla_da_moeda }}</span></h2>
      <CartaoPoupancaAtual :base="grupo.valor_base" :liquido="grupo.liquido" :sigla="grupo.sigla_da_moeda" />
      <ContasPoupanca v-if="grupo.contas.length" :contas="grupo.contas" :sigla="grupo.sigla_da_moeda" />
      <p v-else class="vazio" data-testid="poupanca-vazia">
        {{ t('poupanca.vazia') }}
        <NuxtLink to="/contas/inserir">{{ t('comum.criarConta') }}</NuxtLink>
      </p>
    </section>
  </template>
</template>
