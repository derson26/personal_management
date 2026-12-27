<script setup lang="ts">
/**
 * Campos «Ano» e «Plano» da barra de filtros dos Gastos e dos Rendimentos
 * (página e Análise). O select do plano só mostra os planos do ano escolhido, com
 * o plano Ativo separado dos outros (anteriores e arquivados).
 */
import type { Plano } from '~/types/dominio'
import { mesNoAno } from '~/utils/anos'

const props = defineProps<{
  /** Meses («MM-AAAA») com plano ou registos na moeda escolhida, do mais recente para o mais antigo. */
  meses: string[]
  planos: Plano[]
  sigla: string
}>()
const ano = defineModel<string>('ano', { required: true })
const plano = defineModel<string>('plano', { required: true })
const { t } = useI18n()

/** Com o ano escolhido basta o mês («Dezembro»), para caber no telemóvel. */
const rotuloMes = (m: string) => (ano.value ? nomeDoMes(m).replace(/\s*\d{4}$/, '') : nomeDoMes(m))
const doAno = computed(() => props.meses.filter((m) => mesNoAno(m, ano.value)))
const grupos = computed(() => {
  const ativos = new Set(
    props.planos.filter((p) => p.estado === 'Ativo' && p.sigla_da_moeda === props.sigla).map((p) => p.mes_ano),
  )
  return [
    { rotulo: t('painel.planosAtivos'), meses: doAno.value.filter((m) => ativos.has(m)) },
    { rotulo: t('painel.outrosPlanos'), meses: doAno.value.filter((m) => !ativos.has(m)) },
  ].filter((g) => g.meses.length)
})

// Um plano que não é da moeda ou do ano escolhidos volta a «Todos» (não
// enquanto os dados carregam: a lista vazia apagaria a escolha feita noutra página).
watch(
  doAno,
  (lista) => {
    if (plano.value && lista.length && !lista.includes(plano.value)) plano.value = ''
  },
  { immediate: true },
)
</script>

<template>
  <SeletorAno id="analise-ano" v-model="ano" :meses="meses" />
  <div class="campo">
    <label for="analise-plano">{{ t('gastos.planoAnalise') }}</label>
    <select id="analise-plano" v-model="plano" data-testid="analise-plano">
      <option value="">{{ t('comum.todos') }}</option>
      <optgroup v-for="grupo in grupos" :key="grupo.rotulo" :label="grupo.rotulo">
        <option v-for="m in grupo.meses" :key="m" :value="m">{{ rotuloMes(m) }}</option>
      </optgroup>
    </select>
  </div>
</template>
