<script setup lang="ts">
import type { ContaBase, Desafio } from '~/types/dominio'

const props = defineProps<{
  moeda: string
  sigla: string
  desafio: Desafio | null
  base: number
  contas: ContaBase[]
}>()

const anos = ref(5)
const taxas = ref<number[]>([])

const percentagem = computed(() => props.desafio?.percentagem ?? 0)

/** Recomeça com a percentagem do desafio quando ele muda. */
watch(
  percentagem,
  (pct) => {
    const n = Math.min(50, Math.max(1, Math.floor(Number(anos.value) || 1)))
    taxas.value = Array.from({ length: n }, () => pct)
  },
  { immediate: true },
)

/** Ajusta o número de taxas ao mudar os anos (preserva as já editadas). */
watch(anos, (novo) => {
  const n = Math.min(50, Math.max(1, Math.floor(Number(novo) || 1)))
  const pct = percentagem.value
  taxas.value = Array.from({ length: n }, (_, i) => taxas.value[i] ?? pct)
})

/** Juros compostos: cada ano acumula sobre o valor do ano anterior. */
const linhas = computed(() => {
  let acumulado = props.base
  const pctInicial = percentagem.value
  return taxas.value.map((taxa, i) => {
    // O primeiro ano fica bloqueado na percentagem definida no desafio.
    const taxaEfetiva = i === 0 ? pctInicial : taxa
    const juros = acumulado * (taxaEfetiva / 100)
    acumulado += juros
    return {
      ano: i + 1,
      taxa: taxaEfetiva,
      juros: Math.round(juros),
      acumulado: Math.round(acumulado),
    }
  })
})

const totalFinal = computed(() => {
  const atual = linhas.value
  return atual.length ? atual[atual.length - 1].acumulado : props.base
})

const jurosTotal = computed(() => totalFinal.value - props.base)
</script>

<template>
  <section class="cartao">
    <h2>{{ moeda }} <span class="badge">{{ sigla }}</span></h2>

    <template v-if="desafio">
      <p class="fraco">
        Desafio de {{ formatarNumero(desafio.percentagem, 2) }}% até
        {{ formatarData(desafio.data_fim) }}.
      </p>

      <div class="campo">
        <label :for="`simular-anos-${sigla}`">Número de anos (renovar)</label>
        <input
          :id="`simular-anos-${sigla}`"
          v-model.number="anos"
          type="number"
          min="1"
          max="50"
          step="1"
        />
      </div>

      <div class="grelha" style="margin-top: 0.75rem">
        <div class="indicador">
          <span class="indicador__rotulo">Valor inicial</span>
          <span class="indicador__valor">{{ formatarDinheiro(base, sigla) }}</span>
        </div>
      </div>

      <ul class="lista-base">
        <li v-for="conta in contas" :key="conta.id_conta">
          {{ conta.nome }} {{ formatarDinheiro(conta.base, sigla) }}
        </li>
      </ul>

      <div class="juros">
        <div v-for="(linha, i) in linhas" :key="linha.ano" class="juros__ano">
          <div class="juros__topo">
            <span class="juros__rotulo">Ano {{ linha.ano }}</span>
            <span class="juros__taxa-campo">
              <input
                v-model.number="taxas[i]"
                :disabled="i === 0"
                type="number"
                step="0.01"
                class="juros__taxa"
                :aria-label="`Taxa do ano ${linha.ano} (%)`"
                :title="i === 0 ? 'Percentagem definida no desafio' : ''"
              />
              <span>%</span>
            </span>
          </div>
          <div class="juros__detalhe">
            <span>Juros {{ formatarDinheiro(linha.juros, sigla) }}</span>
            <span>Acumulado {{ formatarDinheiro(linha.acumulado, sigla) }}</span>
          </div>
        </div>
      </div>

      <div class="grelha" style="margin-top: 0.75rem">
        <div class="indicador">
          <span class="indicador__rotulo">Total no final</span>
          <span class="indicador__valor">{{ formatarDinheiro(totalFinal, sigla) }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">Juros acumulados</span>
          <span
            class="indicador__valor"
            :class="jurosTotal >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'"
          >
            {{ formatarDinheiro(jurosTotal, sigla) }}
          </span>
        </div>
      </div>
    </template>

    <p v-else class="aviso aviso--info">
      Bloqueada — ainda não há desafio em {{ moeda }}.
      <NuxtLink :to="`/desafios/inserir?moeda=${encodeURIComponent(moeda)}`">
        Cria o desafio
      </NuxtLink>.
    </p>
  </section>
</template>
