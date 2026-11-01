<script setup lang="ts">
import type { PercentagensPlano, Plano } from '~/types/dominio'

const route = useRoute()

const { t } = useI18n()

const planos = useRecursos<Plano>('planos')
const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos } = useDados<Plano>('planos')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { moedas, siglaDe } = useMoedas()

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

/** `?mes=MM-AAAA` -> editar percentagens de um plano existente. */
const mesEdicao = computed(() => (typeof route.query.mes === 'string' ? route.query.mes : ''))
const emEdicao = computed(() => Boolean(mesEdicao.value))

/** Para onde voltar depois de criar (quando encaminhado com ?return=). */
const retorno = computed(() => (typeof route.query.return === 'string' ? route.query.return : ''))

// Pré-requisito: criar um plano requer uma conta bancária.
const { carregado, garantir } = usePrerequisitos()

watch(
  carregado,
  async (pronto) => {
    if (!pronto || emEdicao.value) return
    await garantir('plano')
  },
  { immediate: true },
)

const percentagensPorMes = computed(() => {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of listaPercentagens.value ?? []) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
})

const form = reactive({
  mes: mesAnoParaInput(mesAnoAtual()),
  moeda: 'Euro',
  sigla: 'EUR',
  necessidade: 50,
  lazer: 30,
  poupanca: 20,
})

const soma = computed(
  () => Number(form.necessidade) + Number(form.lazer) + Number(form.poupanca),
)

/** Plano mais recente (o ativo). A lista vem ordenada do mais recente para o mais antigo. */
const planoMaisRecente = computed(() => (listaPlanos.value ?? [])[0]?.mes_ano ?? '')

/** Mês mínimo permitido (o seguinte ao plano ativo), no formato do input type="month". */
const mesMinimo = computed(() =>
  planoMaisRecente.value ? mesAnoParaInput(proximoMesAno(planoMaisRecente.value)) : '',
)

/** Preenche moeda/percentagens quando se edita (?mes=). */
watch(
  [mesEdicao, listaPlanos, listaPercentagens],
  () => {
    if (!mesEdicao.value) return

    const plano = (listaPlanos.value ?? []).find((item) => item.mes_ano === mesEdicao.value)
    if (plano) {
      form.moeda = plano.moeda
      form.sigla = plano.sigla_da_moeda
    }

    const atuais = percentagensPorMes.value[mesEdicao.value]
    if (atuais) {
      form.necessidade = percentagemDeDecimal(atuais.percentagem_necessidade)
      form.lazer = percentagemDeDecimal(atuais.percentagem_lazer)
      form.poupanca = percentagemDeDecimal(atuais.percentagem_poupanca)
    }
  },
  { immediate: true },
)

/** Em modo de criação, sugere o mês seguinte ao plano ativo. */
watch(
  listaPlanos,
  (atual) => {
    if (emEdicao.value) return
    const maisRecente = (atual ?? [])[0]?.mes_ano
    if (maisRecente) form.mes = mesAnoParaInput(proximoMesAno(maisRecente))
  },
  { immediate: true },
)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  const corpoPercentagens = {
    percentagem_necessidade: Number(form.necessidade),
    percentagem_lazer: Number(form.lazer),
    percentagem_poupanca: Number(form.poupanca),
  }

  if (Math.abs(soma.value - 100) > 0.001) {
    erro.value = t('planos.erroSoma', { soma: soma.value })
    return
  }

  if (!emEdicao.value && !form.mes) {
    erro.value = t('planos.erroEscolherMes')
    return
  }

  if (!emEdicao.value) {
    const mesAno = inputParaMesAno(form.mes)
    if (planoMaisRecente.value && indiceMesAno(mesAno) <= indiceMesAno(planoMaisRecente.value)) {
      erro.value = t('planos.erroAnteriorAtivo', { mes: nomeDoMes(planoMaisRecente.value) })
      return
    }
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
      await navigateTo(retorno.value || '/planos')
      return
    }

    const mesAno = inputParaMesAno(form.mes)
    await planos.criar({
      mes_ano: mesAno,
      moeda: form.moeda,
      sigla_da_moeda: form.sigla,
    })
    await percentagens.criar({ mes_ano: mesAno, ...corpoPercentagens })

    await navigateTo(retorno.value || '/planos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? t('planos.editarPercentagensDe', { mes: nomeDoMes(mesEdicao) }) : t('planos.novo') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <template v-if="emEdicao">
        <p class="aviso aviso--info">
          {{ t('planos.edicaoInfo', { mes: nomeDoMes(mesEdicao) }) }}
        </p>
      </template>

      <template v-else>
        <div class="linha">
          <div class="campo">
            <label for="plano-mes">{{ t('comum.mes') }}</label>
            <MesAnoInput id="plano-mes" v-model="form.mes" :min="mesMinimo" required />
          </div>
          <div class="campo">
            <label for="plano-moeda">{{ t('comum.moeda') }}</label>
            <select
              id="plano-moeda"
              v-model="form.moeda"
              @change="form.sigla = siglaDe(form.moeda)"
            >
              <option v-for="item in moedas" :key="item.sigla" :value="item.moeda">
                {{ item.moeda }} ({{ item.sigla }})
              </option>
            </select>
          </div>
        </div>
      </template>

      <div class="linha">
        <div class="campo">
          <label for="plano-necessidade">{{ t('planos.necessidadesPct') }}</label>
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
          <label for="plano-lazer">{{ t('planos.lazerPct') }}</label>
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
        <label for="plano-poupanca">{{ t('planos.poupancaPct') }}</label>
        <input
          id="plano-poupanca"
          v-model.number="form.poupanca"
          type="number"
          min="0"
          max="100"
          step="0.01"
        />
        <small class="fraco" :class="{ 'indicador__valor--erro': Math.abs(soma - 100) > 0.001 }">
          {{ t('planos.somaAtual', { soma }) }}
        </small>
      </div>

      <div class="acoes">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('planos.guardarPercentagens') : t('planos.criarPlano') }}
        </button>
        <NuxtLink class="btn" to="/planos">{{ t('planos.verPlanos') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
