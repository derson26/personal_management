<script setup lang="ts">
import type { PercentagensPlano, Plano } from '~/types/dominio'
import { percentagensPorPlano, planoMaisRecente as maisRecenteDaMoeda } from '~/utils/plano'

const route = useRoute()

const { t } = useI18n()

const planos = useRecursos<Plano>('planos')
const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos } = useDados<Plano>('planos')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { moedas, siglaDe } = useMoedas()
const { sigla: siglaAtiva, escolher: escolherMoeda } = useMoedaAtiva()

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

/**
 * `?plano=MM-AAAA|SIGLA` -> editar as percentagens de um plano existente (há um
 * plano por mês e por moeda). Aceita ainda `?mes=MM-AAAA` (o plano desse mês na
 * moeda escolhida).
 */
const idEdicao = computed(() => {
  if (typeof route.query.plano === 'string') return route.query.plano
  if (typeof route.query.mes === 'string') return `${route.query.mes}|${siglaAtiva.value}`
  return ''
})
const emEdicao = computed(() => Boolean(idEdicao.value))
const planoEdicao = computed(() => (listaPlanos.value ?? []).find((p) => p.id_plano === idEdicao.value) ?? null)
const mesEdicao = computed(() => planoEdicao.value?.mes_ano ?? idEdicao.value.split('|')[0] ?? '')
const nomeEdicao = computed(() =>
  planoEdicao.value ? `${nomeDoMes(planoEdicao.value.mes_ano)} (${planoEdicao.value.sigla_da_moeda})` : nomeDoMes(mesEdicao.value),
)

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

const percentagensDoPlano = computed(() => percentagensPorPlano(listaPercentagens.value ?? []))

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

/** Plano mais recente (o ativo) na moeda do formulário: cada moeda tem o seu. */
const planoMaisRecente = computed(() => maisRecenteDaMoeda(listaPlanos.value ?? [], form.sigla)?.mes_ano ?? '')

/** Mês mínimo permitido (o seguinte ao plano ativo desta moeda), no formato do input type="month". */
const mesMinimo = computed(() =>
  planoMaisRecente.value ? mesAnoParaInput(proximoMesAno(planoMaisRecente.value)) : '',
)

/** Preenche moeda/percentagens quando se edita (?plano=). */
watch(
  [idEdicao, listaPlanos, listaPercentagens],
  () => {
    if (!idEdicao.value) return

    const plano = planoEdicao.value
    if (plano) {
      form.moeda = plano.moeda
      form.sigla = plano.sigla_da_moeda
    }

    const atuais = percentagensDoPlano.value[idEdicao.value]
    if (atuais) {
      form.necessidade = percentagemDeDecimal(atuais.percentagem_necessidade)
      form.lazer = percentagemDeDecimal(atuais.percentagem_lazer)
      form.poupanca = percentagemDeDecimal(atuais.percentagem_poupanca)
    }
  },
  { immediate: true },
)

/** Em modo de criação, começa na moeda escolhida nas páginas. */
watch(
  siglaAtiva,
  (sigla) => {
    if (emEdicao.value || !sigla) return
    const moeda = (listaPlanos.value ?? []).find((p) => p.sigla_da_moeda === sigla)?.moeda
    form.sigla = sigla
    form.moeda = moeda ?? moedas.value.find((m) => m.sigla === sigla)?.moeda ?? form.moeda
  },
  { immediate: true },
)

/** Em modo de criação, sugere o mês seguinte ao plano ativo da moeda escolhida. */
watch(
  [listaPlanos, () => form.sigla],
  () => {
    if (emEdicao.value) return
    if (planoMaisRecente.value) form.mes = mesAnoParaInput(proximoMesAno(planoMaisRecente.value))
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
    if ((listaPlanos.value ?? []).some((p) => p.mes_ano === mesAno && p.sigla_da_moeda === form.sigla)) {
      erro.value = t('planos.erroJaExiste', { mes: nomeDoMes(mesAno), moeda: form.sigla })
      return
    }
    if (planoMaisRecente.value && indiceMesAno(mesAno) <= indiceMesAno(planoMaisRecente.value)) {
      erro.value = t('planos.erroAnteriorAtivo', { mes: nomeDoMes(planoMaisRecente.value) })
      return
    }
  }

  aProcessar.value = true
  try {
    if (emEdicao.value) {
      const atuais = percentagensDoPlano.value[idEdicao.value]
      if (atuais) {
        await percentagens.atualizar(atuais.id_percentagem_plano, corpoPercentagens)
      } else {
        await percentagens.criar({ mes_ano: mesEdicao.value, sigla_da_moeda: form.sigla, ...corpoPercentagens })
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
    await percentagens.criar({ mes_ano: mesAno, sigla_da_moeda: form.sigla, ...corpoPercentagens })
    // Mostra a moeda do plano novo nas páginas.
    escolherMoeda(form.sigla)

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
    <h2>{{ emEdicao ? t('planos.editarPercentagensDe', { mes: nomeEdicao }) : t('planos.novo') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <template v-if="emEdicao">
        <p class="aviso aviso--info">
          {{ t('planos.edicaoInfo', { mes: nomeEdicao }) }}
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
