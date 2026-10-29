<script setup lang="ts">
/**
 * Campo "mês" (formato `AAAA-MM`, o mesmo do `<input type="month">`) que
 * funciona em todos os browsers. O iOS/Safari não suporta `type="month"` (cai
 * num campo de texto sem seletor de calendário), por isso nesses casos mostra
 * dois `<select>` (mês + ano).
 */
const { t } = useI18n()

const modelo = defineModel<string>({ default: '' })

const props = withDefaults(
  defineProps<{
    /** `id` para associar a um `<label for>` (aponta para o select do mês no fallback). */
    id?: string
    /** Mês mínimo permitido, no formato `AAAA-MM` (opcional). */
    min?: string
    required?: boolean
  }>(),
  { id: undefined, min: '', required: false },
)

/**
 * O `<input type="month">` tem suporte irregular: o Safari de secretária não o
 * suporta (cai em `text`), e no iOS o WebKit até o reconhece (`type` fica
 * `month`), mas renderiza um campo sem o ícone/placeholder de calendário do
 * Chrome. Por isso usamos os dois `<select>` (mês + ano) no iOS e em qualquer
 * browser sem suporte real.
 */
function suportaInputMonth(): boolean {
  if (typeof document === 'undefined') return true
  const input = document.createElement('input')
  input.setAttribute('type', 'month')
  return input.type === 'month'
}

/** iPhone/iPad/iPod (todos os browsers usam WebKit no iOS). */
function ehIOS(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iP(hone|ad|od)/.test(navigator.userAgent)
}

const suportaMonth = suportaInputMonth() && !ehIOS()

/** Ano mínimo (o do `min`, ou o atual). Os `<select>` de ano começam aqui. */
const anoInicial = computed(() => {
  const doMin = props.min ? Number(props.min.slice(0, 4)) : new Date().getFullYear()
  return Number.isFinite(doMin) ? doMin : new Date().getFullYear()
})

/** Mês mínimo (1-12) quando o ano selecionado é o do `min`. */
const mesMinimo = computed(() => {
  const doMin = props.min ? Number(props.min.slice(5, 7)) : 0
  return Number.isFinite(doMin) && doMin >= 1 && doMin <= 12 ? doMin : 0
})

const anos = computed(() => Array.from({ length: 13 }, (_, i) => anoInicial.value + i))

const ano = computed(() => modelo.value.slice(0, 4))
const mes = computed(() => modelo.value.slice(5, 7))

function aoMudarAno(evento: Event) {
  const novoAno = (evento.target as HTMLSelectElement).value
  let novoMes = mes.value || String(Math.max(mesMinimo.value, 1)).padStart(2, '0')
  if (Number(novoAno) === anoInicial.value && mesMinimo.value && Number(novoMes) < mesMinimo.value) {
    novoMes = String(mesMinimo.value).padStart(2, '0')
  }
  modelo.value = `${novoAno}-${novoMes}`
}

function aoMudarMes(evento: Event) {
  const novoMes = (evento.target as HTMLSelectElement).value
  const novoAno = ano.value || String(anoInicial.value)
  modelo.value = `${novoAno}-${novoMes}`
}

/** Desativa os meses anteriores ao `min` quando o ano é o do `min`. */
function mesDesabilitado(indice: number): boolean {
  return ano.value === String(anoInicial.value) && mesMinimo.value > 0 && indice + 1 < mesMinimo.value
}
</script>

<template>
  <input
    v-if="suportaMonth"
    :id="id"
    v-model="modelo"
    type="month"
    :min="min || undefined"
    :required="required"
  />
  <div v-else class="mes-ano">
    <select :id="id" :value="mes" :required="required" :aria-label="t('comum.mes')" @change="aoMudarMes">
      <option value="" disabled>{{ t('comum.mes') }}</option>
      <option
        v-for="(nome, indice) in MESES"
        :key="nome"
        :value="String(indice + 1).padStart(2, '0')"
        :disabled="mesDesabilitado(indice)"
      >
        {{ nome }}
      </option>
    </select>
    <select :value="ano" :required="required" :aria-label="t('comum.ano')" @change="aoMudarAno">
      <option value="" disabled>{{ t('comum.ano') }}</option>
      <option v-for="a in anos" :key="a" :value="String(a)">{{ a }}</option>
    </select>
  </div>
</template>

<style scoped>
.mes-ano {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 0.5rem;
}
</style>
