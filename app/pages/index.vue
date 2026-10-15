<script setup lang="ts">
import type { Painel, PosicaoInvestimento } from '~/types/dominio'

useHead({ title: 'Painel — Personal Management' })

const { data: painel, error: erroPainel } = await useFetch<Painel>('/api/painel')
const { data: posicoes } = await useFetch<PosicaoInvestimento[]>('/api/recursos/posicoes-investimento')

const moedaAtiva = computed(() => painel.value?.plano?.sigla_da_moeda ?? MOEDA_PADRAO)
const sobra = computed(() => (painel.value?.rendimentos ?? 0) - (painel.value?.gastos ?? 0))

const resumoInvestimentos = computed(() => {
  const lista = posicoes.value ?? []
  const investido = lista.reduce((soma, posicao) => soma + valorInvestidoPosicao(posicao), 0)
  const atual = lista.reduce((soma, posicao) => soma + valorAtualPosicao(posicao), 0)
  const ganho = lista.reduce((soma, posicao) => soma + ganhoPosicao(posicao), 0)
  return { total: lista.length, investido, atual, ganho }
})

/** Saldo agrupado por moeda (não mistura EUR com USD). */
const saldosPorMoeda = computed(() => {
  const mapa: Record<string, number> = {}
  for (const conta of painel.value?.contas ?? []) {
    mapa[conta.sigla_da_moeda] = (mapa[conta.sigla_da_moeda] ?? 0) + conta.valor
  }
  return Object.entries(mapa)
    .map(([sigla, total]) => ({ sigla, total }))
    .sort((a, b) => b.total - a.total)
})

const gastoPorTipo = computed(() => {
  const mapa: Record<string, number> = {}
  for (const linha of painel.value?.porTipo ?? []) {
    mapa[linha.tipo_de_gasto] = linha.total
  }
  return mapa
})

/** Orçamento por categoria: percentagem do plano aplicada aos rendimentos vs gastos. */
const orcamento = computed(() => {
  const percentagens = painel.value?.percentagens
  const rendimentos = painel.value?.rendimentos ?? 0
  if (!percentagens) return []

  const linhas = [
    { tipo: 'Necessidade', rotulo: 'Necessidades', fracao: percentagens.percentagem_necessidade },
    { tipo: 'Lazer', rotulo: 'Lazer', fracao: percentagens.percentagem_lazer },
    { tipo: 'Poupanca', rotulo: 'Poupança', fracao: percentagens.percentagem_poupanca },
  ]

  return linhas.map((linha) => {
    const orcado = Math.round(rendimentos * linha.fracao)
    const usado = gastoPorTipo.value[linha.tipo] ?? 0
    const percentagemUsada = orcado > 0 ? Math.round((usado / orcado) * 1000) / 10 : 0
    const estado = orcado <= 0 ? 'sem' : percentagemUsada > 100 ? 'perigo' : percentagemUsada >= 90 ? 'aviso' : 'ok'
    return { ...linha, orcado, usado, percentagemUsada, estado }
  })
})

function progresso(desafio: { saldo_acumulado: number; objetivo_final: number }): number {
  if (!desafio.objetivo_final) return 0
  return Math.min(100, Math.round((desafio.saldo_acumulado / desafio.objetivo_final) * 100))
}
</script>

<template>
  <section>
    <h1>Painel</h1>
    <p class="fraco">
      Mês em análise:
      <strong>{{ painel?.plano ? nomeDoMes(painel.plano.mes_ano) : 'sem plano ativo' }}</strong>
    </p>

    <div class="acoes" style="margin-top: 0.5rem">
      <NuxtLink class="btn btn--pequeno btn--primario" to="/gastos/inserir">➕ Gasto</NuxtLink>
      <NuxtLink class="btn btn--pequeno" to="/rendimentos/inserir">➕ Rendimento</NuxtLink>
      <NuxtLink class="btn btn--pequeno" to="/planos/inserir">➕ Plano</NuxtLink>
    </div>
  </section>

  <p v-if="erroPainel" class="aviso aviso--erro">
    Não foi possível carregar o resumo. Confirma que a base de dados está inicializada
    (<code>npm run db:init</code>).
  </p>

  <section class="cartao">
    <div class="grelha">
      <div v-for="saldo in saldosPorMoeda" :key="saldo.sigla" class="indicador">
        <span class="indicador__rotulo">Saldo {{ saldo.sigla }}</span>
        <span class="indicador__valor">{{ formatarDinheiro(saldo.total, saldo.sigla) }}</span>
      </div>

      <div class="indicador">
        <span class="indicador__rotulo">Rendimentos do mês</span>
        <span class="indicador__valor indicador__valor--ok">
          {{ formatarDinheiro(painel?.rendimentos, moedaAtiva) }}
        </span>
      </div>

      <div class="indicador">
        <span class="indicador__rotulo">Gastos do mês</span>
        <span class="indicador__valor indicador__valor--erro">
          {{ formatarDinheiro(painel?.gastos, moedaAtiva) }}
        </span>
      </div>

      <div class="indicador">
        <span class="indicador__rotulo">Sobra</span>
        <span
          class="indicador__valor"
          :class="sobra >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'"
        >
          {{ formatarDinheiro(sobra, moedaAtiva) }}
        </span>
      </div>
    </div>
  </section>

  <section v-if="!painel?.plano" class="cartao">
    <h2>Ainda não há um plano ativo</h2>
    <p class="fraco">
      Cria o plano do mês (moeda e percentagens de lazer, poupança e necessidades) para começar a
      registar gastos e rendimentos.
    </p>
    <NuxtLink class="btn btn--primario" to="/planos/inserir">Criar plano</NuxtLink>
  </section>

  <section v-else class="cartao">
    <div class="cartao__topo">
      <h2>Plano de {{ nomeDoMes(painel.plano.mes_ano) }}</h2>
      <span class="badge badge--ativo">{{ painel.plano.estado }}</span>
    </div>

    <div v-if="painel.percentagens" class="grelha">
      <div class="indicador">
        <span class="indicador__rotulo">Necessidades</span>
        <span class="indicador__valor">
          {{ formatarPercentagem(painel.percentagens.percentagem_necessidade) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Lazer</span>
        <span class="indicador__valor">
          {{ formatarPercentagem(painel.percentagens.percentagem_lazer) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Poupança</span>
        <span class="indicador__valor">
          {{ formatarPercentagem(painel.percentagens.percentagem_poupanca) }}
        </span>
      </div>
    </div>
    <p v-else class="fraco">Este plano ainda não tem percentagens definidas.</p>

    <template v-if="painel.percentagens">
      <h3 style="margin-top: 1rem">Orçamento do mês</h3>
      <p v-if="!painel.rendimentos" class="fraco">
        Sem rendimentos no mês para orçamentar — adiciona um rendimento para veres o progresso.
      </p>
      <ul v-else class="lista">
        <li v-for="linha in orcamento" :key="linha.tipo" class="item">
          <span class="item__principal" style="flex: 1 1 14rem">
            <span class="badge" :class="CLASSE_TIPO_GASTO[linha.tipo]">{{ linha.rotulo }}</span>
            <small>
              Usado {{ formatarDinheiro(linha.usado, moedaAtiva) }} de
              {{ formatarDinheiro(linha.orcado, moedaAtiva) }}
            </small>
            <span class="progresso" style="margin-top: 0.4rem">
              <span
                class="progresso__bar"
                :class="`progresso__bar--${linha.estado}`"
                :style="{ width: `${Math.min(100, linha.percentagemUsada)}%` }"
              />
            </span>
          </span>
          <span
            class="item__valor"
            :class="
              linha.estado === 'perigo'
                ? 'indicador__valor--erro'
                : linha.estado === 'aviso'
                  ? 'indicador__valor--aviso'
                  : 'indicador__valor--ok'
            "
          >
            {{ linha.percentagemUsada }}%
          </span>
        </li>
      </ul>
    </template>
  </section>

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Contas</h2>
      <NuxtLink class="btn btn--pequeno" to="/contas">Gerir contas</NuxtLink>
    </div>
    <ul v-if="painel?.contas.length" class="lista">
      <li v-for="conta in painel.contas" :key="conta.id_conta" class="item">
        <span class="item__principal">
          <span>{{ conta.nome }}</span>
          <small>{{ conta.tipo_de_conta }} · {{ conta.iban_id }}</small>
        </span>
        <span class="item__valor">{{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}</span>
      </li>
    </ul>
    <p v-else class="vazio">Ainda não há contas. Cria a primeira em “Contas”.</p>
  </section>

  <section v-if="resumoInvestimentos.total" class="cartao">
    <div class="cartao__topo">
      <h2>Investimentos</h2>
      <NuxtLink class="btn btn--pequeno" to="/contas">Gerir posições</NuxtLink>
    </div>
    <div class="grelha">
      <div class="indicador">
        <span class="indicador__rotulo">Valor atual</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(resumoInvestimentos.atual, moedaAtiva) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Investido</span>
        <span class="indicador__valor">
          {{ formatarDinheiro(resumoInvestimentos.investido, moedaAtiva) }}
        </span>
      </div>
      <div class="indicador">
        <span class="indicador__rotulo">Ganho/perda</span>
        <span
          class="indicador__valor"
          :class="resumoInvestimentos.ganho >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'"
        >
          {{ formatarDinheiro(resumoInvestimentos.ganho, moedaAtiva) }}
        </span>
      </div>
    </div>
  </section>

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Desafios</h2>
      <NuxtLink class="btn btn--pequeno" to="/desafios">Gerir desafios</NuxtLink>
    </div>
    <ul v-if="painel?.desafios.length" class="lista">
      <li v-for="desafio in painel.desafios" :key="desafio.id_desafio" class="item">
        <span class="item__principal" style="flex: 1">
          <span>
            Objetivo {{ formatarDinheiro(desafio.objetivo_final, moedaAtiva) }} ·
            {{ progresso(desafio) }}%
          </span>
          <span class="progresso" style="margin-top: 0.35rem">
            <span :style="{ width: `${progresso(desafio)}%` }" />
          </span>
        </span>
        <span class="item__valor">
          {{ formatarDinheiro(desafio.saldo_acumulado, moedaAtiva) }}
        </span>
      </li>
    </ul>
    <p v-else class="vazio">Sem desafios financeiros definidos.</p>
  </section>

  <section class="cartao">
    <h2>Últimos movimentos do mês</h2>
    <h3>Gastos</h3>
    <ul v-if="painel?.gastosDoMes.length" class="lista">
      <li v-for="gasto in painel.gastosDoMes" :key="gasto.id_gasto" class="item">
        <span class="item__principal">
          <span>{{ gasto.descricao }}</span>
          <small>{{ gasto.subtipo }} · {{ gasto.conta_nome ?? 'conta' }}</small>
        </span>
        <span class="item__valor item__valor--debito">
          {{ formatarDinheiro(gasto.valor, gasto.sigla_da_moeda) }}
        </span>
      </li>
    </ul>
    <p v-else class="vazio">Sem gastos neste mês.</p>

    <h3 style="margin-top: 1rem">Rendimentos</h3>
    <ul v-if="painel?.rendimentosDoMes.length" class="lista">
      <li v-for="rendimento in painel.rendimentosDoMes" :key="rendimento.id_rendimento" class="item">
        <span class="item__principal">
          <span>{{ rendimento.descricao }}</span>
          <small>{{ rendimento.tipo_de_rendimento }} · {{ rendimento.conta_nome ?? 'conta' }}</small>
        </span>
        <span class="item__valor item__valor--credito">
          {{ formatarDinheiro(rendimento.valor, rendimento.sigla_da_moeda) }}
        </span>
      </li>
    </ul>
    <p v-else class="vazio">Sem rendimentos neste mês.</p>
  </section>
</template>
