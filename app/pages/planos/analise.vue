<script setup lang="ts">
/**
 * Análise dos planos, na vertical (um bloco por plano, uma linha por valor):
 * - «Situação atual» da moeda escolhida: poupança atual (a do desafio), total
 *   das contas à Ordem e total das contas Poupança;
 * - por plano: rendimentos registados, reforços (Necessidade + Lazer), gastos,
 *   saldo (rendimentos + reforços − gastos) e a Poupança do plano;
 * - o total de todos os planos.
 */
import type { Conta, Gasto, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { formatarMontante, indiceMesAno, nomeDoMes } from '~/utils/formato'
import { gerarPdfAnalise, nomeAnalise, type ColunaAnalise, type LinhaAnalise } from '~/utils/analise'
import { descarregar } from '~/utils/download'
import { calcularPlanos } from '~/utils/plano'
import { agruparValorBase } from '~/utils/valor-base'

const { t } = useI18n()

useHead({ title: computed(() => `${t('planos.analiseTitulo')} — Personal Management`) })

const { data: planos } = useDados<Plano>('planos')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: rendimentos } = useDados<Rendimento>('rendimentos')
const { data: gastos } = useDados<Gasto>('gastos')
const { data: contas } = useDados<Conta>('contas')
const aDescarregar = ref(false)

// Só os planos (e valores) da moeda escolhida: há um plano por mês e por moeda.
const { sigla } = useMoedaAtiva()

type Valor = { chave: string; rotulo: string; valor: number | null; destaque?: boolean }
type Bloco = { id: string; titulo: string; valores: Valor[] }

type GrupoPlano = {
  id_plano: string
  mes_ano: string
  rendimentos: number
  reforcos: number
  gastos: number
  poupanca: number | null
}

const grupos = computed<GrupoPlano[]>(() => {
  const resumos = calcularPlanos(planos.value ?? [], percentagens.value ?? [], rendimentos.value ?? [], gastos.value ?? [])
  return Object.values(resumos)
    .filter((r) => r.sigla_da_moeda === sigla.value)
    .map((r) => ({
      id_plano: r.id_plano,
      mes_ano: r.mes_ano,
      rendimentos: r.rendimentoRegistado,
      reforcos: r.categorias.reduce((s, c) => s + (c.reforco ?? 0), 0),
      gastos: (gastos.value ?? [])
        .filter((g) => g.mes_ano === r.mes_ano && g.sigla_da_moeda === r.sigla_da_moeda)
        .reduce((s, g) => s + g.valor, 0),
      poupanca: r.categorias.find((c) => c.tipo === 'Poupanca')?.base ?? null,
    }))
    .sort((a, b) => indiceMesAno(a.mes_ano) - indiceMesAno(b.mes_ano))
})

function valoresDoPlano(g: Omit<GrupoPlano, 'id_plano' | 'mes_ano'>): Valor[] {
  return [
    { chave: 'rendimentos', rotulo: t('comum.rendimentos'), valor: g.rendimentos },
    { chave: 'reforcos', rotulo: t('planos.reforcos'), valor: g.reforcos },
    { chave: 'gastos', rotulo: t('comum.gastos'), valor: g.gastos },
    { chave: 'saldo', rotulo: t('comum.saldo'), valor: g.rendimentos + g.reforcos - g.gastos, destaque: true },
    { chave: 'poupanca', rotulo: t('planos.poupancaDoPlano'), valor: g.poupanca },
  ]
}

const situacaoAtual = computed<Bloco>(() => {
  const daMoeda = (contas.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value)
  const ordem = daMoeda.filter((c) => c.tipo_de_conta === 'Ordem').reduce((s, c) => s + c.valor, 0)
  // Contas Poupança: saldo + carteira (nas Poupança Investimento), como no desafio.
  const poupanca = daMoeda
    .filter((c) => c.tipo_de_conta === 'Poupança')
    .reduce((s, c) => s + c.valor + (c.subtipo_de_conta === 'Poupança Investimento' ? c.valor_atual : 0), 0)
  const poupancaAtual = agruparValorBase(daMoeda).find((m) => m.sigla_da_moeda === sigla.value)?.valor_base ?? 0
  return {
    id: 'atual',
    titulo: t('planos.situacaoAtual'),
    valores: [
      { chave: 'poupanca-atual', rotulo: t('planos.poupancaAtual'), valor: poupancaAtual, destaque: true },
      { chave: 'contas-ordem', rotulo: t('planos.totalContasOrdem'), valor: ordem },
      { chave: 'contas-poupanca', rotulo: t('planos.totalContasPoupanca'), valor: poupanca },
    ],
  }
})

const blocosPlanos = computed<Bloco[]>(() =>
  grupos.value.map((g) => ({ id: g.id_plano, titulo: nomeDoMes(g.mes_ano), valores: valoresDoPlano(g) })),
)

const blocoTotal = computed<Bloco>(() => {
  const soma = (f: (g: GrupoPlano) => number) => grupos.value.reduce((s, g) => s + f(g), 0)
  return {
    id: 'total',
    titulo: t('planos.totalPlanos'),
    valores: valoresDoPlano({
      rendimentos: soma((g) => g.rendimentos),
      reforcos: soma((g) => g.reforcos),
      gastos: soma((g) => g.gastos),
      poupanca: soma((g) => g.poupanca ?? 0),
    }),
  }
})

function texto(valor: number | null): string {
  return valor === null ? '—' : formatarMontante(valor, sigla.value)
}

async function descarregarAnalise() {
  aDescarregar.value = true
  try {
    const colunas: ColunaAnalise[] = [
      { rotulo: '', chave: 'rotulo' },
      { rotulo: '', chave: 'valor', alinharDireita: true },
    ]
    const linhas: LinhaAnalise[] = []
    for (const bloco of [situacaoAtual.value, ...blocosPlanos.value, blocoTotal.value]) {
      if (linhas.length) linhas.push({ rotulo: '', valor: '' })
      linhas.push({ rotulo: bloco.titulo.toUpperCase(), valor: '' })
      for (const v of bloco.valores) linhas.push({ rotulo: `   ${v.rotulo}`, valor: texto(v.valor) })
    }
    const bytes = await gerarPdfAnalise(t('planos.analiseTitulo'), colunas, linhas)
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

    <div class="analise-v">
      <AnalisePlanoBloco :bloco="situacaoAtual" :formatar="texto" data-testid="analise-atual" />

      <p v-if="!grupos.length" class="fraco">{{ t('planos.semPlanosAnalise') }}</p>
      <template v-else>
        <AnalisePlanoBloco
          v-for="bloco in blocosPlanos"
          :key="bloco.id"
          :bloco="bloco"
          :formatar="texto"
          data-testid="analise-plano"
        />
        <AnalisePlanoBloco :bloco="blocoTotal" :formatar="texto" total data-testid="analise-total" />
        <p class="fraco analise-v__nota">{{ t('planos.saldoComReforcos') }}</p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.analise-v {
  display: grid;
  gap: 0.75rem;
  margin-top: 0.75rem;
}

.analise-v__nota {
  font-size: 0.8rem;
  margin: 0;
}
</style>
