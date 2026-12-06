<script setup lang="ts">
/**
 * Análise de Gastos em painel (o mesmo desenho do PDF): cabeçalho, seletor de
 * moeda e **select do plano** («Todos os planos» ou um plano da moeda), os
 * indicadores (Total gasto, Necessidades, Lazer e, se houver, Poupança), a
 * tabela dos gastos por plano, os totais por tipo e por subtipo e os cards de
 * cada gasto. Tudo (ecrã e PDF) segue o plano escolhido.
 */
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import { gerarPdfGastos } from '~/utils/pdf-gastos'
import { tomDoValor } from '~/utils/painel-contas'
import { gastosPorPlano, indicadoresGastos, totaisPorCategoria, totaisPorSubtipo } from '~/utils/painel-gastos'

const { t } = useI18n()

useHead({ title: computed(() => `${t('gastos.analiseTitulo')} — Personal Management`) })

const { data: lista, pending } = useDados<Gasto>('gastos')
const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: rendimentos } = useDados<Rendimento>('rendimentos')
const { data: movimentos } = useDados<Movimento>('movimentos')

// Só os gastos da moeda escolhida (há um plano por mês e por moeda).
const { sigla } = useMoedaAtiva()
const daMoeda = computed(() => (lista.value ?? []).filter((g) => g.sigla_da_moeda === sigla.value))

/** Plano escolhido (`mes_ano`); vazio = todos os planos. */
const planoEscolhido = useState('pm.gastos.analise.plano', () => '')
const opcoesPlano = computed(() => {
  const meses = new Set([
    ...(planos.value ?? []).filter((p) => p.sigla_da_moeda === sigla.value).map((p) => p.mes_ano),
    ...daMoeda.value.map((g) => g.mes_ano),
  ])
  return [...meses].sort((a, b) => indiceMesAno(b) - indiceMesAno(a))
})
// Um plano que não existe nesta moeda volta a «Todos os planos».
watch([sigla, opcoesPlano], () => {
  if (planoEscolhido.value && !opcoesPlano.value.includes(planoEscolhido.value)) planoEscolhido.value = ''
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

const indicadores = computed(() => indicadoresGastos(gastos.value, sigla.value, formatarDinheiro, resumo.value))
const porPlano = computed(() => gastosPorPlano(gastos.value))
const somaPlanos = computed(() => {
  const s = (k: 'necessidade' | 'lazer' | 'poupanca' | 'total') => porPlano.value.reduce((a, p) => a + p[k], 0)
  return { necessidade: s('necessidade'), lazer: s('lazer'), poupanca: s('poupanca'), total: s('total') }
})
const porTipo = computed(() => totaisPorCategoria(gastos.value))
const porSubtipo = computed(() => totaisPorSubtipo(gastos.value))

const subtitulo = computed(() => {
  const plano = planoEscolhido.value ? nomeDoMes(planoEscolhido.value) : t('gastos.todosPlanos')
  return `${t('comum.plano')}: ${plano} · ${t('comum.moeda')}: ${sigla.value}`
})

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((c) => [c.id_conta, c.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

/** PDF da análise (o mesmo painel, só o plano escolhido): Descarregar PDF e Imprimir. */
async function gerarPdf(): Promise<Uint8Array> {
  return await gerarPdfGastos({
    titulo: t('gastos.analiseTitulo'),
    subtitulo: subtitulo.value,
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
  <div class="painel" data-testid="analise-gastos">
    <PainelCabecalho
      :titulo="t('gastos.analiseTitulo')"
      :subtitulo="subtitulo"
      :direita="t('gastos.numGastos', { n: gastos.length })"
    >
      <NuxtLink class="btn btn--pequeno" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
      <BotoesPdf :gerar="gerarPdf" :nome="nomePdf" :desativado="!gastos.length" />
    </PainelCabecalho>

    <SeletorMoeda />

    <div class="campo painel-filtro">
      <label for="analise-plano">{{ t('gastos.planoAnalise') }}</label>
      <select id="analise-plano" v-model="planoEscolhido" data-testid="analise-plano">
        <option value="">{{ t('gastos.todosPlanos') }}</option>
        <option v-for="m in opcoesPlano" :key="m" :value="m">{{ nomeDoMes(m) }}</option>
      </select>
    </div>

    <Carregando v-if="pending && !lista" />
    <section v-else-if="!gastos.length" class="cartao">
      <h2>{{ t('gastos.porPlano') }}</h2>
      <p class="fraco">{{ t('gastos.semGastosAnalise') }}</p>
    </section>
    <template v-else>
      <PainelIndicadores :cartoes="indicadores" />

      <section class="cartao" data-testid="gastos-por-plano">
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
          v-for="bloco in [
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

      <!-- Os cards de cada gasto do plano escolhido (ou de todos), com Ver/Editar/Apagar. -->
      <div data-testid="analise-gastos-lista">
        <h3 class="painel-seccao">{{ t('gastos.listaGastos') }}</h3>
        <GastosLista so-lista :mes="planoEscolhido || undefined" />
      </div>
    </template>
  </div>
</template>
