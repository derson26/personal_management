<script setup lang="ts">
/**
 * Relatório financeiro do plano (Painel › Analisar › Relatório): a performance
 * do plano, das contas e do desafio num só documento, simplificado e com
 * gráficos — resumo, indicadores, orçamento por categoria (barras orçado ×
 * gasto), gastos por categoria (circular), evolução dos últimos planos (barras
 * entradas × gastos), contas por tipo (circular) e o desafio (progresso).
 * Descarregar PDF / Imprimir / Enviar por email geram o mesmo relatório
 * (`gerarPdfRelatorioFinanceiro`).
 */
import type { Conta, Desafio, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import type { Indicador } from '~/utils/painel-contas'
import { calcularPlanos, transferenciasPoupancaPorMes } from '~/utils/plano'
import { gerarPdfRelatorioFinanceiro } from '~/utils/pdf-relatorio-financeiro'
import {
  COR_ENTRADAS,
  COR_GASTOS,
  COR_ORCADO,
  dadosRelatorioFinanceiro,
  percentagemDe,
  resumoTexto,
  textoPercentagem,
  type GrupoGraficoBarras,
} from '~/utils/relatorio-financeiro'

const props = defineProps<{ plano: Plano }>()
const { t } = useI18n()

const { data: planos, pending } = useDados<Plano>('planos')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: gastos } = useDados<Gasto>('gastos')
const { data: rendimentos } = useDados<Rendimento>('rendimentos')
const { data: contas } = useDados<Conta>('contas')
const { data: movimentos } = useDados<Movimento>('movimentos')
const { data: desafios } = useDados<Desafio>('desafios')

const dados = computed(() => {
  const listaPlanos = planos.value ?? []
  const resumos = calcularPlanos(
    listaPlanos,
    percentagens.value ?? [],
    rendimentos.value ?? [],
    gastos.value ?? [],
    transferenciasPoupancaPorMes(movimentos.value ?? [], contas.value ?? []),
  )
  return dadosRelatorioFinanceiro({
    plano: props.plano,
    resumos,
    planos: listaPlanos,
    gastos: gastos.value ?? [],
    contas: contas.value ?? [],
    desafios: desafios.value ?? [],
  })
})

const m = (valor: number) => formatarDinheiro(valor, props.plano.sigla_da_moeda)
const titulo = computed(() => `${t('relatorio.titulo')} · ${nomeDoMes(props.plano.mes_ano)}`)
const subtitulo = computed(() => `${props.plano.moeda} (${props.plano.sigla_da_moeda}) · ${props.plano.estado}`)
const resumo = computed(() => resumoTexto(dados.value, m))

const indicadores = computed<Indicador[]>(() => {
  const d = dados.value
  return [
    {
      id: 'entradas',
      rotulo: t('relatorio.entradas'),
      valor: m(d.entradas),
      linhas: [
        { rotulo: t('relatorio.registados'), valor: m(d.registado) },
        { rotulo: t('relatorio.transferido'), valor: m(d.transferido) },
        { rotulo: t('relatorio.reforcos'), valor: m(d.reforcos) },
      ],
    },
    {
      id: 'gastos',
      rotulo: t('relatorio.gastos'),
      valor: m(d.gastos),
      linhas: [
        { rotulo: t('relatorio.numGastos'), valor: String(d.nGastos) },
        { rotulo: t('relatorio.usado'), valor: textoPercentagem(d.usado) },
      ],
    },
    {
      id: 'saldo',
      rotulo: t('relatorio.saldo'),
      valor: m(d.saldo),
      tom: d.saldo > 0 ? 'positivo' : d.saldo < 0 ? 'negativo' : undefined,
      linhas: [
        { rotulo: t('relatorio.patrimonio'), valor: m(d.patrimonio), tom: d.patrimonio < 0 ? 'negativo' : undefined },
        { rotulo: t('relatorio.poupancaInvestida'), valor: m(d.poupancaInvestida) },
      ],
    },
  ]
})

const barrasOrcamento = computed<GrupoGraficoBarras[]>(() =>
  dados.value.categorias.map((c) => ({
    chave: c.tipo,
    rotulo: `${c.nome} (${textoPercentagem(c.percentagem * 100)})`,
    barras: [
      { valor: c.orcado, cor: COR_ORCADO, texto: m(c.orcado) },
      { valor: c.gasto, cor: COR_GASTOS, texto: `${m(c.gasto)} · ${textoPercentagem(c.usado)}` },
    ],
  })),
)

const fatiasGastos = computed(() =>
  dados.value.gastosPorCategoria.map((f) => ({
    chave: f.chave,
    nome: f.nome,
    cor: f.cor,
    valor: f.valor,
    texto: `${m(f.valor)} · ${textoPercentagem(percentagemDe(f.valor, dados.value.gastos))}`,
  })),
)

const barrasEvolucao = computed<GrupoGraficoBarras[]>(() =>
  dados.value.evolucao.map((p) => ({
    chave: p.mes_ano,
    rotulo: nomeDoMes(p.mes_ano),
    destaque: p.atual,
    barras: [
      { valor: p.entradas, cor: COR_ENTRADAS, texto: m(p.entradas) },
      { valor: p.gastos, cor: COR_GASTOS, texto: m(p.gastos) },
    ],
  })),
)

const fatiasContas = computed(() =>
  dados.value.contasPorTipo.map((f) => ({
    chave: f.chave,
    nome: `${f.nome} (${f.n})`,
    cor: f.cor,
    valor: Math.max(0, f.valor),
    texto: `${m(f.valor)} · ${textoPercentagem(percentagemDe(f.valor, dados.value.patrimonio))}`,
  })),
)

const desafio = computed(() => dados.value.desafio)

async function gerarPdf(): Promise<Uint8Array> {
  return await gerarPdfRelatorioFinanceiro(dados.value)
}
</script>

<template>
  <div class="relatorio" data-testid="relatorio-financeiro">
    <PainelCabecalho :titulo="titulo" :subtitulo="subtitulo" :direita="nomeDoMes(plano.mes_ano)">
      <BotoesPdf :gerar="gerarPdf" :nome="nomeAnalise('relatorio')" :email="titulo" />
    </PainelCabecalho>

    <Carregando v-if="pending && !planos" />
    <template v-else>
      <p class="relatorio__resumo" data-testid="relatorio-resumo">{{ resumo }}</p>

      <PainelIndicadores :cartoes="indicadores" />

      <section class="relatorio__seccao" data-testid="relatorio-orcamento">
        <h3 class="painel-seccao">{{ t('relatorio.orcamentoCategorias') }}</h3>
        <template v-if="dados.categorias.length">
          <GraficoBarras
            :grupos="barrasOrcamento"
            :legenda="[
              { nome: t('relatorio.orcado'), cor: COR_ORCADO },
              { nome: t('relatorio.gasto'), cor: COR_GASTOS },
            ]"
            :rotulo="t('relatorio.orcamentoCategorias')"
            testid="relatorio-barras-orcamento"
          />
          <ul class="relatorio__disponivel">
            <li
              v-for="c in dados.categorias"
              :key="c.tipo"
              :data-testid="`relatorio-disponivel-${c.tipo}`"
            >
              <span class="painel-marca" :style="{ '--cor-marca': c.cor }" />
              <span>{{ c.nome }} · {{ t('relatorio.disponivel') }}</span>
              <strong :class="c.disponivel < 0 ? 'tom--negativo' : 'tom--positivo'">{{ m(c.disponivel) }}</strong>
            </li>
          </ul>
        </template>
        <p v-else class="fraco">{{ t('relatorio.semPercentagens') }}</p>
      </section>

      <div class="relatorio__duas">
        <section class="relatorio__seccao" data-testid="relatorio-gastos">
          <h3 class="painel-seccao">{{ t('relatorio.gastosCategoria') }}</h3>
          <GraficoCircular
            v-if="fatiasGastos.length"
            :fatias="fatiasGastos"
            :centro="{ valor: m(dados.gastos), rotulo: t('relatorio.gastos') }"
            :rotulo="t('relatorio.gastosCategoria')"
            testid="relatorio-circular-gastos"
          />
          <p v-else class="fraco">{{ t('relatorio.semGastos') }}</p>
        </section>

        <section class="relatorio__seccao" data-testid="relatorio-contas">
          <h3 class="painel-seccao">{{ t('relatorio.contasTipo') }}</h3>
          <GraficoCircular
            v-if="fatiasContas.length"
            :fatias="fatiasContas"
            :centro="{ valor: m(dados.patrimonio), rotulo: t('relatorio.contasN', { n: dados.nContas }) }"
            :rotulo="t('relatorio.contasTipo')"
            testid="relatorio-circular-contas"
          />
          <p v-else class="fraco">{{ t('relatorio.semContas') }}</p>
        </section>
      </div>

      <section v-if="dados.evolucao.length > 1" class="relatorio__seccao" data-testid="relatorio-evolucao">
        <h3 class="painel-seccao">{{ t('relatorio.evolucao', { n: dados.evolucao.length }) }}</h3>
        <GraficoBarras
          :grupos="barrasEvolucao"
          :legenda="[
            { nome: t('relatorio.entradas'), cor: COR_ENTRADAS },
            { nome: t('relatorio.gastos'), cor: COR_GASTOS },
          ]"
          :rotulo="t('relatorio.evolucao', { n: dados.evolucao.length })"
          testid="relatorio-barras-evolucao"
        />
      </section>

      <section class="relatorio__seccao" data-testid="relatorio-desafio">
        <h3 class="painel-seccao">{{ t('relatorio.desafio') }}</h3>
        <template v-if="desafio">
          <PainelIndicadores
            :cartoes="[
              { id: 'desafio-inicial', rotulo: t('desafios.valorInicial'), valor: m(desafio.valorInicial), linhas: [] },
              {
                id: 'desafio-atual',
                rotulo: t('desafios.valorAtual'),
                valor: m(desafio.valorAtual),
                tom: desafio.valorAtual > desafio.valorInicial ? 'positivo' : desafio.valorAtual < desafio.valorInicial ? 'negativo' : undefined,
                linhas: [],
              },
              {
                id: 'desafio-objetivo',
                rotulo: t('relatorio.objetivoFinal'),
                valor: m(desafio.objetivoFinal),
                linhas: [
                  { rotulo: t('relatorio.taxaAnual'), valor: textoPercentagem(desafio.percentagem) },
                  { rotulo: t('relatorio.anosConseguidos'), valor: `${desafio.anosConseguidos} / ${desafio.anos}` },
                ],
              },
            ]"
          />
          <div class="relatorio__progresso" data-testid="relatorio-desafio-ano">
            <div class="relatorio__progresso-topo">
              <strong>{{ t('relatorio.objetivoAno', { ano: desafio.ano, valor: m(desafio.objetivoAno) }) }}</strong>
              <span :class="desafio.faltaAno > 0 ? 'fraco' : 'tom--positivo'">
                {{ desafio.faltaAno > 0 ? t('relatorio.falta', { valor: m(desafio.faltaAno) }) : t('desafios.jurosAlcancados') }}
              </span>
            </div>
            <span class="relatorio__trilho">
              <span
                class="relatorio__barra"
                :style="{ width: `${desafio.progressoAno * 100}%`, background: desafio.faltaAno > 0 ? COR_ENTRADAS : 'var(--ok)' }"
              />
            </span>
          </div>
          <div class="relatorio__progresso" data-testid="relatorio-desafio-total">
            <div class="relatorio__progresso-topo">
              <strong>{{ t('relatorio.progressoTotal') }}</strong>
              <span>{{ textoPercentagem(desafio.progressoTotal * 100) }}</span>
            </div>
            <span class="relatorio__trilho">
              <span class="relatorio__barra" :style="{ width: `${desafio.progressoTotal * 100}%`, background: 'var(--ok)' }" />
            </span>
          </div>
        </template>
        <p v-else class="fraco">
          {{ t('relatorio.semDesafio') }}
          <NuxtLink to="/desafios">{{ t('relatorio.criarDesafio') }}</NuxtLink>
        </p>
      </section>
    </template>
  </div>
</template>
