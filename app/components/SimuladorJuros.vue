<script setup lang="ts">
import type { ContaBase, Desafio } from '~/types/dominio'

const { t } = useI18n()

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
const linhas = computed(() => simularJurosCompostos(props.base, taxas.value, percentagem.value))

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
        {{
          t('desafios.simuladorDescricao', {
            percentagem: formatarNumero(desafio.percentagem, 2),
            data: formatarData(desafio.data_fim),
          })
        }}
      </p>

      <div class="campo">
        <label :for="`simular-anos-${sigla}`">{{ t('desafios.numeroAnos') }}</label>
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
          <span class="indicador__rotulo">{{ t('desafios.valorInicial') }}</span>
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
            <span class="juros__rotulo">{{ t('desafios.ano', { ano: linha.ano }) }}</span>
            <span class="juros__taxa-campo">
              <input
                v-model.number="taxas[i]"
                :disabled="i === 0"
                type="number"
                step="0.01"
                class="juros__taxa"
                :aria-label="t('desafios.taxaAno', { ano: linha.ano })"
                :title="i === 0 ? t('desafios.percentagemDefinida') : ''"
              />
              <span>%</span>
            </span>
          </div>
          <div class="juros__detalhe">
            <span>{{ t('desafios.juros', { valor: formatarDinheiro(linha.juros, sigla) }) }}</span>
            <span>{{ t('desafios.acumulado', { valor: formatarDinheiro(linha.acumulado, sigla) }) }}</span>
          </div>
        </div>
      </div>

      <div class="grelha" style="margin-top: 0.75rem">
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('desafios.totalFinal') }}</span>
          <span class="indicador__valor">{{ formatarDinheiro(totalFinal, sigla) }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('desafios.jurosAcumulados') }}</span>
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
      {{ t('desafios.bloqueada', { moeda }) }}
      <NuxtLink :to="`/desafios/inserir?moeda=${encodeURIComponent(moeda)}`">
        {{ t('desafios.criarDesafio') }}
      </NuxtLink>.
    </p>
  </section>
</template>
