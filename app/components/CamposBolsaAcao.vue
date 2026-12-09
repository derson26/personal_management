<script setup lang="ts">
/**
 * Campos opcionais do país e da bolsa de negociação de uma ação (posição): País,
 * Nome da Bolsa de Negociação (ex.: NASDAQ) e Código da Bolsa de Negociação (ex.:
 * XNAS). Usado em `FormPosicao.vue` e no formulário de ação de `contas/inserir.vue`.
 * Ids: `<prefixo>-pais`, `<prefixo>-bolsa-nome`, `<prefixo>-bolsa-codigo`.
 */
const props = defineProps<{ prefixo: string }>()

const pais = defineModel<string>('pais', { default: '' })
const bolsaNome = defineModel<string>('bolsaNome', { default: '' })
const bolsaCodigo = defineModel<string>('bolsaCodigo', { default: '' })

const { t } = useI18n()

const ids = computed(() => ({
  pais: `${props.prefixo}-pais`,
  nome: `${props.prefixo}-bolsa-nome`,
  codigo: `${props.prefixo}-bolsa-codigo`,
}))
</script>

<template>
  <div class="linha">
    <div class="campo">
      <label :for="ids.pais">{{ t('contas.paisAcao') }}</label>
      <input :id="ids.pais" v-model="pais" type="text" autocomplete="off" :placeholder="t('contas.placeholderPais')" />
    </div>
    <div class="campo">
      <label :for="ids.nome">{{ t('contas.bolsaNomeOpcional') }}</label>
      <input :id="ids.nome" v-model="bolsaNome" type="text" autocomplete="off" :placeholder="t('contas.placeholderBolsaNome')" />
    </div>
  </div>
  <div class="linha">
    <div class="campo">
      <label :for="ids.codigo">{{ t('contas.bolsaCodigoOpcional') }}</label>
      <input
        :id="ids.codigo"
        v-model="bolsaCodigo"
        type="text"
        autocomplete="off"
        autocapitalize="characters"
        :placeholder="t('contas.placeholderBolsaCodigo')"
      />
    </div>
  </div>
</template>
