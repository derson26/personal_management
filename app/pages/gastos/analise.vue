<script setup lang="ts">
import type { Gasto } from '~/types/dominio'
import { formatarMontante, indiceMesAno, nomeDoMes } from '~/utils/formato'
import { gerarPdfAnalise, nomeAnalise, type ColunaAnalise, type LinhaAnalise, type SeccaoPdfAnalise } from '~/utils/analise'
import { descarregar } from '~/utils/download'

const { t } = useI18n()

useHead({ title: computed(() => `${t('gastos.analiseTitulo')} — Personal Management`) })

const { data: lista } = useDados<Gasto>('gastos')
const aDescarregar = ref(false)
/** Lista dos cards (por baixo da tabela): dá o detalhe de cada registo ao PDF. */
const detalheGastos = useTemplateRef<{ detalhePdf: () => SeccaoPdfAnalise; totaisPdf: () => SeccaoPdfAnalise[] }>('detalheGastos')

const colunas = computed<ColunaAnalise[]>(() => [
  { rotulo: t('comum.plano'), chave: 'plano' },
  { rotulo: t('comum.necessidades'), chave: 'necessidade', alinharDireita: true },
  { rotulo: t('comum.lazer'), chave: 'lazer', alinharDireita: true },
  { rotulo: t('comum.poupanca'), chave: 'poupanca', alinharDireita: true },
  { rotulo: t('comum.total'), chave: 'total', alinharDireita: true },
])

type GrupoGasto = { mes_ano: string; sigla: string; necessidade: number; lazer: number; poupanca: number }

// Só os gastos da moeda escolhida (há um plano por mês e por moeda).
const { sigla } = useMoedaAtiva()

const grupos = computed<GrupoGasto[]>(() => {
  const mapa = new Map<string, GrupoGasto>()
  for (const g of (lista.value ?? []).filter((x) => x.sigla_da_moeda === sigla.value)) {
    const e = mapa.get(g.mes_ano) ?? {
      mes_ano: g.mes_ano,
      sigla: g.sigla_da_moeda,
      necessidade: 0,
      lazer: 0,
      poupanca: 0,
    }
    if (g.tipo_de_gasto === 'Necessidade') e.necessidade += g.valor
    else if (g.tipo_de_gasto === 'Lazer') e.lazer += g.valor
    else if (g.tipo_de_gasto === 'Poupanca') e.poupanca += g.valor
    mapa.set(g.mes_ano, e)
  }
  return [...mapa.values()].sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
})


function linhaDe(g: GrupoGasto): LinhaAnalise {
  return {
    plano: nomeDoMes(g.mes_ano),
    necessidade: formatarMontante(g.necessidade, g.sigla),
    lazer: formatarMontante(g.lazer, g.sigla),
    poupanca: formatarMontante(g.poupanca, g.sigla),
    total: formatarMontante(g.necessidade + g.lazer + g.poupanca, g.sigla),
  }
}

const linhas = computed<LinhaAnalise[]>(() => grupos.value.map(linhaDe))

const totais = computed<LinhaAnalise>(() => {
  const soma = (campo: 'necessidade' | 'lazer' | 'poupanca') =>
    grupos.value.reduce((s, g) => s + g[campo], 0)
  const n = soma('necessidade')
  const l = soma('lazer')
  const p = soma('poupanca')
  return {
    plano: t('comum.total'),
    necessidade: formatarMontante(n, sigla.value),
    lazer: formatarMontante(l, sigla.value),
    poupanca: formatarMontante(p, sigla.value),
    total: formatarMontante(n + l + p, sigla.value),
  }
})

async function descarregarAnalise() {
  aDescarregar.value = true
  try {
    const bytes = await gerarPdfAnalise(t('gastos.analiseTitulo'), colunas.value, [
      ...linhas.value,
      totais.value,
    ], undefined, {
      quebrarLinhas: true,
      paisagem: true,
      // Tudo: a tabela por plano e, a seguir, cada registo.
      seccoes: detalheGastos.value ? [detalheGastos.value.detalhePdf(), ...detalheGastos.value.totaisPdf()] : [],
    })
    descarregar(bytes, nomeAnalise('gastos'), 'application/pdf')
  } finally {
    aDescarregar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('gastos.porPlano') }}</h2>
      <div class="acoes">
        <NuxtLink class="btn" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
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

    <p v-if="!grupos.length" class="fraco">{{ t('gastos.semGastosAnalise') }}</p>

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
  <GastosLista ref="detalheGastos" so-lista />
</template>
