<script setup lang="ts">
/**
 * Cartões de indicadores do «painel das contas» (como no PDF): rótulo, valor em
 * destaque e, por baixo de um traço, linhas «rótulo … valor». Até 3 por linha.
 */
import type { Indicador } from '~/utils/painel-contas'

/**
 * `compacto` (páginas Rendimentos e Gastos, e as Contas): **um só cartão**. O primeiro
 * indicador (o Total) fica em cima e os outros (as categorias) são secções dentro
 * do mesmo cartão (`.painel-indicador__parte`, rótulo à esquerda e valor à
 * direita; lado a lado a partir de 640 px, `--colunas`). Cada parte mantém o seu
 * `data-testid` (`painel-indicador-<id>`).
 */
const props = defineProps<{ cartoes: Indicador[]; compacto?: boolean }>()

const principal = computed(() => props.cartoes[0])
const partes = computed(() => props.cartoes.slice(1))
</script>

<template>
  <div v-if="compacto && principal" class="painel-indicador painel-indicador--unico">
    <div class="painel-indicador__principal" :data-testid="`painel-indicador-${principal.id}`">
      <div v-if="principal.direita" class="painel-indicador__topo">
        <span class="painel-indicador__rotulo">{{ principal.rotulo }}</span>
        <span class="painel-indicador__direita" data-testid="painel-indicador-direita">
          {{ principal.direita.rotulo }} <strong>{{ principal.direita.valor }}</strong>
        </span>
      </div>
      <span v-else class="painel-indicador__rotulo">{{ principal.rotulo }}</span>
      <span class="painel-indicador__valor" :class="principal.tom && `tom--${principal.tom}`" data-testid="painel-indicador-valor">
        {{ principal.valor }}
      </span>
      <ComposicaoValor v-if="principal.composicao?.length" :partes="principal.composicao" />
      <dl v-if="principal.linhas.length" class="painel-indicador__linhas">
        <div v-for="l in principal.linhas" :key="l.rotulo" class="painel-indicador__linha">
          <dt>{{ l.rotulo }}</dt>
          <dd :class="l.tom && `tom--${l.tom}`">{{ l.valor }}</dd>
        </div>
      </dl>
    </div>
    <div v-if="partes.length" class="painel-indicador__partes" :style="{ '--colunas': partes.length }">
      <div
        v-for="c in partes"
        :key="c.id"
        class="painel-indicador__parte"
        :data-testid="`painel-indicador-${c.id}`"
      >
        <div class="painel-indicador__parte-topo">
          <span class="painel-indicador__rotulo">{{ c.rotulo }}</span>
          <span class="painel-indicador__parte-valor" :class="c.tom && `tom--${c.tom}`" data-testid="painel-indicador-valor">
            {{ c.valor }}
          </span>
        </div>
        <span v-if="c.selo" class="painel-indicador__selo" data-testid="painel-indicador-selo">{{ c.selo }}</span>
        <ComposicaoValor v-if="c.composicao?.length" :partes="c.composicao" />
        <dl v-if="c.linhas.length" class="painel-indicador__linhas">
          <div v-for="l in c.linhas" :key="l.rotulo" class="painel-indicador__linha">
            <dt>{{ l.rotulo }}</dt>
            <dd :class="l.tom && `tom--${l.tom}`">{{ l.valor }}</dd>
          </div>
        </dl>
      </div>
    </div>
  </div>

  <div
    v-else
    class="painel-indicadores"
    :class="{ 'painel-indicadores--4': cartoes.length === 4 }"
  >
    <div
      v-for="c in cartoes"
      :key="c.id"
      class="painel-indicador"
      :data-testid="`painel-indicador-${c.id}`"
    >
      <div v-if="c.selo || c.direita" class="painel-indicador__topo">
        <span class="painel-indicador__rotulo">{{ c.rotulo }}</span>
        <span v-if="c.selo" class="painel-indicador__selo" data-testid="painel-indicador-selo">{{ c.selo }}</span>
        <span v-else-if="c.direita" class="painel-indicador__direita" data-testid="painel-indicador-direita">
          {{ c.direita.rotulo }} <strong>{{ c.direita.valor }}</strong>
        </span>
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
