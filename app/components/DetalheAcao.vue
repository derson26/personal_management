<script setup lang="ts">
/**
 * Modal «Ver ação» (`/contas`, popup das ações): todos os dados de uma ação
 * (posição), com Fechar, Transferir e Editar.
 */
import type { Conta, PosicaoInvestimento } from '~/types/dominio'
import { nomePais } from '~/utils/bolsas'

const props = defineProps<{ acao: PosicaoInvestimento; conta: Conta | null }>()
const emit = defineEmits<{ fechar: []; editar: [acao: PosicaoInvestimento] }>()
const { t, lingua } = useI18n()
const texto = useTextoAcoes(() => props.conta?.sigla_da_moeda ?? MOEDA_PADRAO)
const { textoEstrategia, siglaDaAcao, acaoNoutraMoeda, valorDaAcao, textoCambio, resultadoPotencial, resultadoAtual, textoVariacaoAcao, classeVariacao } = texto

/** Classe verde/vermelha de um ganho/perda. */
const classeResultado = (valor: number | null) =>
  (valor ?? 0) >= 0 ? 'saldo-conta__valor--positivo' : 'saldo-conta__valor--negativo'
</script>

<template>
  <Teleport to="body">
    <div class="modal-fundo" @click.self="emit('fechar')">
      <div
        class="modal modal--detalhe"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acao-detalhe-titulo"
        data-testid="acao-detalhe"
      >
        <h2 id="acao-detalhe-titulo">{{ t('contas.detalheAcao') }}</h2>
        <dl class="detalhe">
          <div class="detalhe__linha">
            <dt>{{ t('contas.nomeAtivo') }}</dt>
            <dd>{{ acao.nome || acao.ticker }}</dd>
          </div>
          <div v-if="acao.nome && acao.ticker && acao.ticker !== acao.nome" class="detalhe__linha">
            <dt>{{ t('contas.ticker') }}</dt>
            <dd>{{ acao.ticker }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.tipoProduto') }}</dt>
            <dd><span class="badge">{{ acao.tipo }}</span></dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.industria') }}</dt>
            <dd>{{ acao.industria || '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.quantidade') }}</dt>
            <dd>{{ formatarNumero(acao.quantidade, 4) }} {{ t('contas.unidades') }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.dataDeCompra') }}</dt>
            <dd>{{ acao.data_compra ? formatarData(acao.data_compra) : '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.isin') }}</dt>
            <dd>{{ acao.isin || '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.moedaAtivo') }}</dt>
            <dd data-testid="acao-moeda-detalhe">{{ siglaDaAcao(acao) }}</dd>
          </div>
          <div v-if="acaoNoutraMoeda(acao)" class="detalhe__linha">
            <dt>{{ t('contas.taxaCambio') }}</dt>
            <dd data-testid="acao-cambio-detalhe">{{ textoCambio(acao) }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.precoMedio') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-preco-medio">{{ valorDaAcao(acao.preco_medio, acao) }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.precoUltimo') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-preco-ultimo">{{ valorDaAcao(acao.preco_ultimo, acao) }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt :title="t('contas.variacaoPrecoAjuda')">{{ t('contas.variacaoPreco') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-variacao" :class="classeVariacao(acao)">{{ textoVariacaoAcao(acao) }}</dd>
          </div>
          <div v-if="resultadoAtual(acao) !== null" class="detalhe__linha">
            <dt>{{ t('contas.resultadoAtual') }}</dt>
            <dd data-testid="acao-resultado-atual" :class="classeResultado(resultadoAtual(acao))">
              {{ valorDaAcao(resultadoAtual(acao), acao) }}
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt :title="t('contas.paqvh')">{{ t('contas.paqvh') }} ({{ t('contas.porUnidade') }})</dt>
            <dd data-testid="acao-paqvh">{{ valorDaAcao(acao.preco_venda_hoje, acao) }}</dd>
          </div>
          <div v-if="resultadoPotencial(acao) !== null" class="detalhe__linha">
            <dt>{{ t('contas.resultadoPotencial') }}</dt>
            <dd data-testid="acao-resultado-potencial" :class="classeResultado(resultadoPotencial(acao))">
              {{ valorDaAcao(resultadoPotencial(acao), acao) }}
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.estrategia') }}</dt>
            <dd data-testid="acao-estrategia-detalhe">
              <span v-if="acao.estrategia" class="badge">{{ textoEstrategia(acao.estrategia) }}</span>
              <template v-else>—</template>
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.capitalizacao') }}</dt>
            <dd data-testid="acao-capitalizacao-detalhe">
              <span v-if="acao.capitalizacao" class="badge">{{ acao.capitalizacao }}</span>
              <template v-else>—</template>
            </dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.paisCotacao') }}</dt>
            <dd data-testid="acao-pais">{{ acao.pais ? nomePais(acao.pais, lingua) : '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.bolsaNome') }}</dt>
            <dd data-testid="acao-bolsa-nome">{{ acao.bolsa_nome || '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.bolsaCodigo') }}</dt>
            <dd data-testid="acao-bolsa-codigo">{{ acao.bolsa_codigo || '—' }}</dd>
          </div>
          <div class="detalhe__linha">
            <dt>{{ t('contas.ultimaAtualizacao') }}</dt>
            <dd data-testid="acao-atualizado-detalhe">{{ formatarDataHoraUtc(acao.atualizado_em) }}</dd>
          </div>
          <div v-if="conta" class="detalhe__linha">
            <dt>{{ t('contas.contaInvestimento') }}</dt>
            <dd>
              {{ conta.nome }}<template v-if="ibanVisivel(conta)"> · {{ ibanVisivel(conta) }}</template>
              · {{ conta.sigla_da_moeda }}
            </dd>
          </div>
        </dl>
        <div class="acoes">
          <button class="btn" type="button" @click="emit('fechar')">{{ t('comum.fechar') }}</button>
          <NuxtLink class="btn" :to="`/contas/transferir-acoes?id_conta=${acao.id_conta}&id_posicao=${acao.id_posicao}`">
            {{ t('contas.transferir') }}
          </NuxtLink>
          <button class="btn btn--primario" type="button" data-testid="editar-acao-detalhe" @click="emit('editar', acao)">
            {{ t('comum.editar') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
