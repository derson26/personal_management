<script setup lang="ts">
/**
 * Ícone de linha (SVG, 24 × 24, traço da cor do texto) que substitui os emojis
 * nos menus e botões: fica igual em todos os sistemas e ajusta-se ao tamanho da
 * letra (1em). É decorativo (`aria-hidden`): o texto ao lado diz o que é.
 */
import { computed } from 'vue'

/** Círculo como caminho SVG. */
function circulo(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
}
/** Retângulo de cantos arredondados como caminho SVG. */
function retangulo(x: number, y: number, w: number, h: number, r = 2): string {
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`
}

const ICONES = {
  alvo: [circulo(12, 12, 10), circulo(12, 12, 6), circulo(12, 12, 2)],
  atualizar: ['M21 12a9 9 0 1 1-2.64-6.36L21 8', 'M21 3v5h-5'],
  aviso: ['M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 'M12 9v4', 'M12 17h.01'],
  avancar: ['M9 18l6-6-6-6'],
  banco: ['M3 21h18', 'M5 21V10', 'M9.5 21V10', 'M14.5 21V10', 'M19 21V10', 'M2 10l10-6 10 6z'],
  cadeado: [retangulo(4, 11, 16, 10), 'M8 11V7a4 4 0 0 1 8 0v4'],
  calendario: [retangulo(3, 4, 18, 18), 'M16 2v4', 'M8 2v4', 'M3 10h18'],
  camara: ['M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l2-3h6l2 3h3a2 2 0 0 1 2 2z', circulo(12, 13, 4)],
  cambio: ['M7 4 3 8l4 4', 'M3 8h18', 'M17 20l4-4-4-4', 'M21 16H3'],
  certo: ['M20 6 9 17l-5-5'],
  escudo: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  enviar: ['M22 2 11 13', 'M22 2l-7 20-4-9-9-4z'],
  fechar: ['M18 6 6 18', 'M6 6l12 12'],
  gasto: ['M22 17l-8.5-8.5-5 5L2 7', 'M16 17h6v-6'],
  globo: [circulo(12, 12, 10), 'M2 12h20', 'M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20'],
  grafico: ['M3 3v18h18', 'M8 17v-5', 'M13 17V8', 'M18 17v-9'],
  guardar: ['M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z', 'M17 21v-8H7v8', 'M7 3v5h8'],
  informacao: [circulo(12, 12, 10), 'M12 16v-4', 'M12 8h.01'],
  telefone: [
    'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  ],
  codigo: ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
  desligar: ['M2.5 15.5v-2C2.5 10.5 7 8 12 8s9.500 2.500 9.500 5.500v2a1 1 0 0 1-1.200 1l-3.600-.8a1 1 0 0 1-.8-1v-2a12 12 0 0 0-7.800 0v2a1 1 0 0 1-.8 1l-3.600.8a1 1 0 0 1-1.200-1z'],
  microfoneMudo: ['M3 3l18 18', 'M9 9v3a3 3 0 0 0 5.100 2.100', 'M15 9.300V5a3 3 0 0 0-5.900-.7', 'M17 16.900A7 7 0 0 1 5 12v-2', 'M19 10v2c0 .7-.1 1.300-.3 2', 'M12 19v3'],
  lixo: ['M3 6h18', 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'],
  mais: ['M12 5v14', 'M5 12h14'],
  maisOpcoes: [circulo(5, 12, 1), circulo(12, 12, 1), circulo(19, 12, 1)],
  mensagem: ['M21 11.5a8.4 8.4 0 0 1-9 8.4 9.6 9.6 0 0 1-3.6-.7L3 21l1.8-4.8A8 8 0 0 1 3 11.5a8.7 8.7 0 0 1 9-8.4 8.7 8.7 0 0 1 9 8.4z'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  microfone: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'],
  olho: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', circulo(12, 12, 3)],
  pasta: [retangulo(2, 7, 20, 14), 'M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16'],
  pausa: ['M8 5v14', 'M16 5v14'],
  pessoas: [circulo(9, 7, 4), 'M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2', 'M16 3.13a4 4 0 0 1 0 7.75', 'M22 21v-2a4 4 0 0 0-3-3.87'],
  poupanca: [
    'M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z',
    'M2 9v1c0 1.1.9 2 2 2h1',
    'M16 11h.01',
  ],
  relogio: [circulo(12, 12, 10), 'M12 7v5l3 2'],
  rendimento: ['M22 7l-8.5 8.5-5-5L2 17', 'M16 7h6v6'],
  sair: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  seta: ['M19 12H5', 'M12 19l-7-7 7-7'],
  sino: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  tocar: ['M7 4l13 8-13 8z'],
  utilizador: [circulo(12, 8, 4), 'M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1'],
} as const

export type NomeIcone = keyof typeof ICONES

const props = defineProps<{ nome: NomeIcone }>()
const caminhos = computed(() => ICONES[props.nome])
</script>

<template>
  <svg
    class="icone"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="d in caminhos" :key="d" :d="d" />
  </svg>
</template>

<style scoped>
.icone {
  width: 1.15em;
  height: 1.15em;
  flex-shrink: 0;
  vertical-align: -0.2em;
}
</style>
