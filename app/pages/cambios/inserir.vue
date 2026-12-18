<script setup lang="ts">
/**
 * Inserir câmbios: N linhas «1 [moeda] = [valor] [moeda]», com Adicionar e
 * Remover. Um par que já exista (num sentido ou no outro) é atualizado, não
 * duplicado, e fica gravado no sentido em que o utilizador o escreveu. Com
 * `?id=` edita esse câmbio. Depois de guardar abre o Ver com os câmbios
 * guardados em destaque (`?guardados=<ids>`).
 */
import type { TaxaCambio } from '~/types/dominio'
import { arredondarTaxa, procurarCambio } from '~/utils/cambios'

const { t } = useI18n()
const route = useRoute()
const { moedas } = useMoedas()
const { sigla: siglaAtiva } = useMoedaAtiva()

const { data: taxas } = useDados<TaxaCambio>('taxas-cambio')
const recurso = useRecursos<TaxaCambio>('taxas-cambio')

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

type Linha = { chave: number; de: string; valor: number | null; para: string }
let proximaChave = 1
function novaLinha(): Linha {
  const de = siglaAtiva.value || MOEDA_PADRAO
  return { chave: proximaChave++, de, valor: null, para: de === 'USD' ? 'EUR' : 'USD' }
}
const linhas = ref<Linha[]>([novaLinha()])

const erro = ref('')
const sucesso = ref('')
const aGuardar = ref(false)

// Editar: carrega o câmbio escolhido.
watch(
  [id, taxas],
  () => {
    if (id.value === null) return
    const taxa = (taxas.value ?? []).find((l) => l.id_taxa === id.value)
    if (!taxa) return
    linhas.value = [{ chave: proximaChave++, de: taxa.sigla_destino, valor: taxa.valor, para: taxa.sigla_moeda }]
  },
  { immediate: true },
)

function adicionar() {
  linhas.value.push(novaLinha())
}

function remover(chave: number) {
  linhas.value = linhas.value.filter((l) => l.chave !== chave)
}

/** O par desta linha já está guardado (noutro câmbio)? */
function existente(linha: Linha) {
  const encontrado = procurarCambio(taxas.value, linha.de, linha.para)
  return encontrado && encontrado.linha.id_taxa !== id.value ? encontrado : null
}

async function guardar() {
  erro.value = ''
  sucesso.value = ''
  if (!linhas.value.length) {
    erro.value = t('cambios.erroNenhum')
    return
  }
  const pares = new Set<string>()
  for (const linha of linhas.value) {
    if (!linha.de || !linha.para || linha.de === linha.para) {
      erro.value = t('cambios.erroMoedas')
      return
    }
    if (!(Number(linha.valor) > 0)) {
      erro.value = t('cambios.erroValor', { de: linha.de, para: linha.para })
      return
    }
    const par = [linha.de, linha.para].sort().join('|')
    if (pares.has(par)) {
      erro.value = t('cambios.erroRepetido', { de: linha.de, para: linha.para })
      return
    }
    pares.add(par)
  }

  aGuardar.value = true
  try {
    const guardados: number[] = []
    for (const linha of linhas.value) {
      const valor = Number(linha.valor)
      // Grava sempre no sentido escrito («1 de = valor para»), mesmo quando o par já
      // existia ao contrário: assim o Ver mostra-o tal como foi inserido.
      const corpo = { sigla_destino: linha.de, sigla_moeda: linha.para, valor }
      const outro = existente(linha)
      if (outro) {
        // Já existe (noutro registo): atualiza-o em vez de duplicar.
        if (id.value !== null) await recurso.remover(id.value)
        await recurso.atualizar(outro.linha.id_taxa, corpo)
        guardados.push(outro.linha.id_taxa)
      } else if (id.value !== null) {
        await recurso.atualizar(id.value, corpo)
        guardados.push(id.value)
      } else {
        const criado = await recurso.criar(corpo)
        guardados.push(criado.id_taxa)
      }
    }
    await navigateTo({ path: '/cambios', query: { guardados: guardados.join(',') } })
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aGuardar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? t('cambios.editar') : t('cambios.inserir') }}</h2>
    <p class="fraco">{{ t('cambios.ajudaInserir') }}</p>

    <form @submit.prevent="guardar">
      <div
        v-for="(linha, indice) in linhas"
        :key="linha.chave"
        class="cambio-linha"
        :data-testid="`cambio-linha-${indice}`"
      >
        <div class="cambio-linha__campos">
          <span class="cambio-linha__um">1</span>
          <select :id="`cambio-de-${indice}`" v-model="linha.de" :aria-label="t('cambios.de')">
            <option v-for="item in moedas" :key="item.sigla" :value="item.sigla">
              {{ item.sigla }} — {{ item.moeda }}
            </option>
          </select>
          <span class="cambio-linha__igual">=</span>
          <CampoNumero
            :id="`cambio-valor-${indice}`"
            v-model="linha.valor"
            min="0"
            :aria-label="t('cambios.valor')"
            :placeholder="t('cambios.valorPlaceholder')"
          />
          <select :id="`cambio-para-${indice}`" v-model="linha.para" :aria-label="t('cambios.para')">
            <option v-for="item in moedas" :key="item.sigla" :value="item.sigla">
              {{ item.sigla }} — {{ item.moeda }}
            </option>
          </select>
          <button
            v-if="!emEdicao && linhas.length > 1"
            class="btn btn--pequeno btn--perigo"
            type="button"
            :data-testid="`cambio-remover-${indice}`"
            :aria-label="t('comum.remover')"
            @click="remover(linha.chave)"
          >
            <Icone nome="fechar" />
          </button>
        </div>
        <small v-if="Number(linha.valor) > 0 && linha.de !== linha.para" class="fraco">
          1 {{ linha.para }} = {{ formatarNumero(arredondarTaxa(1 / Number(linha.valor)), 6) }} {{ linha.de }}
        </small>
        <small v-if="existente(linha)" class="fraco" :data-testid="`cambio-existente-${indice}`">
          {{
            t('cambios.jaExiste', {
              cambio: `1 ${linha.de} = ${formatarNumero(existente(linha)!.taxa, 6)} ${linha.para}`,
            })
          }}
        </small>
      </div>

      <Avisos :erro="erro" :sucesso="sucesso" />

      <div class="acoes">
        <button v-if="!emEdicao" class="btn" type="button" data-testid="cambio-adicionar" @click="adicionar">
          + {{ t('cambios.adicionar') }}
        </button>
        <button class="btn btn--primario" type="submit" :disabled="aGuardar">
          {{ aGuardar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('cambios.guardar') }}
        </button>
        <NuxtLink class="btn" to="/cambios">{{ t('cambios.verCambios') }}</NuxtLink>
      </div>
    </form>
  </section>
</template>

<style scoped>
.cambio-linha {
  display: grid;
  gap: 0.25rem;
  padding: 0.75rem 0;
  border-bottom: 1px solid var(--borda);
}
.cambio-linha__campos {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: center;
}
/* Telemóvel: «1 [De] = [valor]» numa linha e «[Para] ✕» na seguinte. */
.cambio-linha__campos > :nth-child(5) {
  grid-column: 2 / 5;
}
.cambio-linha__campos > :nth-child(6) {
  grid-column: 5;
}
.cambio-linha__um,
.cambio-linha__igual {
  font-weight: 600;
}
@media (min-width: 640px) {
  .cambio-linha__campos {
    grid-template-columns: auto minmax(0, 1.4fr) auto minmax(0, 1fr) minmax(0, 1.4fr) auto;
  }
  .cambio-linha__campos > :nth-child(5),
  .cambio-linha__campos > :nth-child(6) {
    grid-column: auto;
  }
}
</style>
