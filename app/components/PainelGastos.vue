<script setup lang="ts">
/**
 * Painel dos gastos (o mesmo desenho do PDF), usado na Análise de Gastos, na
 * página Gastos e no Painel (Analisar › Gastos): cabeçalho, seletor de moeda e
 * **select do plano** («Todos os planos» ou um plano da moeda; partilhado pela
 * Análise e pela página Gastos, `usePlanoGastos`), os indicadores (Total gasto,
 * Necessidades, Lazer e, se houver, Poupança), a tabela dos gastos por plano e os
 * totais por tipo e por subtipo. Tudo (ecrã e PDF) segue o plano escolhido.
 *
 * `pagina`: `analise` (ação Ver gastos), `lista` (página Gastos: Análise e
 * Inserir gasto) ou `painel` (Painel: o plano vem de `mes`, sem seletor de moeda
 * nem select do plano — o Painel já os tem).
 *
 * Na página Gastos (`lista`) o painel é **compacto** (resumo + lista; o detalhe
 * fica na Análise e no PDF, que não mudam): uma só barra de filtros (moeda,
 * plano e os filtros de conta, tipo e subtipo da lista, `v-model:conta`/`tipo`/
 * `subtipo`), cartões só com o essencial, a barra dos gastos por categoria e
 * «Gastos por plano» (Plano, N.º, Total) só com «Todos os planos». O subtítulo
 * não repete o plano e o PDF/Imprimir/Email ficam no menu «⋯».
 *
 * Na **Análise** (`analise`) ficam todos os dados e tabelas, só arrumados: a
 * mesma barra de filtros (moeda e plano), o PDF no menu «⋯», o subtítulo só com a
 * moeda, a barra das categorias por baixo dos cartões e, nos rendimentos, sem as
 * linhas de registados/transferido/reforço a 0 nos cartões (o PDF não muda).
 */
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import { gerarPdfGastos } from '~/utils/pdf-gastos'
import { tomDoValor } from '~/utils/painel-contas'
import { gastosPorPlano, indicadoresGastos, totaisPorCategoria, totaisPorSubtipo } from '~/utils/painel-gastos'

const props = defineProps<{ pagina: 'analise' | 'lista' | 'painel'; mes?: string }>()
/** Filtros de conta, tipo e subtipo da lista (só na página Gastos, na barra de filtros). */
const filtroConta = defineModel<string | number>('conta', { default: '' })
const filtroTipo = defineModel<string>('tipo', { default: '' })
const filtroSubtipo = defineModel<string>('subtipo', { default: '' })
const { t } = useI18n()
const compacto = computed(() => props.pagina === 'lista')

const { data: lista, pending } = useDados<Gasto>('gastos')
const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: rendimentos } = useDados<Rendimento>('rendimentos')
const { data: movimentos } = useDados<Movimento>('movimentos')

// Só os gastos da moeda escolhida (há um plano por mês e por moeda).
const { sigla, siglas } = useMoedaAtiva()
const contasDaMoeda = computed(() => (contas.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value))
// A conta escolhida é de uma moeda: ao mudar de moeda deixa de servir.
watch(sigla, () => (filtroConta.value = ''))
const daMoeda = computed(() => (lista.value ?? []).filter((g) => g.sigla_da_moeda === sigla.value))

/** Plano escolhido (`mes_ano`); vazio = todos os planos. No Painel vem de `mes`. */
const planoPartilhado = usePlanoGastos()
const planoEscolhido = computed({
  get: () => (props.pagina === 'painel' ? (props.mes ?? '') : planoPartilhado.value),
  set: (valor: string) => {
    if (props.pagina !== 'painel') planoPartilhado.value = valor
  },
})
const opcoesPlano = computed(() => {
  const meses = new Set([
    ...(planos.value ?? []).filter((p) => p.sigla_da_moeda === sigla.value).map((p) => p.mes_ano),
    ...daMoeda.value.map((g) => g.mes_ano),
  ])
  return [...meses].sort((a, b) => indiceMesAno(b) - indiceMesAno(a))
})
// Um plano que não existe nesta moeda volta a «Todos os planos» (não enquanto os
// dados ainda carregam: a lista vazia apagaria o plano escolhido noutra página).
watch([sigla, opcoesPlano], () => {
  if (props.pagina !== 'painel' && opcoesPlano.value.length && planoEscolhido.value && !opcoesPlano.value.includes(planoEscolhido.value)) planoEscolhido.value = ''
})

const gastos = computed(() =>
  planoEscolhido.value ? daMoeda.value.filter((g) => g.mes_ano === planoEscolhido.value) : daMoeda.value,
)

/** Resumo do plano escolhido (orçado e disponível de cada categoria). */
const resumo = computed(() => {
  if (!planoEscolhido.value) return null
  return (
    calcularPlanos(
      planos.value ?? [],
      percentagens.value ?? [],
      rendimentos.value ?? [],
      lista.value ?? [],
      transferenciasPoupancaPorMes(movimentos.value ?? [], contas.value ?? []),
    )[chavePlano(planoEscolhido.value, sigla.value)] ?? null
  )
})

const indicadores = computed(() => indicadoresGastos(gastos.value, sigla.value, formatarDinheiro, resumo.value, compacto.value))
const porPlano = computed(() => gastosPorPlano(gastos.value))
const somaPlanos = computed(() => {
  const s = (k: 'necessidade' | 'lazer' | 'poupanca' | 'total') => porPlano.value.reduce((a, p) => a + p[k], 0)
  return { necessidade: s('necessidade'), lazer: s('lazer'), poupanca: s('poupanca'), total: s('total') }
})
const porTipo = computed(() => totaisPorCategoria(gastos.value))
const porSubtipo = computed(() => totaisPorSubtipo(gastos.value))
/** Barra dos gastos por categoria (página e Análise), sempre na mesma ordem. */
const ORDEM_CATEGORIAS = ['Necessidade', 'Lazer', 'Poupanca']
const partesBarra = computed(() =>
  [...porTipo.value.linhas]
    .sort((a, b) => ORDEM_CATEGORIAS.indexOf(a.chave) - ORDEM_CATEGORIAS.indexOf(b.chave))
    .map((l) => ({ tipo: l.chave, nome: l.nome, cor: l.cor ?? '', valor: l.valor, percentagem: l.percentagem })),
)

const titulo = computed(() =>
  props.pagina === 'lista' ? t('gastos.painelTitulo') : t('gastos.analiseTitulo'),
)

/** Subtítulo do PDF e do email (com o plano). */
const subtituloPdf = computed(() => {
  const plano = planoEscolhido.value ? nomeDoMes(planoEscolhido.value) : t('gastos.todosPlanos')
  return `${t('comum.plano')}: ${plano} · ${t('comum.moeda')}: ${sigla.value}`
})
/**
 * Na página e na Análise o plano já está no select da barra de filtros: o
 * subtítulo só tem a moeda (no Painel, sem esse select, mantém o plano).
 */
const subtitulo = computed(() =>
  props.pagina !== 'painel' ? `${t('comum.moeda')}: ${sigla.value}` : subtituloPdf.value,
)

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((c) => [c.id_conta, c.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

/** PDF da análise (o mesmo painel, só o plano escolhido): Descarregar PDF e Imprimir. */
async function gerarPdf(): Promise<Uint8Array> {
  return await gerarPdfGastos({
    titulo: titulo.value,
    subtitulo: subtituloPdf.value,
    sigla: sigla.value,
    gastos: gastos.value,
    resumo: resumo.value,
    nomeDaConta: nomeDaConta.value,
  })
}

const nomePdf = computed(() =>
  planoEscolhido.value ? nomeAnalise(`gastos-${planoEscolhido.value}-${sigla.value}`) : nomeAnalise('gastos'),
)
</script>

<template>
  <div class="painel" :data-testid="pagina === 'lista' ? 'painel-gastos' : 'analise-gastos'">
    <PainelCabecalho
      :titulo="titulo"
      :subtitulo="subtitulo"
      :direita="t('gastos.numGastos', { n: gastos.length })"
    >
      <template v-if="pagina === 'lista'">
        <NuxtLink class="btn btn--pequeno" to="/gastos/analise">{{ t('comum.analise') }}</NuxtLink>
        <NuxtLink class="btn btn--pequeno btn--primario" to="/gastos/inserir">{{ t('gastos.inserirGasto') }}</NuxtLink>
      </template>
      <NuxtLink v-else class="btn btn--pequeno" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
      <BotoesPdf :gerar="gerarPdf" :nome="nomePdf" :desativado="!gastos.length" :email="`${titulo} · ${subtituloPdf}`" :recolhido="pagina !== 'painel'" />
    </PainelCabecalho>

    <!-- Página Gastos: uma só barra de filtros (moeda, plano, conta, tipo e subtipo). -->
    <div
      v-if="compacto"
      class="painel-filtros painel-filtros--4"
      :class="{ 'painel-filtros--com-moeda': siglas.length > 1 }"
      data-testid="gastos-filtros"
    >
      <SeletorMoeda />
      <div class="campo">
        <label for="analise-plano">{{ t('gastos.planoAnalise') }}</label>
        <select id="analise-plano" v-model="planoEscolhido" data-testid="analise-plano">
          <option value="">{{ t('gastos.todosPlanos') }}</option>
          <option v-for="m in opcoesPlano" :key="m" :value="m">{{ nomeDoMes(m) }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-conta">{{ t('gastos.filtrarConta') }}</label>
        <select id="filtro-conta" v-model="filtroConta">
          <option value="">{{ t('comum.todas') }}</option>
          <optgroup
            v-for="grupo in agruparContasPorTipo(contasDaMoeda)"
            :key="grupo.tipo"
            :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
          >
            <option v-for="c in grupo.contas" :key="c.id_conta" :value="c.id_conta">{{ c.nome }}</option>
          </optgroup>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-tipo">{{ t('gastos.filtrarTipo') }}</label>
        <select id="filtro-tipo" v-model="filtroTipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="tp in TIPOS_DE_GASTO" :key="tp" :value="tp">{{ tp }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-subtipo">{{ t('gastos.filtrarSubtipo') }}</label>
        <select id="filtro-subtipo" v-model="filtroSubtipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="st in SUBTIPOS_DE_GASTO" :key="st" :value="st">{{ st }}</option>
        </select>
      </div>
    </div>

    <!-- Análise: a mesma barra de filtros (moeda e plano), num só cartão. -->
    <div
      v-if="pagina === 'analise'"
      class="painel-filtros painel-filtros--1"
      :class="{ 'painel-filtros--com-moeda': siglas.length > 1 }"
      data-testid="gastos-filtros-analise"
    >
      <SeletorMoeda />
      <div class="campo">
        <label for="analise-plano">{{ t('gastos.planoAnalise') }}</label>
        <select id="analise-plano" v-model="planoEscolhido" data-testid="analise-plano">
          <option value="">{{ t('gastos.todosPlanos') }}</option>
          <option v-for="m in opcoesPlano" :key="m" :value="m">{{ nomeDoMes(m) }}</option>
        </select>
      </div>
    </div>

    <Carregando v-if="pending && !lista" />
    <section v-else-if="!gastos.length" class="cartao">
      <h2>{{ t('gastos.porPlano') }}</h2>
      <p class="fraco">{{ t('gastos.semGastosAnalise') }}</p>
    </section>
    <template v-else>
      <PainelIndicadores :cartoes="indicadores" :compacto="compacto" :valor-direita="compacto" />

      <BarraCategorias v-if="pagina !== 'painel'" :partes="partesBarra" :rotulo="t('gastos.totalPorTipo')" prefixo="gastos-barra" />

      <!-- Compacto: só com «Todos os planos» (com um plano repetiria o cartão Total) e só Plano, N.º e Total. -->
      <section v-if="compacto && !planoEscolhido" class="cartao" data-testid="gastos-por-plano">
        <h2 class="painel-seccao">{{ t('gastos.porPlano') }}</h2>
        <div class="tabela-scroll" tabindex="0" role="region" :aria-label="t('gastos.porPlano')">
          <table class="tabela tabela--painel">
            <thead>
              <tr>
                <th>{{ t('comum.plano') }}</th>
                <th class="tabela__num">{{ t('gastos.numeroGastos') }}</th>
                <th class="tabela__num">{{ t('comum.total') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in porPlano" :key="p.mes_ano">
                <td>{{ p.nome }}</td>
                <td class="tabela__num">{{ p.n }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.total, sigla) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>{{ t('comum.total') }}</td>
                <td class="tabela__num">{{ gastos.length }}</td>
                <td class="tabela__num" data-testid="analise-gastos-total">{{ formatarDinheiro(somaPlanos.total, sigla) }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section v-if="!compacto" class="cartao" data-testid="gastos-por-plano">
        <h2 class="painel-seccao">{{ t('gastos.porPlano') }}</h2>
        <!-- Tabela larga: scroll horizontal quando não cabe (telemóvel ou desktop). -->
        <div class="tabela-scroll" tabindex="0" role="region" :aria-label="t('gastos.porPlano')">
          <table class="tabela tabela--painel">
            <thead>
              <tr>
                <th>{{ t('comum.plano') }}</th>
                <th class="tabela__num">{{ t('gastos.numeroGastos') }}</th>
                <th class="tabela__num">{{ t('comum.necessidades') }}</th>
                <th class="tabela__num">{{ t('comum.lazer') }}</th>
                <th class="tabela__num">{{ t('comum.poupanca') }}</th>
                <th class="tabela__num">{{ t('comum.total') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in porPlano" :key="p.mes_ano">
                <td>{{ p.nome }}</td>
                <td class="tabela__num">{{ p.n }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.necessidade, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.lazer, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.poupanca, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(p.total, sigla) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>{{ t('comum.total') }}</td>
                <td class="tabela__num">{{ gastos.length }}</td>
                <td class="tabela__num">{{ formatarDinheiro(somaPlanos.necessidade, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(somaPlanos.lazer, sigla) }}</td>
                <td class="tabela__num">{{ formatarDinheiro(somaPlanos.poupanca, sigla) }}</td>
                <td class="tabela__num" data-testid="analise-gastos-total">{{ formatarDinheiro(somaPlanos.total, sigla) }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section
          v-for="bloco in compacto ? [] : [
            { id: 'tipo', titulo: t('gastos.totalPorTipo'), rotulo: t('comum.tipo'), dados: porTipo },
            { id: 'subtipo', titulo: t('gastos.totalPorSubtipo'), rotulo: t('comum.subtipo'), dados: porSubtipo },
          ]"
          :key="bloco.id"
          class="cartao"
          :data-testid="`gastos-por-${bloco.id}`"
        >
          <h3 class="painel-seccao">{{ bloco.titulo }}</h3>
          <div class="tabela-scroll" tabindex="0" role="region" :aria-label="bloco.titulo">
            <table class="tabela tabela--painel">
              <thead>
                <tr>
                  <th>{{ bloco.rotulo }}</th>
                  <th class="tabela__num">{{ t('gastos.numeroGastos') }}</th>
                  <th class="tabela__num">{{ t('comum.total') }}</th>
                  <th class="tabela__num">%</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="l in bloco.dados.linhas" :key="l.chave">
                  <td><span v-if="l.cor" class="painel-marca" :style="{ '--cor-marca': l.cor }" />{{ l.nome }}</td>
                  <td class="tabela__num">{{ l.n }}</td>
                  <td class="tabela__num" :class="tomDoValor(l.valor) && `tom--${tomDoValor(l.valor)}`">
                    {{ formatarDinheiro(l.valor, sigla) }}
                  </td>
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
  </div>
</template>
