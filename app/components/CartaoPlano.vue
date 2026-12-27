<script setup lang="ts">
/**
 * Cartão completo de um plano, igual em /planos e em Painel › Dados do plano:
 * título com o PDF, mês, moeda e estado, o transferido do plano anterior e as
 * categorias (`CategoriasPlano`). Os botões de cada página entram no slot
 * `acoes`, por baixo (só /planos os tem).
 */
import type { Conta, Plano } from '~/types/dominio'
import type { ResumoPlano, TipoCategoria } from '~/utils/plano'
import { gerarPdfAnalise, nomeAnalise, type LinhaAnalise } from '~/utils/analise'
import { composicaoPoupanca } from '~/utils/poupanca-plano'

const props = defineProps<{ plano: Plano; resumo: ResumoPlano | null; contas: Conta[] }>()
const { t } = useI18n()

const ROTULO_CATEGORIA = {
  Necessidade: 'painel.necessidades',
  Lazer: 'painel.lazer',
  Poupanca: 'painel.poupanca',
} as const satisfies Record<TipoCategoria, string>

/** Categorias do plano (linhas do PDF). */
const categorias = computed(() => {
  const resumo = props.resumo
  if (!resumo?.categorias.length) return null
  return resumo.categorias.map((c) => ({
    rotulo: t(ROTULO_CATEGORIA[c.tipo]),
    tipo: c.tipo,
    percentagem: c.percentagem,
    reforco: c.reforco,
    valor: c.base,
    gasto: c.gasto,
    total: c.restante,
  }))
})

const rendimentoTransferido = computed(() => props.resumo?.rendimentoTransferido ?? 0)

// --- PDF -------------------------------------------------------------------
const linhaVazia: LinhaAnalise = { rotulo: '', detalhe: '', valor: '' }

/** PDF dos dados do plano: rendimento, cada categoria (gasto, reforço, total) e a Poupança. */
async function gerarPdfPlano(): Promise<Uint8Array> {
  const plano = props.plano
  const resumo = props.resumo
  const m = (valor: number) => formatarMontante(valor, plano.sigla_da_moeda)
  const linhas: LinhaAnalise[] = [
    { rotulo: t('planos.poupancaRendimentos'), detalhe: '', valor: m(resumo?.rendimentoRegistado ?? 0) },
  ]
  if (rendimentoTransferido.value > 0) {
    linhas.push({ rotulo: t('planos.poupancaTransferido'), detalhe: '', valor: m(rendimentoTransferido.value) })
  }
  linhas.push({ rotulo: t('painel.rendimentoTotal'), detalhe: '', valor: m(resumo?.rendimentoTotal ?? 0), _negrito: '1' })
  for (const c of categorias.value ?? []) {
    linhas.push(linhaVazia)
    if (c.tipo === 'Poupanca') {
      const composicao = composicaoPoupanca(props.contas, plano.sigla_da_moeda)
      linhas.push(
        { rotulo: t('planos.poupancaAtual'), detalhe: formatarPercentagem(c.percentagem), valor: m(c.valor), _negrito: '1' },
        {
          rotulo: `   ${t('planos.poupancaBase', { pct: formatarPercentagem(c.percentagem), total: m(resumo?.rendimentoTotal ?? 0) })}`,
          detalhe: '',
          valor: '',
        },
        { rotulo: `   ${t('planos.poupancaAtualContas')}`, detalhe: '', valor: m(composicao.poupanca) },
        { rotulo: `   ${t('planos.poupancaAtualInvestimento')}`, detalhe: '', valor: m(composicao.investimento) },
      )
      continue
    }
    linhas.push(
      { rotulo: c.rotulo, detalhe: formatarPercentagem(c.percentagem), valor: m(c.valor), _negrito: '1' },
      { rotulo: `   ${t('painel.gasto')}`, detalhe: '', valor: m(c.gasto) },
      { rotulo: `   ${t('painel.reforco')}`, detalhe: '', valor: m(c.reforco) },
      { rotulo: `   ${t('painel.total')}`, detalhe: '', valor: m(c.total) },
    )
  }
  return await gerarPdfAnalise(
    t('painel.dadosPlano'),
    [
      { rotulo: '', chave: 'rotulo', peso: 3.2 },
      { rotulo: '', chave: 'detalhe', peso: 0.8 },
      { rotulo: '', chave: 'valor', peso: 1.6 },
    ],
    linhas,
    `${nomeDoMes(plano.mes_ano)} · ${plano.moeda} (${plano.sigla_da_moeda}) · ${plano.estado}`,
  )
}
</script>

<template>
  <section class="cartao" data-testid="cartao-plano">
    <div class="cartao__topo">
      <h2>{{ t('painel.dadosPlano') }}</h2>
      <BotoesPdf :gerar="gerarPdfPlano" :nome="nomeAnalise('plano')" />
    </div>

    <div class="cartao-plano__corpo">
      <div class="item__principal">
        <span>
          <strong>{{ nomeDoMes(plano.mes_ano) }}</strong>
          <small class="fraco">{{ plano.moeda }} ({{ plano.sigla_da_moeda }})</small>
        </span>
      </div>

      <span class="badge" :class="CLASSE_ESTADO[plano.estado]">{{ plano.estado }}</span>

      <small
        v-if="rendimentoTransferido > 0"
        class="cartao-plano__linha"
        :title="t('planos.rendimentoTransferidoNota')"
      >
        ↪ {{ t('planos.rendimentoTransferido') }}:
        <strong>{{ formatarDinheiro(rendimentoTransferido, plano.sigla_da_moeda) }}</strong>
      </small>

      <CategoriasPlano v-if="resumo?.categorias.length" :plano="plano" :resumo="resumo" :contas="contas" />
      <small v-else class="fraco cartao-plano__linha">{{ t('planos.semPercentagens') }}</small>
    </div>

    <div v-if="$slots.acoes" class="cartao-plano__acoes" data-testid="cartao-plano-acoes">
      <slot name="acoes" />
    </div>
  </section>
</template>

<style scoped>
.cartao-plano__corpo {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: var(--espaco-3);
}

.cartao-plano__linha {
  flex-basis: 100%;
}

.cartao-plano__acoes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--espaco-2);
  margin-top: var(--espaco-3);
}
</style>
