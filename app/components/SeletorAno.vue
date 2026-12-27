<script setup lang="ts">
/**
 * Campo «Ano» dos planos: «Todos» e os anos dos `meses` («MM-AAAA»), do
 * mais recente para o mais antigo. Se o ano escolhido deixar de existir (ex.: ao
 * mudar de moeda), volta a «Todos».
 */
import { anosDosMeses } from '~/utils/anos'

const props = defineProps<{ id: string; meses: string[] }>()
const ano = defineModel<string>({ required: true })
const { t } = useI18n()

const anos = computed(() => anosDosMeses(props.meses))
// Sem anos os dados ainda estão a carregar: não apagar a escolha.
watch(
  anos,
  (lista) => {
    if (ano.value && lista.length && !lista.includes(ano.value)) ano.value = ''
  },
  { immediate: true },
)
</script>

<template>
  <div class="campo">
    <label :for="id">{{ t('comum.ano') }}</label>
    <select :id="id" v-model="ano" data-testid="filtro-ano">
      <option value="">{{ t('comum.todosAnos') }}</option>
      <option v-for="a in anos" :key="a" :value="a">{{ a }}</option>
    </select>
  </div>
</template>
