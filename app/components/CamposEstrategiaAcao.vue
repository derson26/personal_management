<script setup lang="ts">
/**
 * Campos da moeda e da estratégia de uma ação (posição): a **moeda do ativo**
 * (por omissão, a da conta), a **taxa de câmbio** manual quando o ativo está
 * noutra moeda (1 {ativo} = ? {conta}, como na transferência entre moedas), o
 * preço médio e o Preço Ao Qual Venderia Hoje (PAQVH) — por unidade, na moeda do
 * ativo — e a estratégia (Manter/Acumular). Usado em `contas/posicao-inserir.vue`
 * e no formulário de ação de `contas/inserir.vue`. Os preços chegam em unidades
 * da moeda (o formulário converte para cêntimos com `paraCentimos`).
 */
const props = defineProps<{
  /** Prefixo dos ids dos campos (`posicao` → `#posicao-preco-medio`, ...). */
  prefixo: string
  /** Moeda da conta de investimento escolhida. */
  siglaConta: string
}>()

const precoMedio = defineModel<number | null>('precoMedio', { default: null })
const precoVendaHoje = defineModel<number | null>('precoVendaHoje', { default: null })
const estrategia = defineModel<string>('estrategia', { default: '' })
/** Sigla da moeda do ativo ('' = a da conta). */
const moeda = defineModel<string>('moeda', { default: '' })
const taxaCambio = defineModel<number | null>('taxaCambio', { default: null })

const { t } = useI18n()
const { moedas } = useMoedas()

const ids = computed(() => ({
  moeda: `${props.prefixo}-moeda`,
  taxa: `${props.prefixo}-taxa-cambio`,
  medio: `${props.prefixo}-preco-medio`,
  venda: `${props.prefixo}-paqvh`,
  estrategia: `${props.prefixo}-estrategia`,
}))

/** Moeda efetiva do ativo (a da conta quando não foi escolhida). */
const sigla = computed(() => moeda.value || props.siglaConta)
const outraMoeda = computed(() => sigla.value !== props.siglaConta)

/** Preço convertido para a moeda da conta (texto), ou «—». */
function convertido(valor: number | null): string {
  const centimos = converterParaConta(valor === null ? null : paraCentimos(valor), taxaCambio.value)
  return centimos === null ? '—' : formatarDinheiro(centimos, props.siglaConta)
}
</script>

<template>
  <div class="linha">
    <div class="campo">
      <label :for="ids.moeda">{{ t('contas.moedaAtivo') }}</label>
      <select :id="ids.moeda" :value="sigla" @change="moeda = ($event.target as HTMLSelectElement).value">
        <option v-for="item in moedas" :key="item.sigla" :value="item.sigla">
          {{ item.moeda }} ({{ item.sigla }})
        </option>
      </select>
    </div>
    <div v-if="outraMoeda" class="campo" :data-testid="`${prefixo}-cambio`">
      <label :for="ids.taxa">{{ t('contas.cambioAcaoRotulo', { moeda: sigla, conta: siglaConta }) }}</label>
      <CampoNumero :id="ids.taxa" v-model="taxaCambio" min="0" :placeholder="t('contas.cambioPlaceholder')" />
    </div>
  </div>
  <template v-if="outraMoeda">
    <small class="fraco">{{ t('contas.cambioAcaoAjuda', { moeda: sigla, conta: siglaConta }) }}</small>
  </template>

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
  <p
    v-if="outraMoeda && taxaCambio && (precoMedio !== null || precoVendaHoje !== null)"
    class="aviso aviso--info"
    :data-testid="`${prefixo}-conversao`"
  >
    {{ t('contas.cambioAcaoResumo', { medio: convertido(precoMedio), paqvh: convertido(precoVendaHoje) }) }}
  </p>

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
