<script setup lang="ts">
/**
 * Análise de Contas: o mesmo desenho do PDF (painel das contas da moeda
 * escolhida) — cabeçalho, indicadores (Total geral, Poupança / Investimento e a
 * maior categoria), o resumo por categoria (tabela com bordas, n.º, valor e %) e
 * cada conta num cartão, agrupadas por categoria. Descarregar PDF e Imprimir.
 * Usado na página Análise de Contas e no Painel (Analisar › Contas, com
 * `painel`: sem seletor de moeda — o Painel já o tem).
 */
import type { Conta } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import { gerarPdfContas } from '~/utils/pdf-contas'
import { gruposPorTipo, indicadoresContas, resumoCategorias, tomDoValor } from '~/utils/painel-contas'

defineProps<{ painel?: boolean }>()
const { t } = useI18n()

const { data: lista, pending } = useDados<Conta>('contas')

// Só as contas da moeda escolhida.
const { sigla } = useMoedaAtiva()
const contas = computed(() => (lista.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value))

const indicadores = computed(() => indicadoresContas(contas.value, sigla.value, formatarDinheiro))
const resumo = computed(() => resumoCategorias(contas.value))
const grupos = computed(() => gruposPorTipo(contas.value))
const subtitulo = computed(() => {
  const nome = contas.value[0]?.moeda
  return `${t('comum.moeda')}: ${nome ? `${nome} (${sigla.value})` : sigla.value}`
})

/** PDF da análise (o mesmo painel): Descarregar PDF e Imprimir. */
async function gerarPdf(): Promise<Uint8Array> {
  return await gerarPdfContas(t('contas.analiseTitulo'), contas.value, sigla.value)
}
</script>

<template>
  <div class="painel" data-testid="analise-contas">
    <PainelCabecalho
      :titulo="t('contas.analiseTitulo')"
      :subtitulo="subtitulo"
      :direita="t('contas.integradaNumContas', { n: contas.length })"
    >
      <NuxtLink class="btn btn--pequeno" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
      <BotoesPdf :gerar="gerarPdf" :nome="nomeAnalise('contas')" :desativado="!contas.length" :email="`${t('contas.analiseTitulo')} · ${subtitulo}`" />
    </PainelCabecalho>

    <SeletorMoeda v-if="!painel" />

    <Carregando v-if="pending && !lista" />
    <p v-else-if="!contas.length" class="cartao fraco">{{ t('contas.semContasAnalise') }}</p>
    <template v-else>
      <PainelIndicadores :cartoes="indicadores" />

      <section data-testid="analise-resumo">
        <h3 class="painel-seccao">{{ t('contas.resumoCategoria') }}</h3>
        <!-- Tabela larga: scroll horizontal quando não cabe (telemóvel ou desktop). -->
        <div class="tabela-scroll" tabindex="0" role="region" :aria-label="t('contas.resumoCategoria')">
          <table class="tabela tabela--painel">
            <thead>
              <tr>
                <th>{{ t('contas.tipoConta') }}</th>
                <th class="tabela__num">{{ t('painel.contas') }}</th>
                <th class="tabela__num">{{ t('comum.valor') }}</th>
                <th class="tabela__num">%</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="l in resumo.linhas" :key="l.tipo">
                <td><span class="painel-marca" :style="{ '--cor-marca': l.cor }" />{{ l.nome }}</td>
                <td class="tabela__num">{{ l.contas }}</td>
                <td class="tabela__num" :class="tomDoValor(l.valor) && `tom--${tomDoValor(l.valor)}`">
                  {{ formatarDinheiro(l.valor, sigla) }}
                </td>
                <td class="tabela__num">{{ l.percentagem }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>{{ t('contas.totalGeral') }}</td>
                <td class="tabela__num">{{ contas.length }}</td>
                <td class="tabela__num" data-testid="analise-total-geral">{{ formatarDinheiro(resumo.total, sigla) }}</td>
                <td class="tabela__num">{{ resumo.total ? '100%' : '—' }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <PainelContas :grupos="grupos" />
    </template>
  </div>
</template>
