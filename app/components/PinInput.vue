<script setup lang="ts">
/**
 * Campo de PIN numérico (6 algarismos) com uma caixa por algarismo.
 * Rejeita qualquer carácter que não seja algarismo ao digitar/colar.
 * O algarismo acabado de digitar aparece brevemente e depois é mascarado (•).
 */
defineOptions({ inheritAttrs: false })

const modelo = defineModel<string>({ required: true })

const inputRef = ref<HTMLInputElement | null>(null)
const revelado = ref(-1) // índice do algarismo atualmente revelado (-1 = todos mascarados)
let temporizador: ReturnType<typeof setTimeout> | null = null

// Um elemento por caixa (o algarismo já introduzido ou vazio).
const algarismos = computed(() => Array.from({ length: 6 }, (_, i) => modelo.value[i] ?? ''))

function aoDigitar(evento: Event) {
  const alvo = evento.target as HTMLInputElement
  const limpo = alvo.value.replace(/\D/g, '').slice(0, 6)
  if (alvo.value !== limpo) {
    alvo.value = limpo
  }

  // Revela o último algarismo digitado por um instante.
  if (limpo.length > modelo.value.length && limpo.length > 0) {
    revelado.value = limpo.length - 1
    if (temporizador) clearTimeout(temporizador)
    temporizador = setTimeout(() => {
      revelado.value = -1
    }, 500)
  }

  modelo.value = limpo
}

function focar() {
  inputRef.value?.focus()
}
</script>

<template>
  <div class="pin" @click="focar">
    <input
      ref="inputRef"
      v-bind="$attrs"
      class="pin__entrada"
      :value="modelo"
      type="text"
      inputmode="numeric"
      maxlength="6"
      autocomplete="off"
      @input="aoDigitar"
    />
    <div
      v-for="(digito, indice) in algarismos"
      :key="indice"
      class="pin__caixa"
      :class="{ 'pin__caixa--ativa': indice === modelo.length }"
    >
      {{ digito ? (indice === revelado ? digito : '•') : '' }}
    </div>
  </div>
</template>

<style scoped>
.pin {
  position: relative;
  display: flex;
  gap: 0.4rem;
  cursor: text;
}

/* Campo real: invisível mas focável, cobre as caixas para captar o teclado. */
.pin__entrada {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  padding: 0;
  opacity: 0;
  pointer-events: none;
}

.pin__caixa {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 3rem;
  font-size: var(--letra-xl);
  font-variant-numeric: tabular-nums;
  color: var(--texto);
  background: var(--fundo-2);
  border: 1px solid var(--borda);
  border-radius: calc(var(--raio) * 0.6);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.pin__caixa--ativa {
  border-color: var(--primaria);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.3);
}
</style>
