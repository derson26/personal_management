<script setup lang="ts">
/**
 * Análise integrada: o total das contas em cada moeda e, opcionalmente, tudo
 * convertido para uma moeda à escolha (cada moeda individualmente e a soma: o
 * património geral). As taxas são introduzidas pelo utilizador e guardadas na
 * BD (`Taxa_Cambio`), por isso a conversão funciona também sem internet.
 */
import type { Conta, TaxaCambio } from '~/types/dominio'
import { listarMoedas } from '~/utils/moedas'
import { integrar, totaisPorMoeda } from '~/utils/integrada'

const { t } = useI18n()

useHead({ title: computed(() => `${t('contas.integradaTitulo')} — Personal Management`) })

const { data: contas, pending } = useDados<Conta>('contas')
const { data: taxas, refresh: refreshTaxas } = useDados<TaxaCambio>('taxas-cambio')
const recursoTaxas = useRecursos<TaxaCambio>('taxas-cambio')

const erro = ref('')
const sucesso = ref('')
const aGuardar = ref(false)

/** Total de cada moeda (todas as contas, sem olhar ao seletor de moeda). */
const totais = computed(() => totaisPorMoeda(contas.value ?? []))

// --- Conversão --------------------------------------------------------------
const CHAVE_DESTINO = 'pm.integrada.destino'
const moedas = listarMoedas()
const destino = ref('')
onMounted(() => {
  try {
    destino.value = localStorage.getItem(CHAVE_DESTINO) ?? ''
  } catch {
    // sem localStorage: começa sem moeda escolhida
  }
})
watch(destino, (sigla) => {
  try {
    if (sigla) localStorage.setItem(CHAVE_DESTINO, sigla)
  } catch {
    // ignora
  }
})

const nomeDaMoeda = (sigla: string) => moedas.find((m) => m.sigla === sigla)?.moeda ?? sigla

/** Moedas das contas que precisam de taxa (todas menos a de destino). */
const origens = computed(() => totais.value.filter((linha) => linha.sigla !== destino.value))

/** Taxas guardadas para o destino escolhido, por moeda das contas. */
const guardadas = computed(() => {
  const mapa: Record<string, TaxaCambio> = {}
  for (const taxa of taxas.value ?? []) if (taxa.sigla_destino === destino.value) mapa[taxa.sigla_moeda] = taxa
  return mapa
})

/** Valores dos campos (1 destino = ? moeda); começam com as taxas guardadas. */
const form = reactive<Record<string, number | null>>({})
watch(
  [destino, guardadas, origens],
  () => {
    for (const chave of Object.keys(form)) delete form[chave]
    for (const linha of origens.value) form[linha.sigla] = guardadas.value[linha.sigla]?.valor ?? null
  },
  { immediate: true },
)

const valida = (valor: number | null | undefined): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor) && valor > 0

/** Conversão com os valores dos campos (atualiza logo, antes de guardar). */
const resultado = computed(() => (destino.value ? integrar(totais.value, destino.value, form) : null))

/** Taxas alteradas (válidas e diferentes das guardadas). */
const alteradas = computed(() =>
  origens.value.filter((linha) => valida(form[linha.sigla]) && form[linha.sigla] !== guardadas.value[linha.sigla]?.valor),
)

function formatarTaxa(valor: number): string {
  return new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 6 }).format(valor)
}

async function guardarTaxas() {
  erro.value = ''
  sucesso.value = ''
  aGuardar.value = true
  try {
    for (const linha of alteradas.value) {
      const valor = form[linha.sigla]!
      const atual = guardadas.value[linha.sigla]
      if (atual) await recursoTaxas.atualizar(atual.id_taxa, { valor })
      else await recursoTaxas.criar({ sigla_destino: destino.value, sigla_moeda: linha.sigla, valor })
    }
    await refreshTaxas()
    sucesso.value = t('contas.integradaTaxasGuardadas')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aGuardar.value = false
  }
}
</script>

<template>
  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao" data-testid="integrada-totais">
    <div class="cartao__topo">
      <h2>{{ t('contas.integradaTitulo') }}</h2>
      <div class="acoes">
        <NuxtLink class="btn btn--pequeno" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
      </div>
    </div>
    <p class="fraco">{{ t('contas.integradaDescricao') }}</p>

    <Carregando v-if="pending && !contas" />
    <p v-else-if="!totais.length" class="vazio">{{ t('contas.semContasAnalise') }}</p>
    <div v-else class="grelha grelha--categorias grelha--resumo">
      <div v-for="linha in totais" :key="linha.sigla" class="indicador" :data-testid="`integrada-moeda-${linha.sigla}`">
        <span class="indicador__rotulo">
          {{ linha.moeda }} ({{ linha.sigla }}) · {{ t('contas.integradaNumContas', { n: linha.contas }) }}
        </span>
        <span class="indicador__valor">{{ formatarDinheiro(linha.total, linha.sigla) }}</span>
      </div>
    </div>
  </section>

  <section v-if="totais.length" class="cartao" data-testid="integrada-conversao">
    <h2>{{ t('contas.integradaConverter') }}</h2>
    <p class="fraco">{{ t('contas.integradaConverterDescricao') }}</p>

    <div class="campo">
      <label for="integrada-destino">{{ t('contas.integradaMoedaDestino') }}</label>
      <select id="integrada-destino" v-model="destino">
        <option value="">{{ t('contas.integradaEscolheMoeda') }}</option>
        <option v-for="m in moedas" :key="m.sigla" :value="m.sigla">{{ m.moeda }} ({{ m.sigla }})</option>
      </select>
    </div>

    <template v-if="destino && resultado">
      <form v-if="origens.length" @submit.prevent="guardarTaxas">
        <div class="linha">
          <div v-for="linha in origens" :key="linha.sigla" class="campo">
            <label :for="`taxa-${linha.sigla}`">1 {{ destino }} = ? {{ linha.sigla }}</label>
            <input
              :id="`taxa-${linha.sigla}`"
              v-model.number="form[linha.sigla]"
              type="number"
              step="any"
              min="0"
              inputmode="decimal"
              :placeholder="`${linha.sigla} por 1 ${destino}`"
            />
            <small v-if="guardadas[linha.sigla]" class="fraco">
              {{
                t('contas.integradaTaxaGuardada', {
                  taxa: `1 ${destino} = ${formatarTaxa(guardadas[linha.sigla]!.valor)} ${linha.sigla}`,
                  data: formatarDataHoraUtc(guardadas[linha.sigla]!.atualizado_em),
                })
              }}
            </small>
            <small v-else class="fraco">{{ t('contas.integradaSemTaxa', { moeda: nomeDaMoeda(linha.sigla) }) }}</small>
          </div>
        </div>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aGuardar || !alteradas.length" data-testid="integrada-guardar">
            {{ aGuardar ? t('comum.aGuardar') : t('contas.integradaGuardarTaxas') }}
          </button>
        </div>
      </form>

      <p v-if="resultado.semTaxa.length" class="aviso aviso--info" data-testid="integrada-falta-taxa">
        {{ t('contas.integradaFaltaTaxa', { moedas: resultado.semTaxa.join(', ') }) }}
      </p>

      <div class="tabela-scroll" tabindex="0" role="region" :aria-label="t('contas.integradaConverter')">
        <table class="tabela" data-testid="integrada-tabela">
          <thead>
            <tr>
              <th>{{ t('comum.moeda') }}</th>
              <th class="tabela__num">{{ t('comum.total') }}</th>
              <th class="tabela__num">{{ t('contas.integradaTaxa') }}</th>
              <th class="tabela__num">{{ t('contas.integradaEm', { moeda: destino }) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="linha in resultado.linhas" :key="linha.sigla">
              <td>{{ linha.moeda }} ({{ linha.sigla }})</td>
              <td class="tabela__num">{{ formatarDinheiro(linha.total, linha.sigla) }}</td>
              <td class="tabela__num">{{ linha.taxa === null ? '—' : `1 ${destino} = ${formatarTaxa(linha.taxa)} ${linha.sigla}` }}</td>
              <td class="tabela__num">{{ linha.convertido === null ? '—' : formatarDinheiro(linha.convertido, destino) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>{{ t('contas.integradaPatrimonio') }}</td>
              <td />
              <td />
              <td class="tabela__num">{{ formatarDinheiro(resultado.total, destino) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <!-- Património geral em destaque (visível mesmo quando a tabela faz scroll). -->
      <div class="resumo-total">
        <span class="indicador__rotulo">{{ t('contas.integradaPatrimonio') }} ({{ destino }})</span>
        <span class="resumo-total__valor" data-testid="integrada-total">{{ formatarDinheiro(resultado.total, destino) }}</span>
      </div>
    </template>
  </section>
</template>
