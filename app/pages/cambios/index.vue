<script setup lang="ts">
/**
 * Ver câmbios: todas as taxas de câmbio do utilizador («1 EUR = 0,92569 USD»),
 * com o inverso e a data da última alteração; Editar e Remover.
 */
import type { TaxaCambio } from '~/types/dominio'
import { arredondarTaxa } from '~/utils/cambios'

const { t } = useI18n()

const { data: taxas, pending } = useDados<TaxaCambio>('taxas-cambio')
const recurso = useRecursos<TaxaCambio>('taxas-cambio')
const erro = ref('')

const lista = computed(() =>
  [...(taxas.value ?? [])].sort(
    (a, b) => a.sigla_destino.localeCompare(b.sigla_destino) || a.sigla_moeda.localeCompare(b.sigla_moeda),
  ),
)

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

    <Avisos :erro="erro" />
    <p v-if="!pending && !lista.length" class="fraco" data-testid="cambios-vazio">
      {{ t('cambios.vazio') }}
    </p>
    <ul v-else class="lista" data-testid="lista-cambios">
      <li v-for="taxa in lista" :key="taxa.id_taxa" class="item" data-testid="cambio">
        <span class="item__principal">
          <span data-testid="cambio-texto">{{ texto(taxa.sigla_destino, taxa.valor, taxa.sigla_moeda) }}</span>
          <small>
            {{ texto(taxa.sigla_moeda, arredondarTaxa(1 / taxa.valor), taxa.sigla_destino) }}
            · {{ t('cambios.atualizadoEm', { data: formatarDataHoraUtc(taxa.atualizado_em) }) }}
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
