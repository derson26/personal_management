<script setup lang="ts">
import type { Conta } from '~/types/dominio'
import { formatarMontante } from '~/utils/formato'
import { gerarPdfAnalise, nomeAnalise, type ColunaAnalise, type LinhaAnalise } from '~/utils/analise'
import { descarregar } from '~/utils/download'

useHead({ title: 'Análise de Contas — Personal Management' })

const { data: lista } = useDados<Conta>('contas')
const aDescarregar = ref(false)

const colunas: ColunaAnalise[] = [
  { rotulo: 'Conta', chave: 'conta' },
  { rotulo: 'Tipo', chave: 'tipo' },
  { rotulo: 'Saldo', chave: 'saldo', alinharDireita: true },
]

const ORDEM_TIPOS = ['Ordem', 'Poupança', 'Investimento', 'Refeição']

const contas = computed(() =>
  [...(lista.value ?? [])].sort((a, b) => {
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
    saldo: formatarMontante(c.valor, c.sigla_da_moeda),
  })),
)

/** Totais por moeda (uma linha por moeda). */
const totais = computed<LinhaAnalise[]>(() => {
  const porMoeda = new Map<string, number>()
  for (const c of contas.value) {
    porMoeda.set(c.sigla_da_moeda, (porMoeda.get(c.sigla_da_moeda) ?? 0) + c.valor)
  }
  return [...porMoeda.entries()].map(([sigla, total]) => ({
    conta: `Total ${sigla}`,
    tipo: '',
    saldo: formatarMontante(total, sigla),
  }))
})

async function descarregarAnalise() {
  aDescarregar.value = true
  try {
    const bytes = await gerarPdfAnalise('Análise de Contas', colunas, [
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
      <h2>Saldo por conta</h2>
      <button
        class="btn btn--primario"
        type="button"
        :disabled="aDescarregar || !contas.length"
        @click="descarregarAnalise"
      >
        {{ aDescarregar ? 'A gerar…' : 'Descarregar PDF' }}
      </button>
    </div>

    <p v-if="!contas.length" class="fraco">Ainda não há contas para analisar.</p>

    <table v-else class="tabela">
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
  </section>
</template>
