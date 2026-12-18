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
import { arredondarTaxa, procurarCambio } from '~/utils/cambios'
import { nomeAnalise } from '~/utils/analise'
import { COR_POSITIVO, corDoValor, criarPdfPainel, type LinhaPainel } from '~/utils/pdf-painel'
import { rotulosConta } from '~/utils/pdf-contas'
import { ordenarContasPorTipo, type GrupoDeContas } from '~/utils/painel-contas'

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
// Os câmbios são os mesmos de `/cambios`: o par pode estar guardado num sentido
// ou no outro (no inverso, a taxa é 1 ÷ valor).
type Guardada = { valor: number; atualizado_em: string; id_taxa: number; invertida: boolean }
const guardadas = computed(() => {
  const mapa: Record<string, Guardada> = {}
  for (const linha of origens.value) {
    const encontrado = procurarCambio(taxas.value, destino.value, linha.sigla)
    if (encontrado) {
      mapa[linha.sigla] = {
        valor: encontrado.taxa,
        atualizado_em: encontrado.linha.atualizado_em,
        id_taxa: encontrado.linha.id_taxa,
        invertida: encontrado.invertida,
      }
    }
  }
  return mapa
})

/**
 * Um par de campos por moeda das contas: quanto da moeda de destino (por
 * omissão 1) vale quanto da moeda das contas (ex.: 1 GBP ⇄ 1,25 EUR, ou
 * 100 GBP ⇄ 125 EUR). As setas trocam os lados (só a apresentação). A taxa
 * guardada é sempre «1 destino = moeda ÷ destino».
 */
type Par = { destino: number | null; moeda: number | null; invertido: boolean }
const pares = reactive<Record<string, Par>>({})
watch(
  [destino, guardadas, origens],
  () => {
    for (const chave of Object.keys(pares)) delete pares[chave]
    for (const linha of origens.value) {
      pares[linha.sigla] = { destino: 1, moeda: guardadas.value[linha.sigla]?.valor ?? null, invertido: false }
    }
  },
  { immediate: true },
)

const valida = (valor: number | null | undefined): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor) && valor > 0

/** Taxa de cada moeda a partir do par (null enquanto um dos lados não for válido). */
const taxasDoForm = computed(() => {
  const mapa: Record<string, number | null> = {}
  for (const [sigla, par] of Object.entries(pares)) {
    mapa[sigla] = valida(par.destino) && valida(par.moeda) ? par.moeda / par.destino : null
  }
  return mapa
})

/** Conversão com os valores dos campos (atualiza logo, antes de guardar). */
const resultado = computed(() => (destino.value ? integrar(totais.value, destino.value, taxasDoForm.value) : null))

/** Valor de uma moeda convertido para o destino (null sem destino, sem taxa ou na própria moeda). */
function convertidoDe(sigla: string): number | null {
  if (!destino.value || sigla === destino.value) return null
  return resultado.value?.linhas.find((l) => l.sigla === sigla)?.convertido ?? null
}

/** Taxas alteradas (válidas e diferentes das guardadas). */
const alteradas = computed(() =>
  origens.value.filter((linha) => {
    const taxa = taxasDoForm.value[linha.sigla]
    const guardada = guardadas.value[linha.sigla]?.valor
    return taxa != null && (guardada === undefined || Math.abs(taxa - guardada) > 1e-12)
  }),
)

/** Os dois lados de um par, pela ordem em que aparecem. */
function lados(sigla: string) {
  const par = pares[sigla]!
  const ladoDestino = { chave: 'destino' as const, moeda: destino.value, id: `taxa-${sigla}-${destino.value}` }
  const ladoMoeda = { chave: 'moeda' as const, moeda: sigla, id: `taxa-${sigla}` }
  return par.invertido ? [ladoMoeda, ladoDestino] : [ladoDestino, ladoMoeda]
}

function formatarTaxa(valor: number): string {
  return new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 6 }).format(valor)
}

/** As contas de cada moeda (por categoria e nome), como no PDF. */
const gruposPorMoeda = computed<GrupoDeContas[]>(() =>
  totais.value.map((linha) => {
    const daMoeda = ordenarContasPorTipo((contas.value ?? []).filter((c) => c.sigla_da_moeda === linha.sigla))
    return {
      chave: linha.sigla,
      titulo: `${t('painel.contas')} · ${linha.moeda} (${linha.sigla}) (${daMoeda.length})`,
      cor: '#6366f1',
      contas: daMoeda,
    }
  }),
)

/**
 * PDF da análise integrada, em formato de painel: o património total (com uma
 * moeda escolhida), um cartão por moeda (total, n.º de contas, taxa e
 * convertido), a tabela da conversão e, por fim, as contas de cada moeda em
 * cartões com borda. Usa as taxas dos campos (mesmo antes de guardar).
 */
async function gerarPdf(): Promise<Uint8Array> {
  const dest = destino.value
  const r = resultado.value
  const lista = contas.value ?? []
  const conv = (sigla: string) => r?.linhas.find((l) => l.sigla === sigla) ?? null
  const textoTaxa = (sigla: string) => {
    const c = conv(sigla)
    return c?.taxa == null ? '—' : `1 ${dest} = ${formatarTaxa(c.taxa)} ${sigla}`
  }

  const painel = await criarPdfPainel(t('contas.integradaTitulo'), {
    subtitulo: dest ? `${t('contas.integradaMoedaDestino')}: ${nomeDaMoeda(dest)} (${dest})` : t('contas.integradaDescricao'),
    direita: t('contas.integradaNumContas', { n: lista.length }),
    formatar: formatarMontante,
  })

  if (r && dest) {
    painel.indicadores([
      {
        rotulo: `${t('contas.integradaPatrimonio')} (${dest})`,
        valor: formatarMontante(r.total, dest),
        corValor: corDoValor(r.total),
        linhas: [{ rotulo: t('painel.contas'), valor: String(lista.length) }],
      },
    ])
    if (r.semTaxa.length) painel.aviso(t('contas.integradaFaltaTaxa', { moedas: r.semTaxa.join(', ') }))
  }

  painel.seccao(t('contas.integradaTotaisMoeda'))
  painel.indicadores(
    totais.value.map((linha) => {
      const c = conv(linha.sigla)
      return {
        rotulo: `${linha.moeda} (${linha.sigla})`,
        valor: formatarMontante(linha.total, linha.sigla),
        corValor: corDoValor(linha.total),
        linhas: [
          { rotulo: t('painel.contas'), valor: String(linha.contas) },
          ...(dest && linha.sigla !== dest
            ? [
                { rotulo: t('contas.integradaTaxa'), valor: textoTaxa(linha.sigla) },
                { rotulo: t('contas.integradaEm', { moeda: dest }), valor: c?.convertido == null ? '—' : formatarMontante(c.convertido, dest), cor: COR_POSITIVO },
              ]
            : []),
        ],
      }
    }),
  )

  if (r && dest) {
    const linhas: LinhaPainel[] = totais.value.map((linha) => {
      const c = conv(linha.sigla)
      return {
        celulas: [
          `${linha.moeda} (${linha.sigla})`,
          String(linha.contas),
          formatarMontante(linha.total, linha.sigla),
          textoTaxa(linha.sigla),
          c?.convertido == null ? '—' : formatarMontante(c.convertido, dest),
        ],
        cores: { 2: corDoValor(linha.total) },
      }
    })
    linhas.push({ celulas: [`${t('contas.integradaPatrimonio')} (${dest})`, String(lista.length), '', '', formatarMontante(r.total, dest)], total: true })
    painel.tabela(
      t('contas.integradaConverter'),
      [
        { titulo: t('comum.moeda'), peso: 2 },
        { titulo: t('painel.contas'), peso: 0.8, direita: true },
        { titulo: t('comum.total'), peso: 1.5, direita: true },
        { titulo: t('contas.integradaTaxa'), peso: 1.7, direita: true },
        { titulo: t('contas.integradaEm', { moeda: dest }), peso: 1.5, direita: true },
      ],
      linhas,
    )
  }

  // As contas de cada moeda (ordenadas por categoria e nome), cada uma num cartão.
  painel.contas(
    totais.value.map((linha) => {
      const daMoeda = ordenarContasPorTipo(lista.filter((c) => c.sigla_da_moeda === linha.sigla))
      return { titulo: `${t('painel.contas')} · ${linha.moeda} (${linha.sigla}) (${daMoeda.length})`, contas: daMoeda }
    }),
    rotulosConta(),
  )
  return await painel.guardar()
}

async function guardarTaxas() {
  erro.value = ''
  sucesso.value = ''
  aGuardar.value = true
  try {
    for (const linha of alteradas.value) {
      const valor = taxasDoForm.value[linha.sigla]!
      const atual = guardadas.value[linha.sigla]
      if (atual) await recursoTaxas.atualizar(atual.id_taxa, { valor: atual.invertida ? arredondarTaxa(1 / valor) : valor })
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

  <!-- O mesmo desenho do PDF (painel): cabeçalho, património total, total por
       moeda, conversão (com as taxas) e as contas de cada moeda. -->
  <div class="painel" data-testid="integrada-painel">
    <PainelCabecalho
      :titulo="t('contas.integradaTitulo')"
      :subtitulo="destino ? `${t('contas.integradaMoedaDestino')}: ${nomeDaMoeda(destino)} (${destino})` : t('contas.integradaDescricao')"
      :direita="t('contas.integradaNumContas', { n: (contas ?? []).length })"
    >
      <NuxtLink class="btn btn--pequeno" to="/contas">{{ t('contas.verContas') }}</NuxtLink>
      <BotoesPdf :gerar="gerarPdf" :nome="nomeAnalise('integrada')" :desativado="!totais.length" recolhido />
    </PainelCabecalho>

    <Carregando v-if="pending && !contas" />
    <p v-else-if="!totais.length" class="cartao vazio">{{ t('contas.semContasAnalise') }}</p>
    <template v-else>
      <!-- Património total (com uma moeda escolhida). -->
      <div v-if="destino && resultado" class="painel-indicadores">
        <div class="painel-indicador" data-testid="integrada-patrimonio">
          <span class="painel-indicador__rotulo">{{ t('contas.integradaPatrimonio') }} ({{ destino }})</span>
          <span class="painel-indicador__valor" :class="resultado.total < 0 && 'tom--negativo'" data-testid="integrada-total">
            {{ formatarDinheiro(resultado.total, destino) }}
          </span>
          <dl class="painel-indicador__linhas">
            <div class="painel-indicador__linha">
              <dt>{{ t('painel.contas') }}</dt>
              <dd>{{ (contas ?? []).length }}</dd>
            </div>
          </dl>
        </div>
      </div>
      <p v-if="destino && resultado?.semTaxa.length" class="aviso aviso--info" data-testid="integrada-falta-taxa">
        {{ t('contas.integradaFaltaTaxa', { moedas: resultado.semTaxa.join(', ') }) }}
      </p>

      <section data-testid="integrada-totais">
        <h3 class="painel-seccao">{{ t('contas.integradaTotaisMoeda') }}</h3>
        <div class="painel-indicadores">
          <div v-for="linha in totais" :key="linha.sigla" class="painel-indicador" :data-testid="`integrada-moeda-${linha.sigla}`">
            <span class="painel-indicador__rotulo">{{ linha.moeda }} ({{ linha.sigla }})</span>
            <span class="painel-indicador__valor" :class="linha.total < 0 && 'tom--negativo'">
              {{ formatarDinheiro(linha.total, linha.sigla) }}
            </span>
            <dl class="painel-indicador__linhas">
              <div class="painel-indicador__linha">
                <dt>{{ t('painel.contas') }}</dt>
                <dd>{{ linha.contas }}</dd>
              </div>
              <template v-if="destino && linha.sigla !== destino">
                <div class="painel-indicador__linha">
                  <dt>{{ t('contas.integradaTaxa') }}</dt>
                  <dd>{{ taxasDoForm[linha.sigla] != null ? `1 ${destino} = ${formatarTaxa(taxasDoForm[linha.sigla]!)} ${linha.sigla}` : '—' }}</dd>
                </div>
                <div class="painel-indicador__linha">
                  <dt>{{ t('contas.integradaEm', { moeda: destino }) }}</dt>
                  <!-- Resultado da conversão (a verde), quando há taxa. -->
                  <dd v-if="convertidoDe(linha.sigla) !== null" class="tom--positivo" :data-testid="`integrada-convertido-${linha.sigla}`">
                    ≈ {{ formatarDinheiro(convertidoDe(linha.sigla), destino) }}
                  </dd>
                  <dd v-else>—</dd>
                </div>
              </template>
            </dl>
          </div>
        </div>
      </section>

      <section class="cartao" data-testid="integrada-conversao">
        <h3 class="painel-seccao">{{ t('contas.integradaConverter') }}</h3>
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
        <!-- Um par por moeda das contas: [moeda de destino] ⇄ [moeda das contas]. -->
        <div
          v-for="linha in origens"
          :key="linha.sigla"
          class="par-cambio"
          :data-testid="`par-${linha.sigla}`"
        >
          <div class="par-cambio__campos">
            <template v-for="(lado, i) in lados(linha.sigla)" :key="lado.chave">
              <button
                v-if="i === 1"
                class="par-cambio__trocar"
                type="button"
                :aria-label="t('contas.integradaTrocar')"
                :title="t('contas.integradaTrocar')"
                :data-testid="`trocar-${linha.sigla}`"
                @click="pares[linha.sigla]!.invertido = !pares[linha.sigla]!.invertido"
              >
                ⇄
              </button>
              <div class="par-cambio__lado">
                <label :for="lado.id">{{ nomeDaMoeda(lado.moeda) }}</label>
                <div class="par-cambio__campo">
                  <CampoNumero :id="lado.id" v-model="pares[linha.sigla]![lado.chave]" min="0" />
                  <span class="par-cambio__sigla">{{ lado.moeda }}</span>
                </div>
              </div>
            </template>
          </div>
          <small class="fraco">
            <template v-if="taxasDoForm[linha.sigla] != null">
              1 {{ destino }} = {{ formatarTaxa(taxasDoForm[linha.sigla]!) }} {{ linha.sigla }}
              · 1 {{ linha.sigla }} = {{ formatarTaxa(1 / taxasDoForm[linha.sigla]!) }} {{ destino }}
            </template>
            <template v-else>{{ t('contas.integradaSemTaxa', { moeda: nomeDaMoeda(linha.sigla) }) }}</template>
            <template v-if="guardadas[linha.sigla]">
              · {{ t('contas.integradaGuardadaEm', { data: formatarDataHoraUtc(guardadas[linha.sigla]!.atualizado_em) }) }}
            </template>
          </small>
        </div>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aGuardar || !alteradas.length" data-testid="integrada-guardar">
            {{ aGuardar ? t('comum.aGuardar') : t('contas.integradaGuardarTaxas') }}
          </button>
        </div>
      </form>

          <div class="tabela-scroll" tabindex="0" role="region" :aria-label="t('contas.integradaConverter')">
            <table class="tabela tabela--painel" data-testid="integrada-tabela">
              <thead>
                <tr>
                  <th>{{ t('comum.moeda') }}</th>
                  <th class="tabela__num">{{ t('painel.contas') }}</th>
                  <th class="tabela__num">{{ t('comum.total') }}</th>
                  <th class="tabela__num">{{ t('contas.integradaTaxa') }}</th>
                  <th class="tabela__num">{{ t('contas.integradaEm', { moeda: destino }) }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="linha in resultado.linhas" :key="linha.sigla">
                  <td>{{ linha.moeda }} ({{ linha.sigla }})</td>
                  <td class="tabela__num">{{ linha.contas }}</td>
                  <td class="tabela__num">{{ formatarDinheiro(linha.total, linha.sigla) }}</td>
                  <td class="tabela__num">{{ linha.taxa === null ? '—' : `1 ${destino} = ${formatarTaxa(linha.taxa)} ${linha.sigla}` }}</td>
                  <td class="tabela__num">{{ linha.convertido === null ? '—' : formatarDinheiro(linha.convertido, destino) }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>{{ t('contas.integradaPatrimonio') }} ({{ destino }})</td>
                  <td class="tabela__num">{{ (contas ?? []).length }}</td>
                  <td />
                  <td />
                  <td class="tabela__num">{{ formatarDinheiro(resultado.total, destino) }}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </template>
      </section>

      <PainelContas :grupos="gruposPorMoeda" cor-por-tipo />
    </template>
  </div>
</template>

<style scoped>
/* ---------- Análise integrada: pares de câmbio (moeda ⇄ moeda) ---------- */

.par-cambio {
  display: grid;
  gap: var(--espaco-1);
  margin-bottom: var(--espaco-4);
}

.par-cambio__campos {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: end;
  gap: var(--espaco-2);
}

.par-cambio__lado {
  display: grid;
  gap: var(--espaco-1);
  min-width: 0;
}

.par-cambio__lado label {
  font-size: var(--letra-xs);
  color: var(--texto-fraco);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.par-cambio__campo {
  position: relative;
}

.par-cambio__campo input {
  width: 100%;
  padding-right: 3.2rem;
}

.par-cambio__sigla {
  position: absolute;
  right: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  font-weight: 700;
  color: var(--texto-fraco);
  pointer-events: none;
}

.par-cambio__trocar {
  align-self: end;
  height: 2.6rem;
  min-width: 2.6rem;
  border-radius: 999px;
  border: 1px solid var(--borda);
  background: var(--fundo-3);
  color: var(--texto);
  font-size: var(--letra-lg);
  cursor: pointer;
}

.par-cambio__trocar:hover {
  border-color: var(--primaria);
}
</style>
