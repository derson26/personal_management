<script setup lang="ts">
import type { Conta, Gasto, Movimento, PercentagensPlano, Plano, Rendimento } from '~/types/dominio'
import { calcularPlanos, chavePlano, transferenciasPoupancaPorMes } from '~/utils/plano'

const { t } = useI18n()

const route = useRoute()

const gastos = useRecursos<Gasto>('gastos')

const { data: planos } = useDados<Plano>('planos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')
const { data: listaGastos } = useDados<Gasto>('gastos')
const { data: listaPercentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: listaRendimentos } = useDados<Rendimento>('rendimentos')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

/** Para onde voltar depois de criar (quando encaminhado com ?return=). */
const retorno = computed(() => (typeof route.query.return === 'string' ? route.query.return : ''))

// Pré-requisito: criar um gasto requer uma conta e um plano ativo.
const { carregado, garantir } = usePrerequisitos()

watch(
  carregado,
  async (pronto) => {
    if (!pronto || emEdicao.value) return
    await garantir('gasto')
  },
  { immediate: true },
)

const semPlano = computed(() => !(planos.value ?? []).some((plano) => plano.estado === 'Ativo'))
const semConta = computed(() => !(contas.value ?? []).length)

const form = reactive({
  mes_ano: '',
  id_conta: '' as string | number,
  tipo_de_gasto: 'Necessidade',
  subtipo: 'Alimentação',
  valor: 0,
  descricao: '',
  data: '',
})

// Moeda escolhida nas páginas: a conta por omissão é dessa moeda.
const { sigla: siglaAtiva } = useMoedaAtiva()

/** Valores por omissão + preenchimento quando se edita (?id=). */
watch(
  [id, planos, contas, listaGastos],
  () => {
    if (!form.id_conta && contas.value?.length) {
      const daMoeda = contas.value.find((c) => c.sigla_da_moeda === siglaAtiva.value)
      form.id_conta = (daMoeda ?? contas.value[0]!).id_conta
    }

    const registo = (listaGastos.value ?? []).find((gasto) => gasto.id_gasto === id.value)
    if (!registo) return

    form.mes_ano = registo.mes_ano
    form.id_conta = registo.id_conta
    form.tipo_de_gasto = registo.tipo_de_gasto
    form.subtipo = registo.subtipo
    form.valor = euroDeCentimos(registo.valor)
    form.descricao = registo.descricao
    form.data = registo.data ?? ''
  },
  { immediate: true },
)

const contaSelecionada = computed(
  () => (contas.value ?? []).find((conta) => conta.id_conta === Number(form.id_conta)) ?? null,
)

/**
 * O gasto entra no plano do mês na moeda da conta (há um plano por mês e por
 * moeda): os meses disponíveis são os dos planos dessa moeda.
 */
const siglaConta = computed(() => contaSelecionada.value?.sigla_da_moeda ?? siglaAtiva.value)
const planosDaConta = computed(() => (planos.value ?? []).filter((p) => p.sigla_da_moeda === siglaConta.value))

const planoEscolhido = computed(
  () => planosDaConta.value.find((plano) => plano.mes_ano === form.mes_ano) ?? null,
)

// Ao mudar de conta (e de moeda), o mês passa para o plano Ativo dessa moeda.
watch(
  [siglaConta, planos],
  () => {
    if (planoEscolhido.value) return
    const ativo = planosDaConta.value.find((plano) => plano.estado === 'Ativo')
    form.mes_ano = ativo?.mes_ano ?? ''
  },
  { immediate: true },
)

/** O gasto que está a ser editado (o seu valor antigo volta a ficar disponível). */
const gastoOriginal = computed(
  () => (listaGastos.value ?? []).find((gasto) => gasto.id_gasto === id.value) ?? null,
)

/**
 * Valor disponível na categoria escolhida do plano (o mesmo cálculo do painel;
 * o servidor aplica a mesma regra). null quando o plano não tem percentagens.
 */
const disponivelNoPlano = computed(() => {
  const resumo = calcularPlanos(
    planos.value ?? [],
    listaPercentagens.value ?? [],
    listaRendimentos.value ?? [],
    listaGastos.value ?? [],
    transferenciasPoupancaPorMes(listaMovimentos.value ?? [], contas.value ?? []),
  )[chavePlano(form.mes_ano, siglaConta.value)]
  const categoria = resumo?.categorias.find((c) => c.tipo === form.tipo_de_gasto)
  if (!categoria) return null
  const original = gastoOriginal.value
  const devolvido =
    original &&
    original.mes_ano === form.mes_ano &&
    original.sigla_da_moeda === siglaConta.value &&
    original.tipo_de_gasto === form.tipo_de_gasto
      ? original.valor
      : 0
  return categoria.restante + devolvido
})

const planoInativo = computed(() => !!planoEscolhido.value && planoEscolhido.value.estado !== 'Ativo')
const semPercentagens = computed(() => !!planoEscolhido.value && disponivelNoPlano.value === null)
const excedePlano = computed(
  () => disponivelNoPlano.value !== null && paraCentimos(form.valor) > disponivelNoPlano.value,
)
const bloqueadoPeloPlano = computed(() => planoInativo.value || semPercentagens.value || excedePlano.value)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!form.mes_ano) {
    erro.value = t('gastos.erroMes')
    return
  }
  if (!contaSelecionada.value) {
    erro.value = t('gastos.erroContaDebitar')
    return
  }
  if (paraCentimos(form.valor) <= 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  if (bloqueadoPeloPlano.value) return

  const corpo = {
    mes_ano: form.mes_ano,
    id_conta: Number(form.id_conta),
    moeda: contaSelecionada.value.moeda,
    sigla_da_moeda: contaSelecionada.value.sigla_da_moeda,
    tipo_de_gasto: form.tipo_de_gasto,
    subtipo: form.subtipo,
    valor: paraCentimos(form.valor),
    descricao: form.descricao.trim() || form.subtipo,
    data: form.data || null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await gastos.atualizar(id.value, corpo)
    } else {
      await gastos.criar(corpo)
    }
    await navigateTo(retorno.value || '/gastos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? t('gastos.editarGasto') : t('gastos.novoGasto') }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semPlano" class="aviso aviso--erro">
      {{ t('comum.semPlano') }}
      <NuxtLink to="/planos/inserir">{{ t('comum.criarPlanoMes') }}</NuxtLink>
      {{ t('gastos.antesRegistar') }}
    </p>
    <p v-else-if="semConta" class="aviso aviso--erro">
      {{ t('comum.semConta') }}
      <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink>
      {{ t('gastos.antesRegistar') }}
    </p>

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="gasto-mes">{{ t('comum.mes') }}</label>
          <select id="gasto-mes" v-model="form.mes_ano">
            <option value="" disabled>{{ t('comum.escolherMes') }}</option>
            <option
              v-for="plano in planosDaConta"
              :key="plano.id_plano"
              :value="plano.mes_ano"
              :disabled="plano.estado !== 'Ativo'"
            >
              {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }}){{ plano.estado !== 'Ativo' ? ` — ${plano.estado}` : '' }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="gasto-conta">{{ t('comum.conta') }}</label>
          <select id="gasto-conta" v-model="form.id_conta">
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
            <optgroup
              v-for="grupo in agruparContasPorTipo(contas)"
              :key="grupo.tipo"
              :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
            >
              <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }} — {{ conta.iban_id }} ({{ conta.sigla_da_moeda }})
              </option>
            </optgroup>
          </select>
          <SaldoConta :conta="contaSelecionada" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="gasto-tipo">{{ t('comum.tipo') }}</label>
          <select id="gasto-tipo" v-model="form.tipo_de_gasto">
            <option v-for="tipo in TIPOS_DE_GASTO" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="gasto-subtipo">{{ t('comum.subtipo') }}</label>
          <select id="gasto-subtipo" v-model="form.subtipo">
            <option v-for="subtipo in SUBTIPOS_DE_GASTO" :key="subtipo" :value="subtipo">
              {{ subtipo }}
            </option>
          </select>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="gasto-valor">{{ t('comum.valorEuro') }}</label>
          <input
            id="gasto-valor"
            v-model.number="form.valor"
            type="number"
            step="0.01"
            min="0.01"
          />
          <small
            v-if="disponivelNoPlano !== null && planoEscolhido"
            class="fraco"
            data-testid="disponivel-plano"
            :style="excedePlano ? 'color: var(--erro); font-weight: 600;' : ''"
          >
            {{
              t('gastos.disponivelNoPlano', {
                valor: formatarDinheiro(Math.max(0, disponivelNoPlano), planoEscolhido.sigla_da_moeda),
              })
            }}
          </small>
        </div>
        <div class="campo">
          <label for="gasto-descricao">{{ t('comum.descricao') }}</label>
          <input id="gasto-descricao" v-model="form.descricao" type="text" placeholder="Supermercado" />
        </div>
      </div>

      <div class="campo">
        <label for="gasto-data">{{ t('comum.diaOpcional') }}</label>
        <input id="gasto-data" v-model="form.data" type="date" :max="dataHoje()" />
        <small class="fraco">{{ t('comum.diaBranco') }}</small>
      </div>

      <p v-if="planoInativo" class="aviso aviso--erro">{{ t('gastos.planoNaoAtivo') }}</p>
      <p v-else-if="semPercentagens" class="aviso aviso--erro">
        {{ t('planos.semPercentagensDefinidas') }}
        <NuxtLink :to="`/planos/inserir?plano=${encodeURIComponent(chavePlano(form.mes_ano, siglaConta))}`">{{ t('planos.definePercentagens') }}</NuxtLink>
        {{ t('comum.primeiro') }}.
      </p>
      <p v-else-if="excedePlano" class="aviso aviso--erro" data-testid="excede-plano">
        {{ t('gastos.excedePlano') }}
        <NuxtLink to="/planos/reforcar">{{ t('gastos.reforcarPlano') }}</NuxtLink>.
      </p>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || semPlano || semConta || bloqueadoPeloPlano"
        >
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('gastos.registarGasto') }}
        </button>
        <NuxtLink class="btn" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
