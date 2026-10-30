<script setup lang="ts">
import type { Conta, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'

const { t } = useI18n()

const rendimentos = useRecursos<Rendimento>('rendimentos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')

const filtroMes = ref('')
const filtroConta = ref('')
const filtroTipo = ref('')

const { data: lista, refresh, pending } = useDados<Rendimento>('rendimentos', {
  mes_ano: filtroMes,
  id_conta: filtroConta,
  tipo_de_rendimento: filtroTipo,
})

const erro = ref('')
const sucesso = ref('')

const nomeDaConta = computed(() => {
  const mapa = new Map((contas.value ?? []).map((conta) => [conta.id_conta, conta.nome]))
  return (id: number) => mapa.get(id) ?? '—'
})

const total = computed(() => (lista.value ?? []).reduce((soma, item) => soma + item.valor, 0))
const sigla = computed(() => contas.value?.[0]?.sigla_da_moeda ?? MOEDA_PADRAO)

/** Últimas percentagens registadas por mês. */
const percentagensPorMes = computed(() => {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of listaPercentagens.value ?? []) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
})

/** Subdivisão do salário segundo a estratégia (percentagens) do mês. */
const subdivisoes = computed(() => {
  const mapa: Record<
    number,
    { rotulo: string; classe: string; percentagem: number; valor: number }[]
  > = {}
  for (const rendimento of lista.value ?? []) {
    if (rendimento.tipo_de_rendimento !== 'Salario') continue
    const perc = percentagensPorMes.value[rendimento.mes_ano]
    if (!perc) continue
    mapa[rendimento.id_rendimento] = [
      {
        rotulo: t('comum.necessidades'),
        classe: 'badge--necessidade',
        percentagem: perc.percentagem_necessidade,
        valor: Math.round(rendimento.valor * perc.percentagem_necessidade),
      },
      {
        rotulo: t('comum.lazer'),
        classe: 'badge--lazer',
        percentagem: perc.percentagem_lazer,
        valor: Math.round(rendimento.valor * perc.percentagem_lazer),
      },
      {
        rotulo: t('comum.poupanca'),
        classe: 'badge--poupanca',
        percentagem: perc.percentagem_poupanca,
        valor: Math.round(rendimento.valor * perc.percentagem_poupanca),
      },
    ]
  }
  return mapa
})

/** Rendimentos protegidos (têm um débito posterior no mesmo plano/mês). */
const rendimentosProtegidos = computed(() => {
  const movimentos = listaMovimentos.value ?? []
  // Agrupa por plano (mês = `data` YYYY-MM), independentemente da conta bancária.
  const porMes: Record<string, Movimento[]> = {}
  for (const mov of movimentos) {
    const mes = mov.data.slice(0, 7)
    porMes[mes] = [...(porMes[mes] ?? []), mov]
  }

  const protegidos = new Set<number>()
  for (const mes of Object.keys(porMes)) {
    // Ordena pela ordem de inserção (id = ordem do timestamp `criado_em`).
    const movs = porMes[mes].sort((a, b) => a.id_movimento - b.id_movimento)
    for (let i = 0; i < movs.length; i++) {
      if (movs[i].valor <= 0) continue
      for (let j = i + 1; j < movs.length; j++) {
        if (movs[j].valor < 0) {
          protegidos.add(movs[i].id_movimento)
          break
        }
      }
    }
  }

  const mapa: Record<number, boolean> = {}
  for (const mov of movimentos) {
    if (mov.origem === 'Rendimento' && mov.origem_id !== null && protegidos.has(mov.id_movimento)) {
      mapa[mov.origem_id] = true
    }
  }
  return mapa
})

function ehProtegido(rendimento: Rendimento): boolean {
  return rendimentosProtegidos.value[rendimento.id_rendimento] === true
}

async function apagar(rendimento: Rendimento) {
  if (ehProtegido(rendimento)) return
  if (!(await confirmar(t('rendimentos.confirmarApagar', { descricao: rendimento.descricao })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await rendimentos.remover(rendimento.id_rendimento)
    await refresh()
    sucesso.value = t('rendimentos.apagado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('rendimentos.registados') }}</h2>
      <span class="item__valor item__valor--credito">
        {{ t('comum.total') }}: {{ formatarDinheiro(total, sigla) }}
      </span>
    </div>

    <div class="linha">
      <div class="campo">
        <label for="filtro-rend-mes">{{ t('rendimentos.filtrarMes') }}</label>
        <select id="filtro-rend-mes" v-model="filtroMes">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="plano in planos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }}
          </option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-rend-conta">{{ t('rendimentos.filtrarConta') }}</label>
        <select id="filtro-rend-conta" v-model="filtroConta">
          <option value="">{{ t('comum.todas') }}</option>
          <optgroup
            v-for="grupo in agruparContasPorTipo(contas)"
            :key="grupo.tipo"
            :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
          >
            <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }}
            </option>
          </optgroup>
        </select>
      </div>
    </div>

    <div class="campo">
      <label for="filtro-rend-tipo">{{ t('rendimentos.filtrarTipo') }}</label>
      <select id="filtro-rend-tipo" v-model="filtroTipo">
        <option value="">{{ t('comum.todos') }}</option>
        <option v-for="tipo in TIPOS_DE_RENDIMENTO" :key="tipo" :value="tipo">{{ tipo }}</option>
      </select>
    </div>

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="lista?.length" class="lista">
      <li v-for="rendimento in lista" :key="rendimento.id_rendimento" class="item">
        <span class="item__principal">
          <span>{{ rendimento.descricao }}</span>
          <small>
            {{ rendimento.tipo_de_rendimento }} · {{ nomeDoMes(rendimento.mes_ano) }} ·
            {{ nomeDaConta(rendimento.id_conta) }}
          </small>
        </span>
        <span class="item__valor item__valor--credito">
          {{ formatarDinheiro(rendimento.valor, rendimento.sigla_da_moeda) }}
        </span>
        <div class="acoes">
          <NuxtLink
            class="btn btn--pequeno"
            :to="`/rendimentos/inserir?id=${rendimento.id_rendimento}${ehProtegido(rendimento) ? `&min=${rendimento.valor}` : ''}`"
          >
            {{ t('comum.editar') }}
          </NuxtLink>
          <button
            class="btn btn--pequeno btn--perigo"
            :disabled="ehProtegido(rendimento)"
            :title="ehProtegido(rendimento) ? t('rendimentos.protegido') : ''"
            @click="apagar(rendimento)"
          >
            {{ t('comum.apagar') }}
          </button>
        </div>

        <div v-if="subdivisoes[rendimento.id_rendimento]" class="subdivisao">
          <span
            v-for="c in subdivisoes[rendimento.id_rendimento]"
            :key="c.rotulo"
            class="subdivisao__item"
          >
            <span class="badge" :class="c.classe">{{ c.rotulo }}</span>
            <span class="subdivisao__meta">{{ formatarPercentagem(c.percentagem) }}</span>
            <span class="subdivisao__valor">
              {{ formatarDinheiro(c.valor, rendimento.sigla_da_moeda) }}
            </span>
          </span>
        </div>
      </li>
    </ul>

    <p v-else class="vazio">
      {{ t('rendimentos.semRendimentos') }}
      <NuxtLink to="/rendimentos/inserir">{{ t('rendimentos.inserirRendimento') }}</NuxtLink>.
    </p>
  </section>
</template>
