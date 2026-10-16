<script setup lang="ts">
import type { PercentagensPlano, Plano } from '~/types/dominio'

const planos = useRecursos<Plano>('planos')
const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: listaPercentagens } = await useFetch<PercentagensPlano[]>(
  '/api/recursos/percentagens-plano',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const origem = ref('')
const novoMes = ref('')

const percentagensPorMes = computed(() => {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of listaPercentagens.value ?? []) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
})

/** Seleciona por omissão o plano mais recente e sugere o mês seguinte. */
watch(
  listaPlanos,
  (atual) => {
    const lista = atual ?? []
    if (!lista.length) return
    if (!origem.value) origem.value = lista[0].mes_ano
    if (!novoMes.value) novoMes.value = mesAnoParaInput(proximoMesAno(lista[0].mes_ano))
  },
  { immediate: true },
)

const planoOrigem = computed(() =>
  (listaPlanos.value ?? []).find((plano) => plano.mes_ano === origem.value) ?? null,
)

const percentagensOrigem = computed(() => percentagensPorMes.value[origem.value] ?? null)

const mesAlvo = computed(() => (novoMes.value ? nomeDoMes(inputParaMesAno(novoMes.value)) : ''))

async function reforcar() {
  erro.value = ''
  sucesso.value = ''

  if (!origem.value) {
    erro.value = 'Escolhe o plano de origem.'
    return
  }
  if (!novoMes.value) {
    erro.value = 'Escolhe o novo mês.'
    return
  }

  const mesAno = inputParaMesAno(novoMes.value)
  if (mesAno === origem.value) {
    erro.value = 'Escolhe um mês diferente do plano de origem.'
    return
  }
  if ((listaPlanos.value ?? []).some((plano) => plano.mes_ano === mesAno)) {
    erro.value = `Já existe um plano para ${nomeDoMes(mesAno)}.`
    return
  }

  const maisRecente = (listaPlanos.value ?? [])[0]?.mes_ano
  if (maisRecente && indiceMesAno(mesAno) <= indiceMesAno(maisRecente)) {
    erro.value = `Escolhe um mês posterior ao plano ativo (${nomeDoMes(maisRecente)}).`
    return
  }

  const plano = planoOrigem.value
  const perc = percentagensOrigem.value
  if (!plano) {
    erro.value = 'Plano de origem não encontrado.'
    return
  }

  aProcessar.value = true
  try {
    await planos.criar({
      mes_ano: mesAno,
      moeda: plano.moeda,
      sigla_da_moeda: plano.sigla_da_moeda,
    })

    if (perc) {
      await percentagens.criar({
        mes_ano: mesAno,
        percentagem_necessidade: percentagemDeDecimal(perc.percentagem_necessidade),
        percentagem_lazer: percentagemDeDecimal(perc.percentagem_lazer),
        percentagem_poupanca: percentagemDeDecimal(perc.percentagem_poupanca),
      })
    }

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
    <h2>Reforçar plano</h2>
    <p class="fraco">
      Cria um plano para outro mês a partir de um plano existente, copiando a moeda e as
      percentagens.
    </p>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="!listaPlanos?.length" class="aviso aviso--info">
      Ainda não há planos para reforçar.
      <NuxtLink to="/planos/inserir">Cria o primeiro plano</NuxtLink>.
    </p>

    <form v-else @submit.prevent="reforcar">
      <div class="linha">
        <div class="campo">
          <label for="reforcar-origem">Plano de origem</label>
          <select id="reforcar-origem" v-model="origem">
            <option v-for="plano in listaPlanos" :key="plano.mes_ano" :value="plano.mes_ano">
              {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }})
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="reforcar-mes">Novo mês</label>
          <input id="reforcar-mes" v-model="novoMes" type="month" />
        </div>
      </div>

      <div v-if="planoOrigem" class="cartao" style="margin: 0 0 0.75rem; box-shadow: none; background: var(--fundo-3)">
        <div class="etiquetas">
          <span class="badge badge--ativo">{{ planoOrigem.moeda }} ({{ planoOrigem.sigla_da_moeda }})</span>
          <span v-if="percentagensOrigem" class="badge badge--necessidade">
            Necessidades {{ formatarPercentagem(percentagensOrigem.percentagem_necessidade) }}
          </span>
          <span v-if="percentagensOrigem" class="badge badge--lazer">
            Lazer {{ formatarPercentagem(percentagensOrigem.percentagem_lazer) }}
          </span>
          <span v-if="percentagensOrigem" class="badge badge--poupanca">
            Poupança {{ formatarPercentagem(percentagensOrigem.percentagem_poupanca) }}
          </span>
        </div>
        <small v-if="mesAlvo" class="fraco">
          Será criado o plano de <strong>{{ mesAlvo }}</strong> com estes valores.
        </small>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ aProcessar ? 'A criar…' : 'Reforçar' }}
        </button>
        <NuxtLink class="btn" to="/planos">Ver planos</NuxtLink>
      </div>
    </form>
  </section>
</template>
