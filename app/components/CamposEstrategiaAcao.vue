<script setup lang="ts">
/**
 * Campos da estratégia de uma ação (posição): preço médio, Preço Ao Qual
 * Venderia Hoje (PAQVH) — por unidade, na moeda da conta — e a estratégia
 * (Manter/Acumular). Usado em `contas/posicao-inserir.vue` e no formulário de
 * ação de `contas/inserir.vue`. Os preços chegam em unidades da moeda (o
 * formulário converte para cêntimos com `paraCentimos`). Todos são opcionais.
 */
const props = defineProps<{
  /** Prefixo dos ids dos campos (`posicao` → `#posicao-preco-medio`, ...). */
  prefixo: string
  sigla: string
}>()

const precoMedio = defineModel<number | null>('precoMedio', { default: null })
const precoVendaHoje = defineModel<number | null>('precoVendaHoje', { default: null })
const estrategia = defineModel<string>('estrategia', { default: '' })

const { t } = useI18n()

const ids = computed(() => ({
  medio: `${props.prefixo}-preco-medio`,
  venda: `${props.prefixo}-paqvh`,
  estrategia: `${props.prefixo}-estrategia`,
}))
</script>

<template>
  <div class="linha">
    <div class="campo">
      <label :for="ids.medio">{{ t('contas.precoMedioMoeda', { sigla }) }}</label>
      <CampoNumero :id="ids.medio" v-model="precoMedio" min="0" />
    </div>
    <div class="campo">
      <label :for="ids.venda" :title="t('contas.paqvh')">{{ t('contas.paqvhMoeda', { sigla }) }}</label>
      <CampoNumero :id="ids.venda" v-model="precoVendaHoje" min="0" />
    </div>
  </div>

  <div class="linha">
    <div class="campo">
      <label :for="ids.estrategia">{{ t('contas.estrategia') }}</label>
      <select :id="ids.estrategia" v-model="estrategia">
        <option value="">{{ t('contas.semEstrategia') }}</option>
        <option v-for="opcao in ESTRATEGIAS_POSICAO" :key="opcao" :value="opcao">
          {{ t(`contas.estrategia${opcao}`) }}
        </option>
      </select>
    </div>
  </div>
</template>
