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
import { gruposPorTipo, indicadoresContas } from '~/utils/painel-contas'

defineProps<{ painel?: boolean }>()
const { t } = useI18n()

const { data: lista, pending } = useDados<Conta>('contas')

// Só as contas da moeda escolhida.
const { sigla } = useMoedaAtiva()
const contas = computed(() => (lista.value ?? []).filter((c) => c.sigla_da_moeda === sigla.value))

const indicadores = computed(() => indicadoresContas(contas.value, sigla.value, formatarDinheiro))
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
      <BotoesPdf :gerar="gerarPdf" :nome="nomeAnalise('contas')" :desativado="!contas.length" :email="`${t('contas.analiseTitulo')} · ${subtitulo}`" :recolhido="!painel" />
    </PainelCabecalho>

    <SeletorMoeda v-if="!painel" />

    <Carregando v-if="pending && !lista" />
    <p v-else-if="!contas.length" class="cartao fraco">{{ t('contas.semContasAnalise') }}</p>
    <template v-else>
      <PainelIndicadores :cartoes="indicadores" compacto />

      <PainelResumoContas :contas="contas" :sigla="sigla" prefixo="analise" />

      <PainelContas :grupos="grupos" />
    </template>
  </div>
</template>
