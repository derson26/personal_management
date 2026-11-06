<script setup lang="ts">
import type { Conta, PercentagensPlano, Plano } from '~/types/dominio'

const { t } = useI18n()

const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos } = useDados<Plano>('planos')
const { data: listaContas } = useDados<Conta>('contas')
const { data: listaPercentagens, refresh: refreshPercentagens } = useDados<PercentagensPlano>(
  'percentagens-plano',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const mesAlvo = ref('')

/** Seleciona por omissão o plano ativo (não se reforça o anterior nem o arquivado). */
watch(
  listaPlanos,
  (atual) => {
    const lista = atual ?? []
    const ativo = lista.find((plano) => plano.estado === 'Ativo')
    if (!mesAlvo.value && ativo) mesAlvo.value = ativo.mes_ano
  },
  { immediate: true },
)

const percentagemAtual = computed(() =>
  (listaPercentagens.value ?? []).find((linha) => linha.mes_ano === mesAlvo.value) ?? null,
)

// Os reforços acumulam: o formulário pede o valor a ACRESCENTAR a cada
// categoria (o reforço nunca baixa; o servidor também o exige).
// A Poupança não é reforçada: o campo aparece desativado e guarda sempre 0.
const form = reactive({
  necessidade: 0,
  lazer: 0,
})

/** Reforços já feitos no plano selecionado (em cêntimos). */
const reforcoAtual = computed(() => ({
  necessidade: percentagemAtual.value?.reforco_necessidade ?? 0,
  lazer: percentagemAtual.value?.reforco_lazer ?? 0,
}))

/** Ao mudar de plano, começa sem valores a acrescentar. */
watch(mesAlvo, () => {
  form.necessidade = 0
  form.lazer = 0
})

const adicionar = computed(() => ({
  necessidade: Math.max(0, paraCentimos(form.necessidade)),
  lazer: Math.max(0, paraCentimos(form.lazer)),
}))

const planoAtivo = computed(
  () => (listaPlanos.value ?? []).find((plano) => plano.estado === 'Ativo') ?? null,
)
const sigla = computed(() => planoAtivo.value?.sigla_da_moeda ?? MOEDA_PADRAO)

/** Soma dos saldos das contas à Ordem, na moeda do plano ativo (em cêntimos). */
const somaOrdem = computed(() =>
  (listaContas.value ?? [])
    .filter((conta) => conta.tipo_de_conta === 'Ordem' && conta.sigla_da_moeda === sigla.value)
    .reduce((soma, conta) => soma + conta.valor, 0),
)

/** Total dos reforços depois deste (os já feitos + o que se acrescenta), em cêntimos. */
const reforcoTotal = computed(
  () =>
    reforcoAtual.value.necessidade +
    adicionar.value.necessidade +
    reforcoAtual.value.lazer +
    adicionar.value.lazer,
)

/** Disponível para reforço = saldo das contas à Ordem - reforços (feitos + novos). */
const disponivel = computed(() => somaOrdem.value - reforcoTotal.value)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!mesAlvo.value) {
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
  if (adicionar.value.necessidade + adicionar.value.lazer <= 0) {
    erro.value = t('planos.erroReforcoVazio')
    return
  }

  if (disponivel.value < 0) {
    erro.value = t('planos.erroExcede')
    return
  }

  const corpo = {
    reforco_necessidade: reforcoAtual.value.necessidade + adicionar.value.necessidade,
    reforco_lazer: reforcoAtual.value.lazer + adicionar.value.lazer,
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
        <select id="reforcar-plano" v-model="mesAlvo">
          <option
            v-for="plano in listaPlanos"
            :key="plano.mes_ano"
            :value="plano.mes_ano"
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
          <div class="campo">
            <label for="reforco-necessidade">{{ t('planos.reforcoNecessidades') }}</label>
            <input
              id="reforco-necessidade"
              v-model.number="form.necessidade"
              type="number"
              step="0.01"
              min="0"
            />
            <small class="fraco" data-testid="reforco-total-necessidade">
              {{
                t('planos.reforcoAtualENovo', {
                  atual: formatarDinheiro(reforcoAtual.necessidade, sigla),
                  novo: formatarDinheiro(reforcoAtual.necessidade + adicionar.necessidade, sigla),
                })
              }}
            </small>
          </div>
          <div class="campo">
            <label for="reforco-lazer">{{ t('planos.reforcoLazer') }}</label>
            <input id="reforco-lazer" v-model.number="form.lazer" type="number" step="0.01" min="0" />
            <small class="fraco" data-testid="reforco-total-lazer">
              {{
                t('planos.reforcoAtualENovo', {
                  atual: formatarDinheiro(reforcoAtual.lazer, sigla),
                  novo: formatarDinheiro(reforcoAtual.lazer + adicionar.lazer, sigla),
                })
              }}
            </small>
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
        <NuxtLink :to="`/planos/inserir?mes=${mesAlvo}`">{{ t('planos.definePercentagens') }}</NuxtLink> {{ t('comum.primeiro') }}.
      </p>

      <p v-if="disponivel < 0" class="aviso aviso--erro">
        {{ t('planos.excedeDisponivel', { valor: formatarDinheiro(-disponivel, sigla) }) }}
      </p>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || !percentagemAtual || disponivel < 0"
        >
          {{ aProcessar ? t('comum.aGuardar') : t('planos.guardarReforcos') }}
        </button>
        <NuxtLink class="btn" to="/planos">{{ t('planos.verPlanos') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
