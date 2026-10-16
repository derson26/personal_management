<script setup lang="ts">
import type { PercentagensPlano, Plano } from '~/types/dominio'

const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: listaPercentagens, refresh: refreshPercentagens } = await useFetch<PercentagensPlano[]>(
  '/api/recursos/percentagens-plano',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const mesAlvo = ref('')

/** Seleciona por omissão o plano mais recente. */
watch(
  listaPlanos,
  (atual) => {
    const lista = atual ?? []
    if (!mesAlvo.value && lista.length) mesAlvo.value = lista[0].mes_ano
  },
  { immediate: true },
)

const percentagemAtual = computed(() =>
  (listaPercentagens.value ?? []).find((linha) => linha.mes_ano === mesAlvo.value) ?? null,
)

const form = reactive({
  necessidade: 0,
  lazer: 0,
  poupanca: 0,
})

/** Preenche os reforços atuais do plano selecionado. */
watch(
  [mesAlvo, listaPercentagens],
  () => {
    const atual = percentagemAtual.value
    form.necessidade = euroDeCentimos(atual?.reforco_necessidade ?? 0)
    form.lazer = euroDeCentimos(atual?.reforco_lazer ?? 0)
    form.poupanca = euroDeCentimos(atual?.reforco_poupanca ?? 0)
  },
  { immediate: true },
)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!mesAlvo.value) {
    erro.value = 'Escolhe o plano.'
    return
  }

  const atual = percentagemAtual.value
  if (!atual) {
    erro.value = 'Este plano ainda não tem percentagens definidas.'
    return
  }

  const corpo = {
    reforco_necessidade: paraCentimos(form.necessidade),
    reforco_lazer: paraCentimos(form.lazer),
    reforco_poupanca: paraCentimos(form.poupanca),
  }

  aProcessar.value = true
  try {
    await percentagens.atualizar(atual.id_percentagem_plano, corpo)
    await refreshPercentagens()
    sucesso.value = 'Reforços guardados.'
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
      Adiciona um valor extra (reforço) a cada categoria do plano. Pode ser 0 ou superior,
      conforme as tuas necessidades.
    </p>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="!listaPlanos?.length" class="aviso aviso--info">
      Ainda não há planos para reforçar.
      <NuxtLink to="/planos/inserir">Cria o primeiro plano</NuxtLink>.
    </p>

    <form v-else @submit.prevent="guardar">
      <div class="campo">
        <label for="reforcar-plano">Plano</label>
        <select id="reforcar-plano" v-model="mesAlvo">
          <option v-for="plano in listaPlanos" :key="plano.mes_ano" :value="plano.mes_ano">
            {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }})
          </option>
        </select>
      </div>

      <template v-if="percentagemAtual">
        <div class="linha">
          <div class="campo">
            <label for="reforco-necessidade">Reforço Necessidades (€)</label>
            <input
              id="reforco-necessidade"
              v-model.number="form.necessidade"
              type="number"
              step="0.01"
              min="0"
            />
          </div>
          <div class="campo">
            <label for="reforco-lazer">Reforço Lazer (€)</label>
            <input id="reforco-lazer" v-model.number="form.lazer" type="number" step="0.01" min="0" />
          </div>
        </div>

        <div class="campo">
          <label for="reforco-poupanca">Reforço Poupança (€)</label>
          <input
            id="reforco-poupanca"
            v-model.number="form.poupanca"
            type="number"
            step="0.01"
            min="0"
          />
        </div>
      </template>
      <p v-else class="aviso aviso--erro">
        Este plano ainda não tem percentagens definidas.
        <NuxtLink :to="`/planos/inserir?mes=${mesAlvo}`">Define as percentagens</NuxtLink> primeiro.
      </p>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar || !percentagemAtual">
          {{ aProcessar ? 'A guardar…' : 'Guardar reforços' }}
        </button>
        <NuxtLink class="btn" to="/planos">Ver planos</NuxtLink>
      </div>
    </form>
  </section>
</template>
