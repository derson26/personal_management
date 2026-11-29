<script setup lang="ts">
import type { PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { percentagensPorPlano } from '~/utils/plano'
import { formatarMontante, indiceMesAno, nomeDoMes } from '~/utils/formato'
import { gerarPdfAnalise, nomeAnalise, type ColunaAnalise, type LinhaAnalise, type SeccaoPdfAnalise } from '~/utils/analise'
import { descarregar } from '~/utils/download'

const { t } = useI18n()

useHead({ title: computed(() => `${t('rendimentos.analiseTitulo')} — Personal Management`) })

const { data: lista } = useDados<Rendimento>('rendimentos')
const { data: planos } = useDados<Plano>('planos')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const aDescarregar = ref(false)
/** Lista dos cards (por baixo da tabela): dá o detalhe de cada registo ao PDF. */
const detalheRendimentos = useTemplateRef<{ detalhePdf: () => SeccaoPdfAnalise }>('detalheRendimentos')

const colunas = computed<ColunaAnalise[]>(() => [
  { rotulo: t('comum.plano'), chave: 'plano' },
  { rotulo: t('rendimentos.registados'), chave: 'registados', alinharDireita: true },
  { rotulo: t('comum.reforco'), chave: 'reforco', alinharDireita: true },
  { rotulo: t('rendimentos.totalRendimento'), chave: 'total', alinharDireita: true },
])

// Só os rendimentos da moeda escolhida (há um plano por mês e por moeda).
const { sigla } = useMoedaAtiva()
const daMoeda = computed(() => (lista.value ?? []).filter((r) => r.sigla_da_moeda === sigla.value))

/**
 * Por plano: rendimentos registados + reforços do plano (Necessidade e Lazer,
 * `Percentagem_Plano.reforco_*`), como em Ver > Rendimentos. Os reforços são
 * calculados (não são linhas da BD); um plano só com reforço também aparece.
 */
const grupos = computed(() => {
  const mapa = new Map<string, { registados: number; reforco: number }>()
  const grupo = (mes_ano: string) => {
    let g = mapa.get(mes_ano)
    if (!g) {
      g = { registados: 0, reforco: 0 }
      mapa.set(mes_ano, g)
    }
    return g
  }
  for (const r of daMoeda.value) grupo(r.mes_ano).registados += r.valor
  const percentagens = percentagensPorPlano(listaPercentagens.value ?? [])
  for (const plano of planos.value ?? []) {
    if (plano.sigla_da_moeda !== sigla.value) continue
    const perc = percentagens[plano.id_plano]
    if (!perc) continue
    const reforco = Math.max(perc.reforco_necessidade ?? 0, 0) + Math.max(perc.reforco_lazer ?? 0, 0)
    if (reforco > 0) grupo(plano.mes_ano).reforco += reforco
  }
  return [...mapa.entries()]
    .map(([mes_ano, g]) => ({ mes_ano, ...g, total: g.registados + g.reforco }))
    .sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
})

const soma = (campo: 'registados' | 'reforco' | 'total') =>
  grupos.value.reduce((s, g) => s + g[campo], 0)

const linhas = computed<LinhaAnalise[]>(() =>
  grupos.value.map((g) => ({
    plano: nomeDoMes(g.mes_ano),
    registados: formatarMontante(g.registados, sigla.value),
    reforco: formatarMontante(g.reforco, sigla.value),
    total: formatarMontante(g.total, sigla.value),
  })),
)

const totais = computed<LinhaAnalise>(() => ({
  plano: t('comum.total'),
  registados: formatarMontante(soma('registados'), sigla.value),
  reforco: formatarMontante(soma('reforco'), sigla.value),
  total: formatarMontante(soma('total'), sigla.value),
}))

async function descarregarAnalise() {
  aDescarregar.value = true
  try {
    const bytes = await gerarPdfAnalise(t('rendimentos.analiseTitulo'), colunas.value, [
      ...linhas.value,
      totais.value,
    ], undefined, {
      quebrarLinhas: true,
      paisagem: true,
      // Tudo: a tabela por plano e, a seguir, cada registo.
      seccoes: detalheRendimentos.value ? [detalheRendimentos.value.detalhePdf()] : [],
    })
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

  <!-- Os cards de cada registo (descrição, conta, repartição, quem inseriu), com
       Ver/Editar/Apagar. A moeda é a do seletor de cima; entram também no PDF. -->
  <RendimentosLista ref="detalheRendimentos" so-lista />
</template>
