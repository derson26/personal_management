<script setup lang="ts">
/**
 * Painel dos rendimentos (o mesmo desenho do PDF), usado na Análise de
 * Rendimentos e na página Rendimentos: cabeçalho, seletor de moeda e **select do
 * plano** («Todos os planos» ou um plano da moeda; partilhado pelas duas páginas,
 * `useState` `pm.rendimentos.plano`), os indicadores (Total de rendimento e a
 * repartição por Necessidades, Lazer e Poupança), o rendimento por plano
 * (registados + transferido do plano anterior + reforços), a repartição por
 * categoria e os totais por tipo e por conta. Tudo (ecrã e PDF) segue o plano
 * escolhido. `pagina`: as ações do cabeçalho (na análise, Ver rendimentos; na
 * lista, Análise e Inserir rendimento; no `painel` — Painel › Analisar ›
 * Rendimento — o plano vem de `mes`, sem seletor de moeda nem select do plano).
 */
import type { Conta, Gasto, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import { percentagem } from '~/utils/painel-contas'
import { gerarPdfRendimentos } from '~/utils/pdf-rendimentos'
import type { TipoCategoria } from '~/utils/plano'
import {
  corDaCategoriaRendimento,
  indicadoresRendimentos,
  numeroDeRendimentos,
  reparticaoPorCategoria,
  rendimentosPorPlano,
  totaisPorConta,
  totaisPorTipoDeRendimento,
  transferidoPorPlano,
} from '~/utils/painel-rendimentos'

const props = defineProps<{ pagina: 'analise' | 'lista' | 'painel'; mes?: string }>()
const { t } = useI18n()

const { data: lista, pending } = useDados<Rendimento>('rendimentos')
const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: gastos } = useDados<Gasto>('gastos')

// Só os rendimentos da moeda escolhida (há um plano por mês e por moeda).
const { sigla } = useMoedaAtiva()
const daMoeda = computed(() => (lista.value ?? []).filter((r) => r.sigla_da_moeda === sigla.value))

/** Plano escolhido (`mes_ano`); vazio = todos os planos. No Painel vem de `mes`. */
const planoPartilhado = usePlanoRendimentos()
const planoEscolhido = computed({
  get: () => (props.pagina === 'painel' ? (props.mes ?? '') : planoPartilhado.value),
  set: (valor: string) => {
    if (props.pagina !== 'painel') planoPartilhado.value = valor
  },
})
const opcoesPlano = computed(() => {
  const meses = new Set([
    ...(planos.value ?? []).filter((p) => p.sigla_da_moeda === sigla.value).map((p) => p.mes_ano),
    ...daMoeda.value.map((r) => r.mes_ano),
  ])
  return [...meses].sort((a, b) => indiceMesAno(b) - indiceMesAno(a))
})
// Um plano que não existe nesta moeda volta a «Todos os planos» (não enquanto os
// dados ainda carregam: a lista vazia apagaria o plano escolhido noutra página).
watch([sigla, opcoesPlano], () => {
  if (props.pagina !== 'painel' && opcoesPlano.value.length && planoEscolhido.value && !opcoesPlano.value.includes(planoEscolhido.value)) planoEscolhido.value = ''
})

const mesEscolhido = computed(() => planoEscolhido.value || undefined)
const rendimentos = computed(() =>
  mesEscolhido.value ? daMoeda.value.filter((r) => r.mes_ano === mesEscolhido.value) : daMoeda.value,
)
/** Transferido do plano anterior (sobra de Necessidade + Lazer), por plano. */
const transferidos = computed(() =>
  transferidoPorPlano(planos.value ?? [], percentagens.value ?? [], lista.value ?? [], gastos.value ?? [], sigla.value),
)
const porPlano = computed(() =>
  rendimentosPorPlano(rendimentos.value, planos.value ?? [], percentagens.value ?? [], sigla.value, mesEscolhido.value, transferidos.value),
)
const reparticao = computed(() =>
  reparticaoPorCategoria(rendimentos.value, planos.value ?? [], percentagens.value ?? [], sigla.value, mesEscolhido.value, transferidos.value),
)
/** O plano escolhido e as suas percentagens (selo «Plano Dezembro 65%» nos cartões das categorias). */
const planoDoSelo = computed(() => {
  if (!mesEscolhido.value) return null
  const perc = percentagensPorPlano(percentagens.value ?? [])[chavePlano(mesEscolhido.value, sigla.value)]
  return perc ? { mes_ano: mesEscolhido.value, percentagens: perc } : null
})
const indicadores = computed(() =>
  indicadoresRendimentos(porPlano.value, reparticao.value, sigla.value, formatarDinheiro, planoDoSelo.value),
)
const somaPlanos = computed(() => {
  const s = (k: 'n' | 'registados' | 'transferido' | 'reforco' | 'total') => porPlano.value.reduce((a, p) => a + p[k], 0)
  return { n: s('n'), registados: s('registados'), transferido: s('transferido'), reforco: s('reforco'), total: s('total') }
})

const categorias = computed(() => {
  const lista: [TipoCategoria, string][] = [
    ['Necessidade', t('comum.necessidades')],
    ['Lazer', t('comum.lazer')],
    ['Poupanca', t('comum.poupanca')],
  ]
  const total = lista.reduce((s, [c]) => s + reparticao.value[c].total, 0)
  return {
    linhas: lista.map(([c, nome]) => ({ tipo: c, nome, cor: corDaCategoriaRendimento(c), ...reparticao.value[c], percentagem: percentagem(reparticao.value[c].total, total) })),
    registado: lista.reduce((s, [c]) => s + reparticao.value[c].registado, 0),
    transferido: lista.reduce((s, [c]) => s + reparticao.value[c].transferido, 0),
    reforco: lista.reduce((s, [c]) => s + reparticao.value[c].reforco, 0),
    total,
  }
})

const blocos = computed(() => [
  { id: 'tipo', titulo: t('rendimentos.totalPorTipo'), rotulo: t('comum.tipo'), dados: totaisPorTipoDeRendimento(rendimentos.value) },
  { id: 'conta', titulo: t('rendimentos.totalPorConta'), rotulo: t('comum.conta'), dados: totaisPorConta(rendimentos.value, contas.value ?? []) },
])

const titulo = computed(() =>
  props.pagina === 'lista' ? t('rendimentos.painelTitulo') : t('rendimentos.analiseTitulo'),
)

const subtitulo = computed(() => {
  const plano = planoEscolhido.value ? nomeDoMes(planoEscolhido.value) : t('gastos.todosPlanos')
  return `${t('comum.plano')}: ${plano} · ${t('comum.moeda')}: ${sigla.value}`
})

/** PDF da análise (o mesmo painel, só o plano escolhido): Descarregar PDF e Imprimir. */
async function gerarPdf(): Promise<Uint8Array> {
  return await gerarPdfRendimentos({
    titulo: titulo.value,
    subtitulo: subtitulo.value,
    sigla: sigla.value,
    rendimentos: rendimentos.value,
    porPlano: porPlano.value,
    reparticao: reparticao.value,
    contas: contas.value ?? [],
    plano: planoDoSelo.value,
  })
}

const nomePdf = computed(() =>
  planoEscolhido.value
    ? nomeAnalise(`rendimentos-${planoEscolhido.value}-${sigla.value}`)
    : nomeAnalise('rendimentos'),
)
</script>

<template>
  <div class="painel" :data-testid="pagina === 'lista' ? 'painel-rendimentos' : 'analise-rendimentos'">
    <PainelCabecalho
      :titulo="titulo"
      :subtitulo="subtitulo"
      :direita="t('rendimentos.numRendimentos', { n: numeroDeRendimentos(porPlano) })"
    >
      <NuxtLink v-if="pagina !== 'lista'" class="btn btn--pequeno" to="/rendimentos">{{ t('rendimentos.verRendimentos') }}</NuxtLink>
      <template v-else>
        <NuxtLink class="btn btn--pequeno" to="/rendimentos/analise">{{ t('comum.analise') }}</NuxtLink>
        <NuxtLink class="btn btn--pequeno btn--primario" to="/rendimentos/inserir">{{ t('rendimentos.inserirRendimento') }}</NuxtLink>
      </template>
      <BotoesPdf :gerar="gerarPdf" :nome="nomePdf" :desativado="!porPlano.length" :email="`${titulo} — ${subtitulo}`" />
    </PainelCabecalho>

    <SeletorMoeda v-if="pagina !== 'painel'" />

    <div v-if="pagina !== 'painel'" class="campo painel-filtro">
      <label for="analise-plano">{{ t('gastos.planoAnalise') }}</label>
      <select id="analise-plano" v-model="planoEscolhido" data-testid="analise-plano">
        <option value="">{{ t('gastos.todosPlanos') }}</option>
        <option v-for="m in opcoesPlano" :key="m" :value="m">{{ nomeDoMes(m) }}</option>
      </select>
    </div>

    <Carregando v-if="pending && !lista" />
    <section v-else-if="!porPlano.length" class="cartao">
      <h2>{{ t('rendimentos.porPlano') }}</h2>
      <p class="fraco">{{ t('rendimentos.semRendimentosAnalise') }}</p>
    </section>
    <template v-else>
      <PainelIndicadores :cartoes="indicadores" />

      <section class="cartao" data-testid="rendimentos-por-plano">
        <h2 class="painel-seccao">{{ t('rendimentos.porPlano') }}</h2>
        <!-- Tabela larga: scroll horizontal quando não cabe (telemóvel ou desktop). -->
        <div class="tabela-scroll" tabindex="0" role="region" :aria-label="t('rendimentos.porPlano')">
          <table class="tabela tabela--painel">
            <thead>
              <tr>
                <th>{{ t('comum.plano') }}</th>
                <th class="tabela__num" :title="t('rendimentos.numeroRendimentos')">{{ t('rendimentos.numeroCurto') }}</th>
                <th class="tabela__num">{{ t('rendimentos.registadosCurto') }}</th>
                <th class="tabela__num">{{ t('rendimentos.transferidoCurto') }}</th>
                <th class="tabela__num">{{ t('comum.reforco') }}</th>
                <th class="tabela__num">{{ t('comum.total') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in porPlano" :key="p.mes_ano">
                <td>{{ p.nome }}</td>
                <td class="tabela__num">{{ p.n }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.registados, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.transferido, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.reforco, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.total, sigla) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>{{ t('comum.total') }}</td>
                <td class="tabela__num">{{ somaPlanos.n }}</td>
                <td class="tabela__num">{{ formatarDinheiro(somaPlanos.registados, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(somaPlanos.transferido, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(somaPlanos.reforco, sigla) }}</td>
                <td class="tabela__num" data-testid="analise-rendimentos-total">{{ formatarDinheiro(somaPlanos.total, sigla) }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section class="cartao" data-testid="rendimentos-reparticao">
        <h3 class="painel-seccao">{{ t('rendimentos.reparticao') }}</h3>
        <div class="tabela-scroll" tabindex="0" role="region" :aria-label="t('rendimentos.reparticao')">
          <table class="tabela tabela--painel">
            <thead>
              <tr>
                <th>{{ t('rendimentos.categoria') }}</th>
                <th class="tabela__num">{{ t('rendimentos.registadosCurto') }}</th>
                <th class="tabela__num">{{ t('rendimentos.transferidoCurto') }}</th>
                <th class="tabela__num">{{ t('comum.reforco') }}</th>
                <th class="tabela__num">{{ t('comum.total') }}</th>
                <th class="tabela__num">%</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in categorias.linhas" :key="c.tipo">
                <td><span class="painel-marca" :style="{ '--cor-marca': c.cor }" />{{ c.nome }}</td>
                <td class="tabela__num">{{ formatarDinheiro(c.registado, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(c.transferido, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(c.reforco, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(c.total, sigla) }}</td>
                <td class="tabela__num">{{ c.percentagem }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>{{ t('comum.total') }}</td>
                <td class="tabela__num">{{ formatarDinheiro(categorias.registado, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(categorias.transferido, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(categorias.reforco, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(categorias.total, sigla) }}</td>
                <td class="tabela__num">{{ categorias.total ? '100%' : '—' }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <template v-if="rendimentos.length">
        <section
          v-for="bloco in blocos"
          :key="bloco.id"
          class="cartao"
          :data-testid="`rendimentos-por-${bloco.id}`"
        >
          <h3 class="painel-seccao">{{ bloco.titulo }}</h3>
          <div class="tabela-scroll" tabindex="0" role="region" :aria-label="bloco.titulo">
            <table class="tabela tabela--painel">
              <thead>
                <tr>
                  <th>{{ bloco.rotulo }}</th>
                  <th class="tabela__num">{{ t('rendimentos.numeroRendimentos') }}</th>
                  <th class="tabela__num">{{ t('comum.total') }}</th>
                  <th class="tabela__num">%</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="l in bloco.dados.linhas" :key="l.chave">
                  <td>{{ l.nome }}</td>
                  <td class="tabela__num">{{ l.n }}</td>
                  <td class="tabela__num">{{ formatarDinheiro(l.valor, sigla) }}</td>
                  <td class="tabela__num">{{ l.percentagem }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>{{ t('comum.total') }}</td>
                  <td class="tabela__num">{{ bloco.dados.n }}</td>
                  <td class="tabela__num">{{ formatarDinheiro(bloco.dados.total, sigla) }}</td>
                  <td class="tabela__num">{{ bloco.dados.total ? '100%' : '—' }}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
