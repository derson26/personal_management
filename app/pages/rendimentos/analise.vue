<script setup lang="ts">
import type { Rendimento } from '~/types/dominio'
import { formatarMontante, indiceMesAno, nomeDoMes } from '~/utils/formato'
import { gerarPdfAnalise, nomeAnalise, type ColunaAnalise, type LinhaAnalise } from '~/utils/analise'
import { descarregar } from '~/utils/download'

const { t } = useI18n()

useHead({ title: computed(() => `${t('rendimentos.analiseTitulo')} — Personal Management`) })

const { data: lista } = useDados<Rendimento>('rendimentos')
const aDescarregar = ref(false)

const colunas = computed<ColunaAnalise[]>(() => [
  { rotulo: t('comum.plano'), chave: 'plano' },
  { rotulo: t('rendimentos.totalRendimento'), chave: 'total', alinharDireita: true },
])

// Só os rendimentos da moeda escolhida (há um plano por mês e por moeda).
const { sigla } = useMoedaAtiva()
const daMoeda = computed(() => (lista.value ?? []).filter((r) => r.sigla_da_moeda === sigla.value))

const grupos = computed(() => {
  const mapa = new Map<string, { total: number; sigla: string }>()
  for (const r of daMoeda.value) {
    const g = mapa.get(r.mes_ano) ?? { total: 0, sigla: r.sigla_da_moeda }
    g.total += r.valor
    mapa.set(r.mes_ano, g)
  }
  return [...mapa.entries()]
    .map(([mes_ano, g]) => ({ mes_ano, total: g.total, sigla: g.sigla }))
    .sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
})

const totalGeral = computed(() => daMoeda.value.reduce((s, r) => s + r.valor, 0))

const linhas = computed<LinhaAnalise[]>(() =>
  grupos.value.map((g) => ({
    plano: nomeDoMes(g.mes_ano),
    total: formatarMontante(g.total, g.sigla),
  })),
)

const totais = computed<LinhaAnalise>(() => ({
  plano: t('comum.total'),
  total: formatarMontante(totalGeral.value, sigla.value),
}))

async function descarregarAnalise() {
  aDescarregar.value = true
  try {
    const bytes = await gerarPdfAnalise(t('rendimentos.analiseTitulo'), colunas.value, [
      ...linhas.value,
      totais.value,
    ])
    descarregar(bytes, nomeAnalise('rendimentos'), 'application/pdf')
  } finally {
    aDescarregar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('rendimentos.porPlano') }}</h2>
      <div class="acoes">
        <NuxtLink class="btn" to="/rendimentos">{{ t('rendimentos.verRendimentos') }}</NuxtLink>
        <button
          class="btn btn--primario"
          type="button"
          :disabled="aDescarregar || !grupos.length"
          @click="descarregarAnalise"
        >
          {{ aDescarregar ? t('comum.aGerar') : t('comum.descargarPdf') }}
        </button>
      </div>
    </div>

    <SeletorMoeda />

    <p v-if="!grupos.length" class="fraco">{{ t('rendimentos.semRendimentosAnalise') }}</p>

    <!-- Tabela larga: scroll horizontal quando não cabe (telemóvel ou desktop). -->
    <div v-else class="tabela-scroll" tabindex="0" role="region" :aria-label="t('comum.analise')">
      <table class="tabela">
        <thead>
          <tr>
            <th v-for="c in colunas" :key="c.chave" :class="{ 'tabela__num': c.alinharDireita }">
              {{ c.rotulo }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(linha, i) in linhas" :key="i">
            <td v-for="c in colunas" :key="c.chave" :class="{ 'tabela__num': c.alinharDireita }">
              {{ linha[c.chave] }}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td v-for="c in colunas" :key="c.chave" :class="{ 'tabela__num': c.alinharDireita }">
              {{ totais[c.chave] }}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
