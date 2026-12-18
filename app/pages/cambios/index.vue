<script setup lang="ts">
/**
 * Ver câmbios: todas as taxas de câmbio do utilizador («1 EUR = 0,92569 USD»),
 * com o inverso e a data da última alteração; Editar e Remover. Os acabados de
 * guardar (`?guardados=<ids>`) aparecem primeiro e em destaque; os câmbios com
 * uma moeda que não está em nenhuma conta nem ação ficam assinalados.
 */
import type { Conta, PosicaoInvestimento, TaxaCambio } from '~/types/dominio'
import { arredondarTaxa } from '~/utils/cambios'

const { t } = useI18n()

const route = useRoute()
const { data: taxas, pending } = useDados<TaxaCambio>('taxas-cambio')
const { data: contas } = useDados<Conta>('contas')
const { data: posicoes } = useDados<PosicaoInvestimento>('posicoes-investimento')
const recurso = useRecursos<TaxaCambio>('taxas-cambio')
const erro = ref('')

/** Câmbios acabados de guardar no Inserir. */
const guardados = computed(
  () =>
    new Set(
      String(route.query.guardados ?? '')
        .split(',')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
)

const lista = computed(() =>
  [...(taxas.value ?? [])].sort(
    (a, b) =>
      Number(guardados.value.has(b.id_taxa)) - Number(guardados.value.has(a.id_taxa)) ||
      a.sigla_destino.localeCompare(b.sigla_destino) ||
      a.sigla_moeda.localeCompare(b.sigla_moeda),
  ),
)

/** Moedas das contas e das ações (as que precisam de câmbio). */
const moedasEmUso = computed(() => {
  const siglas = new Set<string>()
  for (const conta of contas.value ?? []) siglas.add(conta.sigla_da_moeda)
  for (const posicao of posicoes.value ?? []) if (posicao.sigla_da_moeda) siglas.add(posicao.sigla_da_moeda)
  return siglas
})

/** Moedas deste câmbio que não estão em nenhuma conta nem ação. */
function semUso(taxa: TaxaCambio): string[] {
  if (!contas.value) return []
  return [taxa.sigla_destino, taxa.sigla_moeda].filter((s) => !moedasEmUso.value.has(s))
}

function texto(de: string, valor: number, para: string): string {
  return `1 ${de} = ${formatarNumero(valor, 6)} ${para}`
}

async function remover(taxa: TaxaCambio) {
  if (!(await confirmar(t('cambios.confirmarRemover', { cambio: texto(taxa.sigla_destino, taxa.valor, taxa.sigla_moeda) })))) {
    return
  }
  erro.value = ''
  try {
    await recurso.remover(taxa.id_taxa)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <section class="cartao">
    <div class="extrato__barra">
      <h2 style="margin: 0">
        {{ t('cambios.lista') }}
        <span class="badge" data-testid="total-cambios">{{ lista.length }}</span>
      </h2>
      <NuxtLink class="btn btn--primario btn--pequeno" to="/cambios/inserir">{{ t('cambios.inserir') }}</NuxtLink>
    </div>

    <Avisos
      :erro="erro"
      :sucesso="guardados.size ? t('cambios.guardados', { n: guardados.size }) : ''"
    />
    <Carregando v-if="pending && !taxas" />
    <p v-else-if="!pending && !lista.length" class="fraco" data-testid="cambios-vazio">
      {{ t('cambios.vazio') }}
    </p>
    <ul v-else class="lista" data-testid="lista-cambios">
      <li
        v-for="taxa in lista"
        :key="taxa.id_taxa"
        class="item"
        :class="{ 'item--destaque': guardados.has(taxa.id_taxa) }"
        data-testid="cambio"
        :data-guardado="guardados.has(taxa.id_taxa) ? '1' : undefined"
      >
        <span class="item__principal">
          <span data-testid="cambio-texto">{{ texto(taxa.sigla_destino, taxa.valor, taxa.sigla_moeda) }}</span>
          <small>
            {{ texto(taxa.sigla_moeda, arredondarTaxa(1 / taxa.valor), taxa.sigla_destino) }}
            · {{ t('cambios.atualizadoEm', { data: formatarDataHoraUtc(taxa.atualizado_em) }) }}
          </small>
          <small v-if="semUso(taxa).length" class="fraco" data-testid="cambio-sem-uso">
            <Icone nome="aviso" /> {{ t('cambios.semUso', { moedas: semUso(taxa).join(', ') }) }}
          </small>
        </span>
        <div class="acoes">
          <NuxtLink class="btn btn--pequeno" :to="`/cambios/inserir?id=${taxa.id_taxa}`">
            {{ t('comum.editar') }}
          </NuxtLink>
          <button class="btn btn--pequeno btn--perigo" type="button" @click="remover(taxa)">
            {{ t('comum.remover') }}
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.item--destaque {
  outline: 2px solid var(--ok);
}
</style>
