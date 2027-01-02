<script setup lang="ts">
/**
 * As três categorias de um plano num só cartão compacto (/planos e Painel ›
 * Dados do plano). Necessidade e Lazer: percentagem, disponível, barra e
 * «Gasto X de Y» (o reforço só aparece se houver). Poupança: `PoupancaAtual`.
 */
import type { Conta, Plano } from '~/types/dominio'
import type { ResumoCategoria, ResumoPlano, TipoCategoria } from '~/utils/plano'

const props = defineProps<{ plano: Plano; resumo: ResumoPlano; contas: Conta[] }>()
const { t } = useI18n()

const ROTULO = {
  Necessidade: 'comum.necessidades',
  Lazer: 'comum.lazer',
  Poupanca: 'comum.poupanca',
} as const satisfies Record<TipoCategoria, string>
const CLASSE: Record<TipoCategoria, string> = {
  Necessidade: 'badge--necessidade',
  Lazer: 'badge--lazer',
  Poupanca: 'badge--poupanca',
}

const dinheiro = (valor: number) => formatarDinheiro(valor, props.plano.sigla_da_moeda)

/** Parte do orçado já gasta (0–100), para a barra acompanhar «Gasto X de Y». */
function usado(c: ResumoCategoria): number {
  if (c.orcado <= 0) return c.gasto > 0 ? 100 : 0
  return Math.max(0, Math.min(100, (c.gasto / c.orcado) * 100))
}
</script>

<template>
  <div class="categorias-plano" data-testid="plano-categorias">
    <div
      v-for="c in resumo.categorias"
      :key="c.tipo"
      class="pct"
      :class="{ 'pct--poupanca': c.tipo === 'Poupanca' }"
      :data-testid="`plano-categoria-${c.tipo}`"
    >
      <PoupancaAtual
        v-if="c.tipo === 'Poupanca'"
        :plano="plano"
        :contas="contas"
        :percentagem="c.percentagem"
        :valor="c.base"
        :rendimento-registado="resumo.rendimentoRegistado"
        :rendimento-transferido="resumo.rendimentoTransferido"
      />
      <template v-else>
        <div class="pct__topo">
          <span class="pct__nome">
            <span class="badge" :class="CLASSE[c.tipo]">{{ t(ROTULO[c.tipo]) }}</span>
            <span class="pct__percentagem">{{ formatarPercentagem(c.percentagem) }}</span>
          </span>
          <strong
            class="pct__valor"
            :class="{ 'pct__valor--erro': c.restante < 0 }"
            data-testid="categoria-disponivel"
          >{{ dinheiro(c.restante) }}</strong>
        </div>
        <div class="pct__nota">
          <span data-testid="categoria-gasto">
            {{ t('planos.gastoDe', { gasto: dinheiro(c.gasto), total: dinheiro(c.orcado) }) }}
          </span>
          <span class="pct__legenda">{{ t('gastos.disponivel') }}</span>
        </div>
        <div class="pct__barra" aria-hidden="true">
          <span :class="{ 'pct__barra-excedido': c.restante < 0 }" :style="{ width: `${usado(c)}%` }" />
        </div>
        <div v-if="c.reforco" class="pct__nota" data-testid="categoria-reforco">
          {{ t('planos.comReforco', { base: dinheiro(c.base), reforco: dinheiro(c.reforco) }) }}
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* Um só cartão: as categorias são secções empilhadas, separadas por um traço
   (o mesmo desenho no telemóvel e no desktop). */
.categorias-plano {
  display: grid;
  width: 100%;
  border: 1px solid var(--borda);
  border-radius: 14px;
  background: var(--fundo-3);
}

.pct {
  min-width: 0;
  padding: var(--espaco-2) var(--espaco-3);
}

.pct + .pct {
  border-top: 1px solid var(--borda);
}

.pct__barra {
  height: 0.4rem;
  margin: var(--espaco-1) 0;
  border-radius: 999px;
  background: var(--fundo);
  overflow: hidden;
}

.pct__barra > span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--primaria);
}

.pct__barra > .pct__barra-excedido {
  background: var(--erro);
}

/* Desktop: as linhas de cada categoria ficam mais afastadas umas das outras. */
@media (min-width: 768px) {
  .pct {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--espaco-2);
    padding: var(--espaco-3);
  }

  .pct__barra {
    margin: 0;
  }
}
</style>
