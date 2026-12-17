<script setup lang="ts">
/**
 * Cartões de indicadores do «painel das contas» (como no PDF): rótulo, valor em
 * destaque e, por baixo de um traço, linhas «rótulo … valor». Até 3 por linha.
 */
import type { Indicador } from '~/utils/painel-contas'

/**
 * `compacto` (páginas Rendimentos e Gastos): o primeiro cartão (Total) a toda a
 * largura e os outros por baixo, numa linha (`--colunas`).
 * `valorDireita` (página Gastos): nos cartões a seguir ao primeiro, o valor fica
 * à direita, na linha do rótulo (passa inteiro para baixo se não couber).
 */
defineProps<{ cartoes: Indicador[]; compacto?: boolean; valorDireita?: boolean }>()
</script>

<template>
  <div
    class="painel-indicadores"
    :class="{ 'painel-indicadores--4': cartoes.length === 4 && !compacto, 'painel-indicadores--compacto': compacto, 'painel-indicadores--valor-direita': valorDireita }"
    :style="compacto ? { '--colunas': Math.max(cartoes.length - 1, 1) } : undefined"
  >
    <div
      v-for="c in cartoes"
      :key="c.id"
      class="painel-indicador"
      :data-testid="`painel-indicador-${c.id}`"
    >
      <div v-if="c.selo" class="painel-indicador__topo">
        <span class="painel-indicador__rotulo">{{ c.rotulo }}</span>
        <span class="painel-indicador__selo" data-testid="painel-indicador-selo">{{ c.selo }}</span>
      </div>
      <span v-else class="painel-indicador__rotulo">{{ c.rotulo }}</span>
      <span class="painel-indicador__valor" :class="c.tom && `tom--${c.tom}`" data-testid="painel-indicador-valor">
        {{ c.valor }}
      </span>
      <!-- Composição do valor (ex.: «65% de 1 200,64 € (Plano anterior) — 780,42 €»). -->
      <ComposicaoValor v-if="c.composicao?.length" :partes="c.composicao" />
      <slot name="extra" :cartao="c" />
      <dl v-if="c.linhas.length" class="painel-indicador__linhas">
        <div v-for="l in c.linhas" :key="l.rotulo" class="painel-indicador__linha">
          <dt>{{ l.rotulo }}</dt>
          <dd :class="l.tom && `tom--${l.tom}`">{{ l.valor }}</dd>
        </div>
      </dl>
    </div>
  </div>
</template>
