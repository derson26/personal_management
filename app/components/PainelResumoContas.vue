<script setup lang="ts">
/**
 * «Resumo por categoria» do painel das contas (Análise de Contas e `/contas`):
 * tabela com bordas, uma linha por categoria (bolinha da cor do tipo, n.º de
 * contas, valor e % do total) e o Total geral. `prefixo` dá os `data-testid`
 * (`<prefixo>-resumo`, `<prefixo>-total-geral`).
 */
import type { Conta } from '~/types/dominio'
import { resumoCategorias, tomDoValor } from '~/utils/painel-contas'

const props = defineProps<{ contas: Conta[]; sigla: string; prefixo: string }>()
const { t } = useI18n()

const resumo = computed(() => resumoCategorias(props.contas))
</script>

<template>
  <section :data-testid="`${prefixo}-resumo`">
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
            <td class="tabela__num" :data-testid="`${prefixo}-total-geral`">{{ formatarDinheiro(resumo.total, sigla) }}</td>
            <td class="tabela__num">{{ resumo.total ? '100%' : '—' }}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
