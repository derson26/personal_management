<script setup lang="ts">
import type { Gasto, Plano, Rendimento } from '~/types/dominio'
import { formatarMontante, indiceMesAno, nomeDoMes } from '~/utils/formato'
import { gerarPdfAnalise, nomeAnalise, type ColunaAnalise, type LinhaAnalise } from '~/utils/analise'
import { descarregar } from '~/utils/download'

const { t } = useI18n()

useHead({ title: computed(() => `${t('planos.analiseTitulo')} — Personal Management`) })

const { data: planos } = useDados<Plano>('planos')
const { data: rendimentos } = useDados<Rendimento>('rendimentos')
const { data: gastos } = useDados<Gasto>('gastos')
const aDescarregar = ref(false)

const colunas = computed<ColunaAnalise[]>(() => [
  { rotulo: t('comum.plano'), chave: 'plano' },
  { rotulo: t('comum.rendimentos'), chave: 'rendimentos', alinharDireita: true },
  { rotulo: t('comum.gastos'), chave: 'gastos', alinharDireita: true },
  { rotulo: t('comum.saldo'), chave: 'saldo', alinharDireita: true },
])

type GrupoPlano = { mes_ano: string; sigla: string; rendimentos: number; gastos: number }

// Só os planos (e valores) da moeda escolhida: há um plano por mês e por moeda.
const { sigla } = useMoedaAtiva()

const grupos = computed<GrupoPlano[]>(() => {
  const rendPorMes = new Map<string, number>()
  for (const r of rendimentos.value ?? []) {
    if (r.sigla_da_moeda !== sigla.value) continue
    rendPorMes.set(r.mes_ano, (rendPorMes.get(r.mes_ano) ?? 0) + r.valor)
  }
  const gastosPorMes = new Map<string, number>()
  for (const g of gastos.value ?? []) {
    if (g.sigla_da_moeda !== sigla.value) continue
    gastosPorMes.set(g.mes_ano, (gastosPorMes.get(g.mes_ano) ?? 0) + g.valor)
  }
  return (planos.value ?? [])
    .filter((p) => p.sigla_da_moeda === sigla.value)
    .map((p) => ({
      mes_ano: p.mes_ano,
      sigla: p.sigla_da_moeda,
      rendimentos: rendPorMes.get(p.mes_ano) ?? 0,
      gastos: gastosPorMes.get(p.mes_ano) ?? 0,
    }))
    .sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
})


function linhaDe(g: GrupoPlano): LinhaAnalise {
  return {
    plano: nomeDoMes(g.mes_ano),
    rendimentos: formatarMontante(g.rendimentos, g.sigla),
    gastos: formatarMontante(g.gastos, g.sigla),
    saldo: formatarMontante(g.rendimentos - g.gastos, g.sigla),
  }
}

const linhas = computed<LinhaAnalise[]>(() => grupos.value.map(linhaDe))

const totais = computed<LinhaAnalise>(() => {
  const r = grupos.value.reduce((s, g) => s + g.rendimentos, 0)
  const d = grupos.value.reduce((s, g) => s + g.gastos, 0)
  return {
    plano: t('comum.total'),
    rendimentos: formatarMontante(r, sigla.value),
    gastos: formatarMontante(d, sigla.value),
    saldo: formatarMontante(r - d, sigla.value),
  }
})

async function descarregarAnalise() {
  aDescarregar.value = true
  try {
    const bytes = await gerarPdfAnalise(t('planos.analiseTitulo'), colunas.value, [
      ...linhas.value,
      totais.value,
    ])
    descarregar(bytes, nomeAnalise('planos'), 'application/pdf')
  } finally {
    aDescarregar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('planos.porMes') }}</h2>
      <div class="acoes">
        <NuxtLink class="btn" to="/planos">{{ t('planos.verPlanos') }}</NuxtLink>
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

    <p v-if="!grupos.length" class="fraco">{{ t('planos.semPlanosAnalise') }}</p>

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
