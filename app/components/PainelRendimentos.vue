<script setup lang="ts">
/**
 * Painel dos rendimentos (o mesmo desenho do PDF), usado na Análise de
 * Rendimentos, na página Rendimentos e no Painel › Analisar › Rendimento:
 * cabeçalho, seletor de moeda e **select do plano** («Todos os planos» ou um
 * plano da moeda; partilhado pela página e pela Análise, `useState`
 * `pm.rendimentos.plano`), os indicadores (Total de rendimento e Necessidades,
 * Lazer e Poupança com a **composição** de cada uma) e a barra da repartição.
 * Os cartões já mostram a repartição, por isso não há as tabelas «Rendimento por
 * plano», «Repartição por categoria» nem «Total por tipo» (nem no PDF). Na
 * Análise e no Painel fica o «Total por conta». Tudo (ecrã e PDF) segue o plano
 * escolhido. `pagina`: as ações do cabeçalho (na análise, Ver rendimentos; na
 * lista, Análise e Inserir rendimento; no `painel` o plano vem de `mes`, sem
 * seletor de moeda nem select do plano).
 *
 * Na página Rendimentos (`lista`) os cartões são **compactos** e a barra de
 * filtros tem também a conta e o tipo da lista (`v-model:conta`/`tipo`). Na
 * página e na Análise o subtítulo não repete o plano e o PDF/Imprimir/Email
 * ficam no menu «⋯»; na Análise o ecrã esconde as linhas de
 * registados/transferido/reforço a 0 nos cartões.
 */
import type { Conta, Gasto, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import { percentagem } from '~/utils/painel-contas'
import { mesNoAno } from '~/utils/anos'
import { gerarPdfRendimentos } from '~/utils/pdf-rendimentos'
import type { TipoCategoria } from '~/utils/plano'
import {
  composicaoPorCategoria,
  corDaCategoriaRendimento,
  indicadoresRendimentos,
  partesParaCartao,
  numeroDeRendimentos,
  reparticaoPorCategoria,
  rendimentosPorPlano,
  totaisPorConta,
  transferidoPorPlano,
} from '~/utils/painel-rendimentos'

const props = defineProps<{ pagina: 'analise' | 'lista' | 'painel'; mes?: string }>()
/** Filtros de conta e de tipo da lista (só na página Rendimentos, na barra de filtros). */
const filtroConta = defineModel<string | number>('conta', { default: '' })
const filtroTipo = defineModel<string>('tipo', { default: '' })
const { t } = useI18n()
const compacto = computed(() => props.pagina === 'lista')

const { data: lista, pending } = useDados<Rendimento>('rendimentos')
const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: gastos } = useDados<Gasto>('gastos')

// Só os rendimentos da moeda escolhida (há um plano por mês e por moeda).
const { sigla, siglas } = useMoedaAtiva()
const contasDaMoeda = computed(() => (contas.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value))
// A conta escolhida é de uma moeda: ao mudar de moeda deixa de servir.
watch(sigla, () => (filtroConta.value = ''))
const daMoeda = computed(() => (lista.value ?? []).filter((r) => r.sigla_da_moeda === sigla.value))

/** Plano escolhido (`mes_ano`); vazio = todos os planos. No Painel vem de `mes`. */
const planoPartilhado = usePlanoRendimentos()
const planoEscolhido = computed({
  get: () => (props.pagina === 'painel' ? (props.mes ?? '') : planoPartilhado.value),
  set: (valor: string) => {
    if (props.pagina !== 'painel') planoPartilhado.value = valor
  },
})
/** Ano escolhido: sem plano, tudo segue os planos desse ano. No Painel não se aplica (o plano vem de `mes`). */
const anoPartilhado = useAnoPlanos('rendimentos')
const anoEscolhido = computed(() => (props.pagina === 'painel' ? '' : anoPartilhado.value))
const opcoesPlano = computed(() => {
  const meses = new Set([
    ...(planos.value ?? []).filter((p) => p.sigla_da_moeda === sigla.value).map((p) => p.mes_ano),
    ...daMoeda.value.map((r) => r.mes_ano),
  ])
  return [...meses].sort((a, b) => indiceMesAno(b) - indiceMesAno(a))
})

const mesEscolhido = computed(() => planoEscolhido.value || undefined)
const rendimentos = computed(() =>
  mesEscolhido.value ? daMoeda.value.filter((r) => r.mes_ano === mesEscolhido.value) : daMoeda.value.filter((r) => mesNoAno(r.mes_ano, anoEscolhido.value)),
)
/** Planos do ano escolhido (todos, sem ano): os reforços e o transferido contam-se só destes. */
const planosDoAno = computed(() => (planos.value ?? []).filter((p) => mesNoAno(p.mes_ano, anoEscolhido.value)))
/**
 * Transferido do plano anterior (sobra de Necessidade + Lazer), por plano. Calcula-se
 * com todos os planos (a sobra de Dezembro passa para Janeiro) e só depois se filtra o ano.
 */
const transferidos = computed(() =>
  Object.fromEntries(
    Object.entries(
      transferidoPorPlano(planos.value ?? [], percentagens.value ?? [], lista.value ?? [], gastos.value ?? [], sigla.value),
    ).filter(([mes]) => mesNoAno(mes, anoEscolhido.value)),
  ),
)
const porPlano = computed(() =>
  rendimentosPorPlano(rendimentos.value, planosDoAno.value, percentagens.value ?? [], sigla.value, mesEscolhido.value, transferidos.value),
)
const reparticao = computed(() =>
  reparticaoPorCategoria(rendimentos.value, planosDoAno.value, percentagens.value ?? [], sigla.value, mesEscolhido.value, transferidos.value),
)
/** O plano escolhido e as suas percentagens (selo «Plano Dezembro 65%» nos cartões das categorias). */
const planoDoSelo = computed(() => {
  if (!mesEscolhido.value) return null
  const perc = percentagensPorPlano(percentagens.value ?? [])[chavePlano(mesEscolhido.value, sigla.value)]
  return perc ? { mes_ano: mesEscolhido.value, percentagens: perc } : null
})
/** As partes de Necessidades, Lazer e Poupança (por baixo do valor dos cartões, na página e na Análise). */
const composicao = computed(() =>
  composicaoPorCategoria(rendimentos.value, planosDoAno.value, percentagens.value ?? [], sigla.value, mesEscolhido.value, transferidos.value),
)
/**
 * Na página, na Análise e no Painel › Analisar, Necessidades, Lazer e Poupança
 * levam a composição por baixo do valor. Na Análise (ecrã) as linhas de registados/transferido/reforço a 0 não
 * aparecem (o PDF mantém-nas); o compacto já só mostra as que não são zero.
 */
const indicadores = computed(() => {
  const base = indicadoresRendimentos(porPlano.value, reparticao.value, sigla.value, formatarDinheiro, planoDoSelo.value, compacto.value)
  const variosPlanos = !mesEscolhido.value
  const categoriaDoCartao: Record<string, TipoCategoria> = { necessidade: 'Necessidade', lazer: 'Lazer', poupanca: 'Poupanca' }
  const cartoes = base.map((c) => {
    const cat = categoriaDoCartao[c.id]
    return cat ? { ...c, composicao: partesParaCartao(composicao.value[cat], sigla.value, formatarDinheiro, variosPlanos) } : c
  })
  if (props.pagina !== 'analise') return cartoes
  const zero = formatarDinheiro(0, sigla.value)
  const partes = new Set([t('rendimentos.registadosCurto'), t('rendimentos.transferidoCurto'), t('comum.reforco')])
  return cartoes.map((c) => ({ ...c, linhas: c.linhas.filter((l) => !(partes.has(l.rotulo) && l.valor === zero)) }))
})

/** As três categorias, para a barra da repartição por baixo dos cartões. */
const categorias = computed(() => {
  const lista: [TipoCategoria, string][] = [
    ['Necessidade', t('comum.necessidades')],
    ['Lazer', t('comum.lazer')],
    ['Poupanca', t('comum.poupanca')],
  ]
  const total = lista.reduce((s, [c]) => s + reparticao.value[c].total, 0)
  return {
    linhas: lista.map(([c, nome]) => ({ tipo: c, nome, cor: corDaCategoriaRendimento(c), ...reparticao.value[c], percentagem: percentagem(reparticao.value[c].total, total) })),
  }
})

const blocos = computed(() => [
  { id: 'conta', titulo: t('rendimentos.totalPorConta'), rotulo: t('comum.conta'), dados: totaisPorConta(rendimentos.value, contas.value ?? []) },
])

const titulo = computed(() =>
  props.pagina === 'lista' ? t('rendimentos.painelTitulo') : t('rendimentos.analiseTitulo'),
)

/** Subtítulo do PDF e do email (com o plano). */
const subtituloPdf = computed(() => {
  const plano = planoEscolhido.value ? nomeDoMes(planoEscolhido.value) : anoEscolhido.value
      ? t('gastos.todosPlanosDoAno', { ano: anoEscolhido.value })
      : t('gastos.todosPlanos')
  return `${t('comum.plano')}: ${plano} · ${t('comum.moeda')}: ${sigla.value}`
})
/**
 * Na página e na Análise o plano já está no select da barra de filtros: o
 * subtítulo só tem a moeda (no Painel, sem esse select, mantém o plano).
 */
const subtitulo = computed(() =>
  props.pagina !== 'painel' ? `${t('comum.moeda')}: ${sigla.value}` : subtituloPdf.value,
)

/** PDF da análise (o mesmo painel, só o plano escolhido): Descarregar PDF e Imprimir. */
async function gerarPdf(): Promise<Uint8Array> {
  return await gerarPdfRendimentos({
    titulo: titulo.value,
    subtitulo: subtituloPdf.value,
    sigla: sigla.value,
    rendimentos: rendimentos.value,
    porPlano: porPlano.value,
    reparticao: reparticao.value,
    contas: contas.value ?? [],
    plano: planoDoSelo.value,
    composicao: composicao.value,
    variosPlanos: !mesEscolhido.value,
  })
}

const nomePdf = computed(() =>
  planoEscolhido.value || anoEscolhido.value
    ? nomeAnalise(`rendimentos-${planoEscolhido.value || anoEscolhido.value}-${sigla.value}`)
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
      <BotoesPdf :gerar="gerarPdf" :nome="nomePdf" :desativado="!porPlano.length" :email="`${titulo} · ${subtituloPdf}`" :recolhido="pagina !== 'painel'" />
    </PainelCabecalho>

    <!-- Página Rendimentos: uma só barra de filtros (moeda, plano, conta e tipo). -->
    <div v-if="compacto" class="painel-filtros" :class="{ 'painel-filtros--com-moeda': siglas.length > 1 }" data-testid="rendimentos-filtros">
      <SeletorMoeda />
      <FiltroAnoPlano v-model:ano="anoPartilhado" v-model:plano="planoEscolhido" :meses="opcoesPlano" :planos="planos ?? []" :sigla="sigla" />
      <div class="campo">
        <label for="filtro-rend-conta">{{ t('rendimentos.filtrarConta') }}</label>
        <select id="filtro-rend-conta" v-model="filtroConta">
          <option value="">{{ t('comum.todas') }}</option>
          <optgroup
            v-for="grupo in agruparContasPorTipo(contasDaMoeda)"
            :key="grupo.tipo"
            :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
          >
            <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }}
            </option>
          </optgroup>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-rend-tipo">{{ t('rendimentos.filtrarTipo') }}</label>
        <select id="filtro-rend-tipo" v-model="filtroTipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ rotuloTipoRendimento(tipo, t) }}</option>
        </select>
      </div>
    </div>

    <!-- Análise: a mesma barra de filtros (moeda e plano), num só cartão. -->
    <div
      v-if="pagina === 'analise'"
      class="painel-filtros painel-filtros--1"
      :class="{ 'painel-filtros--com-moeda': siglas.length > 1 }"
      data-testid="rendimentos-filtros-analise"
    >
      <SeletorMoeda />
      <FiltroAnoPlano v-model:ano="anoPartilhado" v-model:plano="planoEscolhido" :meses="opcoesPlano" :planos="planos ?? []" :sigla="sigla" />
    </div>

    <Carregando v-if="pending && !lista" />
    <section v-else-if="!porPlano.length" class="cartao">
      <h2>{{ t('rendimentos.porPlano') }}</h2>
      <p class="fraco">{{ t('rendimentos.semRendimentosAnalise') }}</p>
    </section>
    <template v-else>
      <PainelIndicadores :cartoes="indicadores" compacto />

      <BarraCategorias :partes="categorias.linhas.map((c) => ({ ...c, valor: c.total }))" :rotulo="t('rendimentos.reparticao')" />

      <template v-if="rendimentos.length && !compacto">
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
