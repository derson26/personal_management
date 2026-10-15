<script setup lang="ts">
import type { PercentagensPlano, Plano } from '~/types/dominio'

const route = useRoute()

const planos = useRecursos<Plano>('planos')
const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: listaPercentagens } = await useFetch<PercentagensPlano[]>(
  '/api/recursos/percentagens-plano',
)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

/** `?mes=MM-AAAA` -> editar percentagens de um plano existente. */
const mesEdicao = computed(() => (typeof route.query.mes === 'string' ? route.query.mes : ''))
const emEdicao = computed(() => Boolean(mesEdicao.value))

/** `?copiarDe=MM-AAAA` -> novo mês a partir de um plano (reforçar). */
const copiarDe = ref(typeof route.query.copiarDe === 'string' ? route.query.copiarDe : '')

const percentagensPorMes = computed(() => {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of listaPercentagens.value ?? []) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
})

const form = reactive({
  mes: mesAnoAtual(),
  moeda: 'Euro',
  sigla: 'EUR',
  necessidade: 50,
  lazer: 30,
  poupanca: 20,
})

const soma = computed(
  () => Number(form.necessidade) + Number(form.lazer) + Number(form.poupanca),
)

const planosDisponiveis = computed(() => listaPlanos.value ?? [])

/** Preenche moeda/percentagens quando se edita ou se copia de um plano. */
watch(
  [mesEdicao, copiarDe, listaPlanos, listaPercentagens],
  () => {
    const origem = mesEdicao.value || copiarDe.value
    if (!origem) return

    const plano = (listaPlanos.value ?? []).find((item) => item.mes_ano === origem)
    if (plano) {
      form.moeda = plano.moeda
      form.sigla = plano.sigla_da_moeda
    }

    const atuais = percentagensPorMes.value[origem]
    if (atuais) {
      form.necessidade = percentagemDeDecimal(atuais.percentagem_necessidade)
      form.lazer = percentagemDeDecimal(atuais.percentagem_lazer)
      form.poupanca = percentagemDeDecimal(atuais.percentagem_poupanca)
    }
  },
  { immediate: true },
)

async function desativarOutrosPlanos(mesAnoAtivo: string) {
  const outros = (listaPlanos.value ?? []).filter(
    (plano) => plano.mes_ano !== mesAnoAtivo && plano.estado === 'Ativo',
  )
  for (const plano of outros) {
    await planos.atualizar(plano.mes_ano, { estado: 'Anterior' })
  }
}

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  const corpoPercentagens = {
    percentagem_necessidade: Number(form.necessidade),
    percentagem_lazer: Number(form.lazer),
    percentagem_poupanca: Number(form.poupanca),
  }

  if (Math.abs(soma.value - 100) > 0.001) {
    erro.value = `A soma das percentagens deve ser 100% (está em ${soma.value}%).`
    return
  }

  if (!emEdicao.value && !form.mes) {
    erro.value = 'Escolhe o mês do plano.'
    return
  }

  aProcessar.value = true
  try {
    if (emEdicao.value) {
      const atuais = percentagensPorMes.value[mesEdicao.value]
      if (atuais) {
        await percentagens.atualizar(atuais.id_percentagem_plano, corpoPercentagens)
      } else {
        await percentagens.criar({ mes_ano: mesEdicao.value, ...corpoPercentagens })
      }
      await navigateTo('/planos')
      return
    }

    const mesAno = inputParaMesAno(form.mes)
    await planos.criar({
      mes_ano: mesAno,
      moeda: form.moeda,
      sigla_da_moeda: form.sigla,
      estado: 'Ativo',
    })
    await percentagens.criar({ mes_ano: mesAno, ...corpoPercentagens })
    await desativarOutrosPlanos(mesAno)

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
    <h2>{{ emEdicao ? `Editar percentagens de ${nomeDoMes(mesEdicao)}` : 'Novo plano' }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <template v-if="emEdicao">
        <p class="aviso aviso--info">
          Plano de {{ nomeDoMes(mesEdicao) }} — só as percentagens podem ser alteradas aqui.
        </p>
      </template>

      <template v-else>
        <div class="linha">
          <div class="campo">
            <label for="plano-mes">Mês</label>
            <input id="plano-mes" v-model="form.mes" type="month" required />
          </div>
          <div class="campo">
            <label for="plano-moeda">Moeda</label>
            <select
              id="plano-moeda"
              v-model="form.moeda"
              @change="form.sigla = siglaDeMoeda(form.moeda)"
            >
              <option v-for="item in MOEDAS" :key="item.sigla" :value="item.moeda">
                {{ item.moeda }} ({{ item.sigla }})
              </option>
            </select>
          </div>
        </div>

        <div v-if="planosDisponiveis.length" class="campo">
          <label for="plano-copiar">Reforçar um plano existente (opcional)</label>
          <select id="plano-copiar" v-model="copiarDe">
            <option value="">Não copiar</option>
            <option v-for="plano in planosDisponiveis" :key="plano.mes_ano" :value="plano.mes_ano">
              {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }})
            </option>
          </select>
          <small class="fraco">Copia a moeda e as percentagens do mês escolhido.</small>
        </div>
      </template>

      <div class="linha">
        <div class="campo">
          <label for="plano-necessidade">Necessidades (%)</label>
          <input
            id="plano-necessidade"
            v-model.number="form.necessidade"
            type="number"
            min="0"
            max="100"
            step="0.01"
          />
        </div>
        <div class="campo">
          <label for="plano-lazer">Lazer (%)</label>
          <input
            id="plano-lazer"
            v-model.number="form.lazer"
            type="number"
            min="0"
            max="100"
            step="0.01"
          />
        </div>
      </div>

      <div class="campo">
        <label for="plano-poupanca">Poupança (%)</label>
        <input
          id="plano-poupanca"
          v-model.number="form.poupanca"
          type="number"
          min="0"
          max="100"
          step="0.01"
        />
        <small class="fraco" :class="{ 'indicador__valor--erro': Math.abs(soma - 100) > 0.001 }">
          Soma atual: {{ soma }}%
        </small>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ aProcessar ? 'A guardar…' : emEdicao ? 'Guardar percentagens' : 'Criar plano' }}
        </button>
        <NuxtLink class="btn" to="/planos">Ver planos</NuxtLink>
      </div>
    </form>
  </section>
</template>
