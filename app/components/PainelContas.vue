<script setup lang="ts">
/**
 * Contas do «painel das contas» (como no PDF): uma secção por grupo (categoria
 * ou moeda), com cada conta num cartão com borda e uma faixa da cor do tipo:
 * nome, subtipo · IBAN · moeda e o saldo; nas contas de investimento, também a
 * Carteira de Investimento, o Valor Atual da Carteira, a variação e o total.
 */
import type { Conta } from '~/types/dominio'
import { ehContaInvestimento, ibanVisivel } from '~/utils/dominio'
import { corDoTipoHex, tomDaVariacao, tomDoValor, type GrupoDeContas } from '~/utils/painel-contas'

defineProps<{ grupos: GrupoDeContas[]; corPorTipo?: boolean }>()
const { t } = useI18n()

const detalhe = (c: Conta) => [c.subtipo_de_conta, ibanVisivel(c), c.moeda].filter(Boolean).join(' · ')
const atual = (c: Conta) => c.valor_atual ?? 0
const variacao = (c: Conta) => atual(c) - (c.valor_investido ?? 0)
</script>

<template>
  <section
    v-for="g in grupos"
    :key="g.chave"
    class="painel-grupo"
    :data-testid="`painel-grupo-${g.chave}`"
  >
    <h3 class="painel-seccao" :style="{ '--cor-seccao': g.cor }">{{ g.titulo }}</h3>
    <article
      v-for="c in g.contas"
      :key="c.id_conta"
      class="painel-conta"
      :style="{ '--cor-conta': corPorTipo ? corDoTipoHex(c.tipo_de_conta) : g.cor }"
      data-testid="painel-conta"
    >
      <div class="painel-conta__topo">
        <div class="painel-conta__info">
          <strong class="painel-conta__nome">{{ c.nome }}</strong>
          <small class="painel-conta__detalhe">{{ detalhe(c) }}</small>
        </div>
        <div class="painel-conta__saldo">
          <small>{{ t('comum.saldo') }}</small>
          <strong :class="tomDoValor(c.valor) && `tom--${tomDoValor(c.valor)}`">{{ formatarDinheiro(c.valor, c.sigla_da_moeda) }}</strong>
        </div>
      </div>
      <dl v-if="ehContaInvestimento(c)" class="painel-conta__carteira" data-testid="painel-conta-carteira">
        <div>
          <dt>{{ t('contas.valorInvestido') }}</dt>
          <dd>{{ formatarDinheiro(c.valor_investido, c.sigla_da_moeda) }}</dd>
        </div>
        <div>
          <dt>{{ t('contas.valorAtual') }}</dt>
          <dd>{{ formatarDinheiro(atual(c), c.sigla_da_moeda) }}</dd>
        </div>
        <div>
          <dt>{{ t('contas.variacao') }}</dt>
          <dd :class="tomDaVariacao(variacao(c)) && `tom--${tomDaVariacao(variacao(c))}`">
            {{ variacao(c) > 0 ? '+' : '' }}{{ formatarDinheiro(variacao(c), c.sigla_da_moeda) }}
          </dd>
        </div>
        <div>
          <dt>{{ t('comum.total') }}</dt>
          <dd>{{ formatarDinheiro(c.valor + atual(c), c.sigla_da_moeda) }}</dd>
        </div>
      </dl>
    </article>
  </section>
</template>
