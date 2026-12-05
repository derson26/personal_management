<script setup lang="ts">
/**
 * Campos da moeda e da estratégia de uma ação (posição): a **moeda do ativo**
 * (por omissão, a da conta), a **taxa de câmbio** manual quando o ativo está
 * noutra moeda (1 {ativo} = ? {conta}, como na transferência entre moedas), o
 * preço médio, o último preço (last price), a **variação de preço** (só leitura:
 * último − médio, em valor e %) e o Preço Ao Qual Venderia Hoje (PAQVH) — por unidade, na moeda do
 * ativo —, a estratégia (Manter/Acumular) e a capitalização (Nano Cap ... Mega Cap). Usado em `contas/posicao-inserir.vue`
 * e no formulário de ação de `contas/inserir.vue`. Os preços chegam em unidades
 * da moeda (o formulário converte para cêntimos com `paraCentimos`).
 *
 * A taxa vem dos câmbios do utilizador (`/cambios`): ao escolher a moeda (ou se o
 * campo estiver vazio) é preenchida com o câmbio guardado; se ainda não existir,
 * o servidor guarda a que for usada.
 */
import type { TaxaCambio } from '~/types/dominio'
import { taxaEntre } from '~/utils/cambios'

const props = defineProps<{
  /** Prefixo dos ids dos campos (`posicao` → `#posicao-preco-medio`, ...). */
  prefixo: string
  /** Moeda da conta de investimento escolhida. */
  siglaConta: string
}>()

const precoMedio = defineModel<number | null>('precoMedio', { default: null })
const precoVendaHoje = defineModel<number | null>('precoVendaHoje', { default: null })
/** Último preço (last price), por unidade, na moeda do ativo. */
const precoUltimo = defineModel<number | null>('precoUltimo', { default: null })
const estrategia = defineModel<string>('estrategia', { default: '' })
/** Capitalização de mercado ('' = sem). */
const capitalizacao = defineModel<string>('capitalizacao', { default: '' })
/** Sigla da moeda do ativo ('' = a da conta). */
const moeda = defineModel<string>('moeda', { default: '' })
const taxaCambio = defineModel<number | null>('taxaCambio', { default: null })

const { t } = useI18n()
const { moedas } = useMoedas()
const { data: taxas } = useDados<TaxaCambio>('taxas-cambio')

const ids = computed(() => ({
  moeda: `${props.prefixo}-moeda`,
  taxa: `${props.prefixo}-taxa-cambio`,
  medio: `${props.prefixo}-preco-medio`,
  venda: `${props.prefixo}-paqvh`,
  ultimo: `${props.prefixo}-preco-ultimo`,
  variacao: `${props.prefixo}-variacao-preco`,
  estrategia: `${props.prefixo}-estrategia`,
  capitalizacao: `${props.prefixo}-capitalizacao`,
}))

/** Moeda efetiva do ativo (a da conta quando não foi escolhida). */
const sigla = computed(() => moeda.value || props.siglaConta)
const outraMoeda = computed(() => sigla.value !== props.siglaConta)

/** Câmbio guardado de 1 {ativo} em {conta} (`null` se não existir). */
const cambioGuardado = computed(() => (outraMoeda.value ? taxaEntre(taxas.value, sigla.value, props.siglaConta) : null))

/** O utilizador escolheu outra moeda: usa o câmbio guardado dessa moeda (ou limpa). */
function escolherMoeda(nova: string) {
  moeda.value = nova
  taxaCambio.value = nova === props.siglaConta ? null : taxaEntre(taxas.value, nova, props.siglaConta)
}

// Campo vazio (câmbios carregados depois, ou outra conta): preenche com o guardado.
watch(
  [cambioGuardado, outraMoeda],
  () => {
    if (outraMoeda.value && taxaCambio.value === null && cambioGuardado.value !== null) {
      taxaCambio.value = cambioGuardado.value
    }
  },
  { immediate: true },
)

/** Variação de preço (último − médio), calculada; não é editável nem é gravada. */
const variacao = computed(() =>
  variacaoPreco(
    precoMedio.value === null ? null : paraCentimos(precoMedio.value),
    precoUltimo.value === null ? null : paraCentimos(precoUltimo.value),
  ),
)
const textoVariacao = computed(() => (variacao.value ? textoVariacaoPreco(variacao.value, sigla.value) : ''))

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
      <select :id="ids.moeda" :value="sigla" @change="escolherMoeda(($event.target as HTMLSelectElement).value)">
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
    <small v-if="cambioGuardado === null" class="fraco" :data-testid="`${prefixo}-cambio-novo`">
      {{ t('cambios.seraGuardado') }}
    </small>
    <small v-else-if="taxaCambio === cambioGuardado" class="fraco" :data-testid="`${prefixo}-cambio-guardado`">
      {{ t('cambios.preenchido') }}
    </small>
    <button
      v-else
      class="btn btn--pequeno"
      type="button"
      :data-testid="`${prefixo}-usar-cambio`"
      @click="taxaCambio = cambioGuardado"
    >
      {{ t('cambios.usarGuardado', { cambio: `1 ${sigla} = ${formatarNumero(cambioGuardado, 6)} ${siglaConta}` }) }}
    </button>
  </template>

  <div class="linha">
    <div class="campo">
      <label :for="ids.medio">{{ t('contas.precoMedioMoeda', { sigla }) }}</label>
      <CampoNumero :id="ids.medio" v-model="precoMedio" min="0" />
    </div>
    <div class="campo">
      <label :for="ids.ultimo">{{ t('contas.precoUltimoMoeda', { sigla }) }}</label>
      <CampoNumero :id="ids.ultimo" v-model="precoUltimo" min="0" />
    </div>
  </div>
  <div class="linha">
    <div class="campo">
      <label :for="ids.variacao" :title="t('contas.variacaoPrecoAjuda')">{{ t('contas.variacaoPrecoMoeda', { sigla }) }}</label>
      <input
        :id="ids.variacao"
        type="text"
        readonly
        tabindex="-1"
        class="campo--calculado"
        :class="{
          'saldo-conta__valor--positivo': variacao && variacao.valor > 0,
          'saldo-conta__valor--negativo': variacao && variacao.valor < 0,
        }"
        :value="textoVariacao"
        :placeholder="t('contas.variacaoPrecoVazio')"
        :title="t('contas.variacaoPrecoAjuda')"
        :data-testid="ids.variacao"
      />
    </div>
    <div class="campo">
      <label :for="ids.venda" :title="t('contas.paqvh')">{{ t('contas.paqvhMoeda', { sigla }) }}</label>
      <CampoNumero :id="ids.venda" v-model="precoVendaHoje" min="0" />
    </div>
  </div>
  <p
    v-if="outraMoeda && taxaCambio && (precoMedio !== null || precoUltimo !== null || precoVendaHoje !== null)"
    class="aviso aviso--info"
    :data-testid="`${prefixo}-conversao`"
  >
    {{
      t('contas.cambioAcaoResumo', {
        medio: convertido(precoMedio),
        ultimo: convertido(precoUltimo),
        paqvh: convertido(precoVendaHoje),
      })
    }}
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
    <div class="campo">
      <label :for="ids.capitalizacao">{{ t('contas.capitalizacao') }}</label>
      <select :id="ids.capitalizacao" v-model="capitalizacao">
        <option value="">{{ t('contas.semCapitalizacao') }}</option>
        <option v-for="opcao in CAPITALIZACOES_POSICAO" :key="opcao" :value="opcao">{{ opcao }}</option>
      </select>
    </div>
  </div>
</template>
