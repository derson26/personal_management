<script setup lang="ts">
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { calcularPlanos, transferenciasPoupancaPorMes } from '~/utils/plano'

const { t } = useI18n()

const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos } = useDados<Plano>('planos')
const { data: listaContas } = useDados<Conta>('contas')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')
const { data: listaGastos } = useDados<Gasto>('gastos')
const { data: listaRendimentos } = useDados<Rendimento>('rendimentos')
const { data: listaPercentagens, refresh: refreshPercentagens } = useDados<PercentagensPlano>(
  'percentagens-plano',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

/** Plano a reforçar («MM-AAAA|SIGLA»: há um plano por mês e por moeda). */
const route = useRoute()
const planoAlvo = ref(typeof route.query.plano === 'string' ? route.query.plano : '')
const { sigla: siglaAtiva } = useMoedaAtiva()

/** Seleciona por omissão o plano ativo da moeda escolhida (não se reforça o anterior nem o arquivado). */
watch(
  [listaPlanos, siglaAtiva],
  ([atual]) => {
    const lista = atual ?? []
    const ativo =
      lista.find((plano) => plano.estado === 'Ativo' && plano.sigla_da_moeda === siglaAtiva.value) ??
      lista.find((plano) => plano.estado === 'Ativo')
    if (!planoAlvo.value && ativo) planoAlvo.value = ativo.id_plano
  },
  { immediate: true },
)

const planoEscolhido = computed(() => (listaPlanos.value ?? []).find((p) => p.id_plano === planoAlvo.value) ?? null)

const percentagemAtual = computed(
  () =>
    (listaPercentagens.value ?? []).find(
      (linha) => `${linha.mes_ano}|${linha.sigla_da_moeda}` === planoAlvo.value,
    ) ?? null,
)

// Por omissão os reforços acumulam: o campo pede o valor a ACRESCENTAR.
// Com "Editar reforço", o campo passa a ter o NOVO valor do reforço (pode ser
// menor), desde que a categoria não fique com o total negativo — o servidor
// também o exige (app/db/regras-plano.ts).
// A Poupança não é reforçada: o campo aparece desativado e guarda sempre 0.
type Categoria = 'necessidade' | 'lazer'
type Modo = 'acrescentar' | 'editar'

const form = reactive({
  necessidade: 0,
  lazer: 0,
})
const modo = reactive<Record<Categoria, Modo>>({ necessidade: 'acrescentar', lazer: 'acrescentar' })

/** Reforços já feitos no plano selecionado (em cêntimos). */
const reforcoAtual = computed(() => ({
  necessidade: percentagemAtual.value?.reforco_necessidade ?? 0,
  lazer: percentagemAtual.value?.reforco_lazer ?? 0,
}))

/** Ao mudar de plano, começa sem valores a acrescentar. */
watch(planoAlvo, () => {
  form.necessidade = 0
  form.lazer = 0
  modo.necessidade = 'acrescentar'
  modo.lazer = 'acrescentar'
})

/** "Editar reforço": o campo passa a ter o reforço atual, para o alterar. "Cancelar": volta a acrescentar. */
function alternarEdicao(categoria: Categoria) {
  if (modo[categoria] === 'acrescentar') {
    modo[categoria] = 'editar'
    form[categoria] = euroDeCentimos(reforcoAtual.value[categoria])
  } else {
    modo[categoria] = 'acrescentar'
    form[categoria] = 0
  }
}

/** Reforço de cada categoria depois de guardar (em cêntimos). */
const novoReforco = computed<Record<Categoria, number>>(() => {
  const valor = (categoria: Categoria) => Math.max(0, paraCentimos(form[categoria]))
  return {
    necessidade:
      modo.necessidade === 'editar' ? valor('necessidade') : reforcoAtual.value.necessidade + valor('necessidade'),
    lazer: modo.lazer === 'editar' ? valor('lazer') : reforcoAtual.value.lazer + valor('lazer'),
  }
})

/** Total (restante) atual de cada categoria do plano: orçado − gastos. */
const totalCategoria = computed<Record<Categoria, number>>(() => {
  const resumo = calcularPlanos(
    listaPlanos.value ?? [],
    listaPercentagens.value ?? [],
    listaRendimentos.value ?? [],
    listaGastos.value ?? [],
    transferenciasPoupancaPorMes(listaMovimentos.value ?? [], listaContas.value ?? []),
  )[planoAlvo.value]
  const restante = (tipo: string) => resumo?.categorias.find((c) => c.tipo === tipo)?.restante ?? 0
  return { necessidade: restante('Necessidade'), lazer: restante('Lazer') }
})

/** Menor reforço possível sem deixar a categoria com o total negativo. */
const minimo = computed<Record<Categoria, number>>(() => ({
  necessidade: Math.max(0, reforcoAtual.value.necessidade - Math.max(0, totalCategoria.value.necessidade)),
  lazer: Math.max(0, reforcoAtual.value.lazer - Math.max(0, totalCategoria.value.lazer)),
}))

/** A edição de uma categoria baixa o reforço para menos do que o mínimo? */
const abaixoDoMinimo = computed<Record<Categoria, boolean>>(() => ({
  necessidade:
    modo.necessidade === 'editar' &&
    novoReforco.value.necessidade < reforcoAtual.value.necessidade &&
    novoReforco.value.necessidade < minimo.value.necessidade,
  lazer:
    modo.lazer === 'editar' &&
    novoReforco.value.lazer < reforcoAtual.value.lazer &&
    novoReforco.value.lazer < minimo.value.lazer,
}))

const sigla = computed(() => planoEscolhido.value?.sigla_da_moeda ?? MOEDA_PADRAO)

/** Soma dos saldos das contas à Ordem e carteiras físicas, na moeda do plano ativo (em cêntimos). */
const somaOrdem = computed(() =>
  (listaContas.value ?? [])
    .filter((conta) => ehContaCorrente(conta) && conta.sigla_da_moeda === sigla.value)
    .reduce((soma, conta) => soma + conta.valor, 0),
)

/** Total dos reforços depois de guardar, em cêntimos. */
const reforcoTotal = computed(() => novoReforco.value.necessidade + novoReforco.value.lazer)

/** Disponível para reforço = saldo das contas à Ordem e carteiras - reforços (depois de guardar). */
const disponivel = computed(() => somaOrdem.value - reforcoTotal.value)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!planoAlvo.value) {
    erro.value = t('planos.erroEscolherPlano')
    return
  }

  const atual = percentagemAtual.value
  if (!atual) {
    erro.value = t('planos.semPercentagensDefinidas')
    return
  }

  if (paraCentimos(form.necessidade) < 0 || paraCentimos(form.lazer) < 0) {
    erro.value = t('planos.erroReforcoNegativo')
    return
  }
  if (
    novoReforco.value.necessidade === reforcoAtual.value.necessidade &&
    novoReforco.value.lazer === reforcoAtual.value.lazer
  ) {
    erro.value = t('planos.erroReforcoVazio')
    return
  }
  for (const categoria of ['necessidade', 'lazer'] as const) {
    if (abaixoDoMinimo.value[categoria]) {
      erro.value = t('planos.erroReforcoMinimo', {
        categoria: t(categoria === 'necessidade' ? 'comum.necessidades' : 'comum.lazer'),
        valor: formatarDinheiro(minimo.value[categoria], sigla.value),
      })
      return
    }
  }

  if (disponivel.value < 0) {
    erro.value = t('planos.erroExcede')
    return
  }

  const corpo = {
    reforco_necessidade: novoReforco.value.necessidade,
    reforco_lazer: novoReforco.value.lazer,
    reforco_poupanca: 0,
  }

  aProcessar.value = true
  try {
    await percentagens.atualizar(atual.id_percentagem_plano, corpo)
    await refreshPercentagens()
    sucesso.value = t('planos.reforcosGuardados')
    await navigateTo('/planos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ t('planos.reforcarTitulo') }}</h2>
    <p class="fraco">
      {{ t('planos.reforcarDescricao') }}
    </p>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="!listaPlanos?.length" class="aviso aviso--info">
      {{ t('planos.semPlanosReforcar') }}
      <NuxtLink to="/planos/inserir">{{ t('planos.criaPrimeiro') }}</NuxtLink>.
    </p>

    <form v-else @submit.prevent="guardar">
      <div class="campo">
        <label for="reforcar-plano">{{ t('comum.plano') }}</label>
        <select id="reforcar-plano" v-model="planoAlvo">
          <option
            v-for="plano in listaPlanos"
            :key="plano.id_plano"
            :value="plano.id_plano"
            :disabled="plano.estado !== 'Ativo'"
          >
            {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }})
            {{ plano.estado !== 'Ativo' ? `— ${plano.estado}` : '' }}
          </option>
        </select>
        <small class="fraco" :style="disponivel < 0 ? 'color: var(--erro); font-weight: 600;' : ''">
          {{ t('planos.disponivelReforco', { valor: formatarDinheiro(disponivel, sigla) }) }}
        </small>
      </div>

      <template v-if="percentagemAtual">
        <div class="linha">
          <div v-for="categoria in (['necessidade', 'lazer'] as const)" :key="categoria" class="campo">
            <label :for="`reforco-${categoria}`">
              {{
                modo[categoria] === 'editar'
                  ? t(categoria === 'necessidade' ? 'planos.novoReforcoNecessidades' : 'planos.novoReforcoLazer')
                  : t(categoria === 'necessidade' ? 'planos.reforcoNecessidades' : 'planos.reforcoLazer')
              }}
            </label>
            <input
              :id="`reforco-${categoria}`"
              v-model.number="form[categoria]"
              type="number"
              step="0.01"
              min="0"
            />
            <small class="fraco" :data-testid="`reforco-total-${categoria}`">
              {{
                t('planos.reforcoAtualENovo', {
                  atual: formatarDinheiro(reforcoAtual[categoria], sigla),
                  novo: formatarDinheiro(novoReforco[categoria], sigla),
                })
              }}
            </small>
            <small
              v-if="modo[categoria] === 'editar'"
              class="fraco"
              :data-testid="`reforco-minimo-${categoria}`"
              :style="abaixoDoMinimo[categoria] ? 'color: var(--erro); font-weight: 600;' : ''"
            >
              {{ t('planos.reforcoMinimo', { valor: formatarDinheiro(minimo[categoria], sigla) }) }}
            </small>
            <div>
              <button
                class="btn btn--pequeno"
                type="button"
                :data-testid="`reforco-editar-${categoria}`"
                :disabled="modo[categoria] === 'acrescentar' && reforcoAtual[categoria] === 0"
                @click="alternarEdicao(categoria)"
              >
                {{ modo[categoria] === 'editar' ? t('planos.cancelarEdicaoReforco') : t('planos.editarReforco') }}
              </button>
            </div>
          </div>
        </div>

        <div class="campo">
          <label for="reforco-poupanca">{{ t('planos.reforcoPoupanca') }}</label>
          <input id="reforco-poupanca" :value="0" type="number" disabled />
          <small class="fraco">{{ t('planos.reforcoPoupancaDesativado') }}</small>
        </div>
      </template>
      <p v-else class="aviso aviso--erro">
        {{ t('planos.semPercentagensDefinidas') }}
        <NuxtLink :to="`/planos/inserir?plano=${encodeURIComponent(planoAlvo)}`">{{ t('planos.definePercentagens') }}</NuxtLink> {{ t('comum.primeiro') }}.
      </p>

      <p v-if="disponivel < 0" class="aviso aviso--erro">
        {{ t('planos.excedeDisponivel', { valor: formatarDinheiro(-disponivel, sigla) }) }}
      </p>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || !percentagemAtual || disponivel < 0 || abaixoDoMinimo.necessidade || abaixoDoMinimo.lazer"
        >
          {{ aProcessar ? t('comum.aGuardar') : t('planos.guardarReforcos') }}
        </button>
        <NuxtLink class="btn" to="/planos">{{ t('planos.verPlanos') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
