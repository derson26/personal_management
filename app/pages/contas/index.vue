<script setup lang="ts">
import type { Conta, Gasto, PosicaoInvestimento, Rendimento } from '~/types/dominio'

const contas = useRecursos<Conta>('contas')
const posicoes = useRecursos<PosicaoInvestimento>('posicoes-investimento')

const { data: lista, refresh } = await useFetch<Conta[]>('/api/recursos/contas')
const { data: listaPosicoes, refresh: refreshPosicoes } = await useFetch<PosicaoInvestimento[]>(
  '/api/recursos/posicoes-investimento',
)
const { data: listaGastos } = await useFetch<Gasto[]>('/api/recursos/gastos')
const { data: listaRendimentos } = await useFetch<Rendimento[]>('/api/recursos/rendimentos')

const erro = ref('')
const sucesso = ref('')

/** Ordem de apresentação das categorias de conta. */
const ORDEM_TIPOS = ['Ordem', 'Poupança', 'Investimento', 'Refeição']

/** Título de cada categoria de conta. */
const TITULOS_TIPO: Record<string, string> = {
  Ordem: 'Conta à Ordem',
  Poupança: 'Conta Poupança',
  Investimento: 'Conta Investimento',
  Refeição: 'Conta Refeição',
}

/** Total por tipo de conta (0 quando não existem contas dessa categoria). */
const totalPorTipo = computed(() => {
  const totais: Record<string, number> = {}
  for (const tipo of ORDEM_TIPOS) totais[tipo] = 0
  for (const conta of lista.value ?? []) {
    totais[conta.tipo_de_conta] = (totais[conta.tipo_de_conta] ?? 0) + conta.valor
  }
  return totais
})

const totalGeral = computed(() =>
  (lista.value ?? []).reduce((soma, conta) => soma + conta.valor, 0),
)

/** Moeda de apresentação: a mais comum entre as contas (ou EUR por omissão). */
const sigla = computed(() => {
  const contas = lista.value ?? []
  if (!contas.length) return MOEDA_PADRAO
  const contagem: Record<string, number> = {}
  for (const conta of contas) {
    contagem[conta.sigla_da_moeda] = (contagem[conta.sigla_da_moeda] ?? 0) + 1
  }
  return Object.entries(contagem).sort((a, b) => b[1] - a[1])[0][0]
})

const contasInvestimento = computed(() =>
  (lista.value ?? []).filter((conta) => conta.tipo_de_conta === 'Investimento'),
)

/** Contas agrupadas por tipo. */
const contasPorTipo = computed(() => {
  const mapa: Record<string, Conta[]> = {}
  for (const conta of lista.value ?? []) {
    mapa[conta.tipo_de_conta] = [...(mapa[conta.tipo_de_conta] ?? []), conta]
  }
  return mapa
})

const nomeDaConta = computed(() => {
  const mapa = new Map((lista.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number | null) => (id == null ? null : mapa.get(id) ?? null)
})

const posicoesPorConta = computed(() => {
  const mapa: Record<number, PosicaoInvestimento[]> = {}
  for (const posicao of listaPosicoes.value ?? []) {
    mapa[posicao.id_conta] = [...(mapa[posicao.id_conta] ?? []), posicao]
  }
  return mapa
})

function resumo(contaId: number) {
  const linhas = posicoesPorConta.value[contaId] ?? []
  const investido = linhas.reduce((soma, posicao) => soma + valorInvestidoPosicao(posicao), 0)
  const atual = linhas.reduce((soma, posicao) => soma + valorAtualPosicao(posicao), 0)
  const ganho = linhas.reduce((soma, posicao) => soma + ganhoPosicao(posicao), 0)
  return { total: linhas.length, investido, atual, ganho }
}

// --- extrato (movimentos por conta) ------------------------------------------

const extratoAberto = ref<number | null>(null)

type Movimento = {
  id: string
  descricao: string
  mes_ano: string
  valor: number
  sigla: string
  categoria: string
}

const movimentosPorConta = computed(() => {
  const mapa: Record<number, Movimento[]> = {}
  const adicionar = (idConta: number, mov: Movimento) => {
    mapa[idConta] = [...(mapa[idConta] ?? []), mov]
  }

  for (const gasto of listaGastos.value ?? []) {
    adicionar(gasto.id_conta, {
      id: `g-${gasto.id_gasto}`,
      descricao: gasto.descricao,
      mes_ano: gasto.mes_ano,
      valor: -gasto.valor,
      sigla: gasto.sigla_da_moeda,
      categoria: gasto.tipo_de_gasto,
    })
  }

  for (const rendimento of listaRendimentos.value ?? []) {
    adicionar(rendimento.id_conta, {
      id: `r-${rendimento.id_rendimento}`,
      descricao: rendimento.descricao,
      mes_ano: rendimento.mes_ano,
      valor: rendimento.valor,
      sigla: rendimento.sigla_da_moeda,
      categoria: rendimento.tipo_de_rendimento,
    })
  }

  for (const chave of Object.keys(mapa)) {
    mapa[Number(chave)].sort((a, b) => b.mes_ano.localeCompare(a.mes_ano))
  }
  return mapa
})

function alternarExtrato(idConta: number) {
  extratoAberto.value = extratoAberto.value === idConta ? null : idConta
}

async function apagar(conta: Conta) {
  if (!(await confirmar(`Apagar a conta “${conta.nome}”?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await contas.remover(conta.id_conta)
    await refresh()
    sucesso.value = 'Conta apagada.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagarPosicao(posicao: PosicaoInvestimento) {
  if (!(await confirmar(`Remover a posição “${posicao.ticker}”?`))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await posicoes.remover(posicao.id_posicao)
    await refreshPosicoes()
    sucesso.value = 'Posição removida.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Resumo por categoria</h2>
    </div>

    <div class="grelha grelha--categorias">
      <div v-for="tipo in ORDEM_TIPOS" :key="tipo" class="indicador">
        <span class="indicador__rotulo">{{ tipo }}</span>
        <span class="indicador__valor">{{ formatarDinheiro(totalPorTipo[tipo] ?? 0, sigla) }}</span>
      </div>
    </div>

    <div class="resumo-total">
      <span class="indicador__rotulo">Total geral</span>
      <span class="resumo-total__valor">{{ formatarDinheiro(totalGeral, sigla) }}</span>
    </div>
  </section>

  <section class="cartao">
    <div v-for="tipo in ORDEM_TIPOS" :key="tipo" class="grupo-contas">
      <h2>{{ TITULOS_TIPO[tipo] }}</h2>

      <ul v-if="contasPorTipo[tipo]?.length" class="lista">
        <li v-for="conta in contasPorTipo[tipo]" :key="conta.id_conta" class="item">
          <span class="item__principal">
            <span>{{ conta.nome }}</span>
            <small>
              {{ conta.iban_id }} · {{ conta.moeda }}
              <template v-if="conta.tipo_de_conta === 'Poupança' && conta.id_conta_mae">
                · ligada a {{ nomeDaConta(conta.id_conta_mae) }}
              </template>
            </small>
          </span>
          <span class="item__valor">{{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}</span>
          <div class="acoes">
            <NuxtLink class="btn btn--pequeno" :to="`/contas/inserir?id=${conta.id_conta}`">
              Editar
            </NuxtLink>
            <button class="btn btn--pequeno" @click="alternarExtrato(conta.id_conta)">
              {{ extratoAberto === conta.id_conta ? 'Fechar' : 'Extrato' }}
            </button>
            <button class="btn btn--pequeno btn--perigo" @click="apagar(conta)">Apagar</button>
          </div>

          <div v-if="extratoAberto === conta.id_conta" class="extrato">
            <ul v-if="movimentosPorConta[conta.id_conta]?.length" class="lista">
              <li v-for="mov in movimentosPorConta[conta.id_conta]" :key="mov.id" class="item">
                <span class="item__principal">
                  <span>{{ mov.descricao }}</span>
                  <small>{{ mov.categoria }} · {{ nomeDoMes(mov.mes_ano) }}</small>
                </span>
                <span
                  class="item__valor"
                  :class="mov.valor >= 0 ? 'item__valor--credito' : 'item__valor--debito'"
                >
                  {{ formatarDinheiro(mov.valor, mov.sigla) }}
                </span>
              </li>
            </ul>
            <p v-else class="vazio">Sem movimentos nesta conta.</p>
          </div>
        </li>
      </ul>
      <p v-else class="vazio">Sem contas deste tipo.</p>
    </div>
  </section>

  <section v-if="contasInvestimento.length" class="cartao">
    <div class="cartao__topo">
      <h2>Investimentos</h2>
      <span class="badge badge--ativo">corretora</span>
    </div>

    <div v-for="conta in contasInvestimento" :key="conta.id_conta" style="margin-bottom: 1.25rem">
      <div class="cartao__topo" style="margin-bottom: 0.5rem">
        <h3 style="margin: 0">{{ conta.nome }}</h3>
        <NuxtLink
          class="btn btn--pequeno btn--primario"
          :to="`/contas/posicao-inserir?id_conta=${conta.id_conta}`"
        >
          Adicionar posição
        </NuxtLink>
      </div>

      <ul v-if="posicoesPorConta[conta.id_conta]?.length" class="lista">
        <li
          v-for="posicao in posicoesPorConta[conta.id_conta]"
          :key="posicao.id_posicao"
          class="item"
        >
          <span class="item__principal">
            <span>
              {{ posicao.ticker }}
              <span class="badge">{{ posicao.tipo }}</span>
            </span>
            <small>
              {{ posicao.quantidade }} un ·
              {{ formatarDinheiro(posicao.preco_compra, posicao.sigla_da_moeda) }} →
              {{ formatarDinheiro(posicao.preco_atual, posicao.sigla_da_moeda) }}
            </small>
          </span>
          <span
            class="item__valor"
            :class="ganhoPosicao(posicao) >= 0 ? 'item__valor--credito' : 'item__valor--debito'"
          >
            {{ formatarDinheiro(ganhoPosicao(posicao), posicao.sigla_da_moeda) }}
            ({{ formatarNumero(variacaoPosicao(posicao), 1) }}%)
          </span>
          <div class="acoes">
            <NuxtLink
              class="btn btn--pequeno"
              :to="`/contas/posicao-inserir?id=${posicao.id_posicao}`"
            >
              Editar
            </NuxtLink>
            <button class="btn btn--pequeno btn--perigo" @click="apagarPosicao(posicao)">
              Remover
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="vazio">Sem posições nesta conta.</p>

      <p v-if="posicoesPorConta[conta.id_conta]?.length" class="fraco">
        Investido {{ formatarDinheiro(resumo(conta.id_conta).investido, conta.sigla_da_moeda) }} ·
        Atual {{ formatarDinheiro(resumo(conta.id_conta).atual, conta.sigla_da_moeda) }} ·
        Ganho
        <strong
          :class="resumo(conta.id_conta).ganho >= 0 ? 'item__valor--credito' : 'item__valor--debito'"
        >
          {{ formatarDinheiro(resumo(conta.id_conta).ganho, conta.sigla_da_moeda) }}
        </strong>
      </p>
    </div>
  </section>
</template>
