<script setup lang="ts">
/**
 * Popup «Ações inseridas» de uma conta de investimento (`/contas`, menu Ações →
 * Ver ações): cabeçalho fixo (conta, total de ações e de unidades, PDF, Fechar e
 * a pesquisa) e a lista paginada, por ordem alfabética. A página e a pesquisa
 * ficam em `useState` (`pm.contas.*`), partilhadas com a página.
 */
import type { Conta, PosicaoInvestimento } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import { filtrarAcoes, textoBolsa } from '~/utils/acoes'
import { nomePais } from '~/utils/bolsas'
import { gerarPdfAcoes } from '~/utils/pdf-acoes'

const props = defineProps<{ conta: Conta; posicoes: PosicaoInvestimento[] }>()
const emit = defineEmits<{
  fechar: []
  ver: [acao: PosicaoInvestimento]
  editar: [acao: PosicaoInvestimento]
  remover: [acao: PosicaoInvestimento]
}>()
const { t, lingua } = useI18n()
const texto = useTextoAcoes(() => props.conta.sigla_da_moeda)
const { textoEstrategia, siglaDaAcao, acaoNoutraMoeda, valorDaAcao, textoCambio, variacaoDaAcao, textoVariacaoAcao, classeVariacao } = texto

const pagina = useState('pm.contas.paginaAcoes', () => 1)
const porPagina = useState('pm.contas.porPaginaAcoes', () => 5)
/** Pesquisa nas ações: nome do ativo, ISIN ou estratégia. */
const pesquisa = useState('pm.contas.pesquisaAcoes', () => '')
watch(pesquisa, (novo, antigo) => {
  if (novo !== antigo) pagina.value = 1
})

const totalUnidades = computed(() => props.posicoes.reduce((soma, p) => soma + (p.quantidade || 0), 0))
const filtradas = computed(() => filtrarAcoes(props.posicoes, pesquisa.value, textoEstrategia))
const paginadas = computed(() => paginar(filtradas.value, pagina.value, porPagina.value))

// A página pode ter deixado de existir (ex.: depois de apagar ações).
watch(
  () => filtradas.value.length,
  (n) => {
    const paginas = Math.max(1, Math.ceil(n / (porPagina.value || Infinity)))
    if (pagina.value > paginas) pagina.value = paginas
  },
)

/** A ação tem algum dado da estratégia (preços, estratégia ou capitalização)? */
const temEstrategia = (p: PosicaoInvestimento) =>
  p.preco_medio !== null || p.preco_ultimo !== null || p.preco_venda_hoje !== null || !!p.estrategia || !!p.capitalizacao
</script>

<template>
  <Teleport to="body">
    <div class="modal-fundo" @click.self="emit('fechar')">
      <div
        class="modal modal--acoes"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acoes-popup-titulo"
        data-testid="popup-acoes"
      >
        <div class="modal__cabecalho-fixo" data-testid="cabecalho-acoes">
          <small class="fraco">{{ conta.nome }}</small>
          <div class="extrato__barra">
            <h3 id="acoes-popup-titulo" class="popup-acoes__titulo">
              {{ t('contas.acoesInseridas') }}
              <span class="badge" data-testid="total-acoes">{{ posicoes.length }}</span>
              <small class="fraco" data-testid="total-unidades">
                · {{ t('contas.totalUnidades', { quantidade: formatarNumero(totalUnidades, 4) }) }}
              </small>
            </h3>
            <div class="acoes">
              <BotoesPdf
                :gerar="() => gerarPdfAcoes(conta, posicoes, texto, lingua)"
                :nome="nomeAnalise(`acoes-${conta.id_conta}`)"
              />
              <button class="btn btn--pequeno" type="button" data-testid="fechar-acoes" @click="emit('fechar')">
                {{ t('comum.fechar') }}
              </button>
            </div>
          </div>
          <div class="extrato__filtro">
            <input
              v-model="pesquisa"
              type="search"
              data-testid="pesquisa-acoes"
              :aria-label="t('contas.pesquisarAcoes')"
              :placeholder="t('contas.pesquisarAcoes')"
            />
            <button v-if="pesquisa" class="btn btn--pequeno" type="button" @click="pesquisa = ''">
              {{ t('comum.limpar') }}
            </button>
          </div>
        </div>
        <p v-if="!filtradas.length" class="fraco" data-testid="acoes-sem-resultados">
          {{ t('contas.semAcoesPesquisa') }}
        </p>
        <ul v-else class="lista" data-testid="lista-acoes">
          <li v-for="posicao in paginadas" :key="posicao.id_posicao" class="item" data-testid="acao">
            <span class="item__principal">
              <span>
                {{ posicao.nome || posicao.ticker }}
                <span class="badge">{{ posicao.tipo }}</span>
                <span v-if="acaoNoutraMoeda(posicao)" class="badge" data-testid="acao-moeda">
                  {{ siglaDaAcao(posicao) }}
                </span>
              </span>
              <small v-if="acaoNoutraMoeda(posicao)" class="fraco" data-testid="acao-cambio">
                {{ t('contas.taxaCambio') }}: {{ textoCambio(posicao) }}
              </small>
              <small>
                <template v-if="posicao.industria">{{ posicao.industria }} · </template>
                {{ formatarNumero(posicao.quantidade, 4) }} {{ t('contas.unidades') }}
              </small>
              <small v-if="posicao.pais || textoBolsa(posicao)" class="fraco" data-testid="acao-bolsa">
                <template v-if="posicao.pais">{{ t('contas.pais') }}: {{ nomePais(posicao.pais, lingua) }}</template>
                <template v-if="posicao.pais && textoBolsa(posicao)"> · </template>
                <template v-if="textoBolsa(posicao)">{{ t('contas.bolsa') }}: {{ textoBolsa(posicao) }}</template>
              </small>
              <small v-if="temEstrategia(posicao)" data-testid="acao-estrategia">
                <template v-if="posicao.preco_medio !== null">
                  {{ t('contas.precoMedio') }}: {{ valorDaAcao(posicao.preco_medio, posicao) }} ·
                </template>
                <template v-if="posicao.preco_ultimo !== null">
                  <span data-testid="acao-preco-ultimo-lista">{{ t('contas.precoUltimo') }}: {{ valorDaAcao(posicao.preco_ultimo, posicao) }}</span> ·
                </template>
                <template v-if="variacaoDaAcao(posicao)">
                  <span data-testid="acao-variacao-lista">
                    {{ t('contas.variacaoPreco') }}:
                    <span :class="classeVariacao(posicao)">{{ textoVariacaoAcao(posicao) }}</span>
                  </span> ·
                </template>
                <template v-if="posicao.preco_venda_hoje !== null">
                  {{ t('contas.paqvhCurto') }}: {{ valorDaAcao(posicao.preco_venda_hoje, posicao) }} ·
                </template>
                <span v-if="posicao.estrategia" class="badge">{{ textoEstrategia(posicao.estrategia) }}</span>
                <span v-if="posicao.capitalizacao" class="badge" data-testid="acao-capitalizacao">{{ posicao.capitalizacao }}</span>
              </small>
              <small class="fraco" data-testid="acao-atualizado">
                {{ t('contas.ultimaAtualizacao') }}: {{ formatarDataHoraUtc(posicao.atualizado_em) }}
              </small>
            </span>
            <div class="acoes">
              <button class="btn btn--pequeno" type="button" data-testid="ver-acao" @click="emit('ver', posicao)">
                {{ t('comum.ver') }}
              </button>
              <button class="btn btn--pequeno" type="button" data-testid="editar-acao" @click="emit('editar', posicao)">
                {{ t('comum.editar') }}
              </button>
              <NuxtLink
                class="btn btn--pequeno"
                :to="`/contas/transferir-acoes?id_conta=${conta.id_conta}&id_posicao=${posicao.id_posicao}`"
              >
                {{ t('contas.transferir') }}
              </NuxtLink>
              <button class="btn btn--pequeno btn--perigo" @click="emit('remover', posicao)">
                {{ t('comum.remover') }}
              </button>
            </div>
          </li>
        </ul>
        <Paginacao
          :id="`acoes-por-pagina-${conta.id_conta}`"
          v-model:pagina="pagina"
          v-model:por-pagina="porPagina"
          :total="filtradas.length"
        />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.popup-acoes__titulo {
  margin: 0;
}
</style>
