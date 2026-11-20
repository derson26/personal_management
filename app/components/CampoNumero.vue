<script setup lang="ts">
/**
 * Campo para números decimais que aceita vírgula **ou** ponto (o teclado
 * numérico do iPhone em português só mostra a vírgula, e um `type="number"`
 * recusava-a). É um `type="text"` com `inputmode="decimal"` (abre o teclado
 * numérico) e o texto é lido com `lerNumero`; o `v-model` recebe o número (ou
 * `null` com o campo vazio ou inválido). `min`/`max` continuam a ser validados
 * pelo formulário (`setCustomValidity`), como num `type="number"`. Os outros
 * atributos (id, placeholder, disabled, ...) passam para o `<input>`.
 */
import { lerNumero } from '~/utils/formato'

const props = defineProps<{
  modelValue?: number | string | null
  min?: number | string
  max?: number | string
}>()
const emit = defineEmits<{ 'update:modelValue': [valor: number | null] }>()
const { t, lingua } = useI18n()

const campo = ref<HTMLInputElement | null>(null)

/** Mostra um número com o separador decimal da língua (vírgula, exceto em inglês). */
function mostrar(valor: number | string | null | undefined): string {
  const numero = lerNumero(valor ?? null)
  if (numero === null) return typeof valor === 'string' ? valor : ''
  const texto = String(numero)
  return lingua.value === 'en' ? texto : texto.replace('.', ',')
}

const texto = ref(mostrar(props.modelValue))

// Valor mudado por fora (ex.: «Editar reforço», taxa guardada): atualiza o texto,
// mas não estraga o que a pessoa está a escrever («1,» ainda vale 1).
watch(
  () => props.modelValue,
  (valor) => {
    if (lerNumero(valor ?? null) !== lerNumero(texto.value)) texto.value = mostrar(valor)
  },
)

const limite = (valor: number | string | undefined) => (valor === undefined || valor === '' ? null : lerNumero(valor))

/** Mensagem de validação (vazia quando está tudo bem). */
const invalido = computed(() => {
  if (!texto.value.trim()) return ''
  const numero = lerNumero(texto.value)
  if (numero === null) return t('comum.numeroInvalido')
  const minimo = limite(props.min)
  const maximo = limite(props.max)
  if (minimo !== null && numero < minimo) return t('comum.numeroMinimo', { valor: mostrar(minimo) })
  if (maximo !== null && numero > maximo) return t('comum.numeroMaximo', { valor: mostrar(maximo) })
  return ''
})

watch([invalido, campo], ([mensagem]) => campo.value?.setCustomValidity(mensagem), { immediate: true })

function aoEscrever(evento: Event) {
  texto.value = (evento.target as HTMLInputElement).value
  emit('update:modelValue', lerNumero(texto.value))
}
</script>

<template>
  <input
    ref="campo"
    :value="texto"
    type="text"
    inputmode="decimal"
    autocomplete="off"
    :aria-invalid="invalido ? 'true' : undefined"
    @input="aoEscrever"
  />
</template>
