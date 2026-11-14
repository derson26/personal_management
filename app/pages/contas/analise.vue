<script setup lang="ts">
import type { Conta } from '~/types/dominio'
import { formatarMontante } from '~/utils/formato'
import { ehContaInvestimento } from '~/utils/dominio'
import { gerarPdfAnalise, nomeAnalise, type ColunaAnalise, type LinhaAnalise } from '~/utils/analise'
import { descarregar } from '~/utils/download'

const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.analiseTitulo')} — Personal Management`) })

const { data: lista } = useDados<Conta>('contas')
const aDescarregar = ref(false)

const colunas = computed<ColunaAnalise[]>(() => [
  { rotulo: t('comum.conta'), chave: 'conta' },
  { rotulo: t('comum.tipo'), chave: 'tipo' },
  { rotulo: t('comum.saldo'), chave: 'saldo', alinharDireita: true },
])

const ORDEM_TIPOS = ['Ordem', 'Carteira', 'Poupança', 'Investimento', 'Refeição']

/** Valor total de uma conta: saldo líquido + valor atual (contas de investimento). */
function valorTotalDaConta(conta: Conta): number {
  return ehContaInvestimento(conta) ? conta.valor + (conta.valor_atual ?? 0) : conta.valor
}

// Só as contas da moeda escolhida.
const { sigla } = useMoedaAtiva()

const contas = computed(() =>
  (lista.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value).sort((a, b) => {
    const ta = ORDEM_TIPOS.indexOf(a.tipo_de_conta)
    const tb = ORDEM_TIPOS.indexOf(b.tipo_de_conta)
    if (ta !== tb) return ta - tb
    return a.nome.localeCompare(b.nome)
  }),
)

const linhas = computed<LinhaAnalise[]>(() =>
  contas.value.map((c) => ({
    conta: c.nome,
    tipo: c.tipo_de_conta,
    saldo: formatarMontante(valorTotalDaConta(c), c.sigla_da_moeda),
  })),
)

/** Totais por moeda (uma linha por moeda). */
const totais = computed<LinhaAnalise[]>(() => {
  const porMoeda = new Map<string, number>()
  for (const c of contas.value) {
    porMoeda.set(c.sigla_da_moeda, (porMoeda.get(c.sigla_da_moeda) ?? 0) + valorTotalDaConta(c))
  }
  return [...porMoeda.entries()].map(([sigla, total]) => ({
    conta: `${t('comum.total')} ${sigla}`,
    tipo: '',
    saldo: formatarMontante(total, sigla),
  }))
})

async function descarregarAnalise() {
  aDescarregar.value = true
  try {
    const bytes = await gerarPdfAnalise(t('contas.analiseTitulo'), colunas.value, [
      ...linhas.value,
      ...totais.value,
    ])
    descarregar(bytes, nomeAnalise('contas'), 'application/pdf')
  } finally {
    aDescarregar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('contas.saldoPorConta') }}</h2>
      <div class="acoes">
        <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
        <button
          class="btn btn--primario"
          type="button"
          :disabled="aDescarregar || !contas.length"
          @click="descarregarAnalise"
        >
          {{ aDescarregar ? t('comum.aGerar') : t('comum.descargarPdf') }}
        </button>
      </div>
    </div>

    <SeletorMoeda />

    <p v-if="!contas.length" class="fraco">{{ t('contas.semContasAnalise') }}</p>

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
          <tr v-for="(total, i) in totais" :key="i">
            <td v-for="c in colunas" :key="c.chave" :class="{ 'tabela__num': c.alinharDireita }">
              {{ total[c.chave] }}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
