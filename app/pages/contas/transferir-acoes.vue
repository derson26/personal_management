<script setup lang="ts">
/**
 * Transferir ações: passa uma ou várias ações (posições) de uma conta de
 * investimento para outra. Para cada ação escolhe-se a quantidade: a ação
 * inteira muda de conta; uma parte fica dividida entre as duas contas.
 * Aceita `?id_conta=` (conta de origem) e `?id_posicao=` (ação já marcada).
 */
import type { Conta, PosicaoInvestimento } from '~/types/dominio'
import { transferirAcoes } from '~/db/cliente'

const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.transferirAcoesTitulo')} — Personal Management`) })

const route = useRoute()

const { data: contas } = useDados<Conta>('contas')
const { data: listaPosicoes } = useDados<PosicaoInvestimento>('posicoes-investimento')

const erro = ref('')
const aProcessar = ref(false)

const contasInvestimento = computed(() => (contas.value ?? []).filter((conta) => ehContaInvestimento(conta)))

/** Contas de investimento com ações (as únicas que podem ser a origem). */
const contasComAcoes = computed(() =>
  contasInvestimento.value.filter((conta) =>
    (listaPosicoes.value ?? []).some((posicao) => posicao.id_conta === conta.id_conta),
  ),
)

const form = reactive({ id_conta_origem: '' as string | number, id_conta_destino: '' as string | number })

/** Por ação: se está marcada e a quantidade a transferir. */
const escolhas = reactive<Record<number, { marcada: boolean; quantidade: number | null }>>({})

const acoesDaOrigem = computed(() =>
  (listaPosicoes.value ?? []).filter((posicao) => posicao.id_conta === Number(form.id_conta_origem)),
)

const destinos = computed(() =>
  contasInvestimento.value.filter((conta) => conta.id_conta !== Number(form.id_conta_origem)),
)

// Conta de origem: a do link (?id_conta=) ou a primeira com ações.
watch(
  [contasComAcoes, () => route.query.id_conta],
  () => {
    const pedida = Number(route.query.id_conta)
    const valida = contasComAcoes.value.some((conta) => conta.id_conta === pedida)
    if (valida && form.id_conta_origem === '') form.id_conta_origem = pedida
    if (form.id_conta_origem === '' && contasComAcoes.value.length) {
      form.id_conta_origem = contasComAcoes.value[0]!.id_conta
    }
  },
  { immediate: true },
)

// Ao mudar de origem: cada ação começa com a quantidade toda e só a do link marcada.
watch(
  acoesDaOrigem,
  (acoes) => {
    const marcada = Number(route.query.id_posicao)
    for (const posicao of acoes) {
      escolhas[posicao.id_posicao] ??= {
        marcada: posicao.id_posicao === marcada,
        quantidade: posicao.quantidade,
      }
    }
  },
  { immediate: true },
)

// O destino nunca pode ser a própria origem.
watch(
  destinos,
  (lista) => {
    if (!lista.some((conta) => conta.id_conta === Number(form.id_conta_destino))) {
      form.id_conta_destino = lista[0]?.id_conta ?? ''
    }
  },
  { immediate: true },
)

const itens = computed(() =>
  acoesDaOrigem.value
    .filter((posicao) => escolhas[posicao.id_posicao]?.marcada)
    .map((posicao) => ({ id_posicao: posicao.id_posicao, quantidade: escolhas[posicao.id_posicao]?.quantidade ?? 0 })),
)

async function guardar() {
  erro.value = ''
  if (!form.id_conta_destino || Number(form.id_conta_destino) === Number(form.id_conta_origem)) {
    erro.value = t('erros.transferirAcoesDestino')
    return
  }
  if (!itens.value.length) {
    erro.value = t('erros.transferirAcoesNenhuma')
    return
  }
  const quantidades = new Map(acoesDaOrigem.value.map((p) => [p.id_posicao, p.quantidade]))
  if (itens.value.some((item) => !(item.quantidade > 0) || item.quantidade > (quantidades.get(item.id_posicao) ?? 0))) {
    erro.value = t('erros.transferirAcoesQuantidade')
    return
  }

  aProcessar.value = true
  try {
    await transferirAcoes({ id_conta_destino: Number(form.id_conta_destino), itens: itens.value })
    await navigateTo('/contas')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ t('contas.transferirAcoesTitulo') }}</h2>
    <p class="fraco">{{ t('contas.transferirAcoesAjuda') }}</p>

    <Avisos :erro="erro" sucesso="" />

    <p v-if="contas && listaPosicoes && !contasComAcoes.length" class="aviso aviso--erro">
      {{ t('contas.semAcoesParaVer') }}
    </p>
    <p v-else-if="contas && form.id_conta_origem !== '' && !destinos.length" class="aviso aviso--erro">
      {{ t('contas.semOutraContaInvestimento') }}
      <NuxtLink to="/contas/inserir">{{ t('contas.criarContaInvestimento') }}</NuxtLink>.
    </p>

    <form data-testid="form-transferir-acoes" @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="acoes-origem">{{ t('contas.contaOrigemAcoes') }}</label>
          <select id="acoes-origem" v-model="form.id_conta_origem">
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
            <option v-for="conta in contasComAcoes" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }} ({{ conta.sigla_da_moeda }})
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="acoes-destino">{{ t('contas.contaDestinoAcoes') }}</label>
          <select id="acoes-destino" v-model="form.id_conta_destino">
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
            <option v-for="conta in destinos" :key="conta.id_conta" :value="conta.id_conta">
              {{ conta.nome }} ({{ conta.sigla_da_moeda }})
            </option>
          </select>
        </div>
      </div>

      <ul v-if="acoesDaOrigem.length" class="lista">
        <li
          v-for="posicao in acoesDaOrigem"
          :key="posicao.id_posicao"
          class="item"
          data-testid="acao-transferir"
        >
          <label class="item__principal" style="flex-direction: row; align-items: center; gap: 0.5rem">
            <input
              v-model="escolhas[posicao.id_posicao]!.marcada"
              type="checkbox"
              :data-testid="`marcar-acao-${posicao.id_posicao}`"
            />
            <span>
              {{ posicao.nome || posicao.ticker }}
              <span class="badge">{{ posicao.tipo }}</span>
              <br />
              <small class="fraco">{{ formatarNumero(posicao.quantidade, 4) }} {{ t('contas.unidades') }}</small>
            </span>
          </label>
          <div class="campo" style="margin: 0; min-width: 9rem">
            <label :for="`quantidade-acao-${posicao.id_posicao}`">{{ t('contas.quantidadeATransferir') }}</label>
            <CampoNumero
              :id="`quantidade-acao-${posicao.id_posicao}`"
              v-model="escolhas[posicao.id_posicao]!.quantidade"
              :disabled="!escolhas[posicao.id_posicao]?.marcada"
              min="0"
              :max="posicao.quantidade"
            />
          </div>
        </li>
      </ul>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || !itens.length || !destinos.length"
        >
          {{ aProcessar ? t('comum.aGuardar') : t('contas.transferirAcoes') }}
        </button>
        <NuxtLink class="btn" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>
