<script setup lang="ts">
/**
 * Campos opcionais do país e da bolsa de negociação de uma ação (posição), todos
 * selects encadeados (`app/utils/bolsas.ts`): País da cotação → Nome da Bolsa de
 * Negociação (as bolsas desse país) → Código da Bolsa de Negociação (os códigos
 * dessa bolsa). Com uma só bolsa/código, fica escolhido sozinho. Um valor antigo
 * (texto livre) que não esteja na lista continua como opção, para não se perder.
 * Usado em `FormPosicao.vue` e no formulário de ação de `contas/inserir.vue`.
 * Ids: `<prefixo>-pais`, `<prefixo>-bolsa-nome`, `<prefixo>-bolsa-codigo`.
 */
import { aoEscolherBolsa, aoEscolherPais, bolsasDoPais, codigosDaBolsa, paisesPorRegiao, procurarPais } from '~/utils/bolsas'

const props = defineProps<{ prefixo: string }>()

const pais = defineModel<string | null>('pais', { default: '' })
const bolsaNome = defineModel<string | null>('bolsaNome', { default: '' })
const bolsaCodigo = defineModel<string | null>('bolsaCodigo', { default: '' })

const { t, lingua } = useI18n()

const ids = computed(() => ({
  pais: `${props.prefixo}-pais`,
  nome: `${props.prefixo}-bolsa-nome`,
  codigo: `${props.prefixo}-bolsa-codigo`,
}))

const regioes = computed(() => paisesPorRegiao(lingua.value))
/** País gravado que não está na lista (ex.: «EUA», de antes dos selects). */
const paisAntigo = computed(() => (pais.value && !procurarPais(pais.value) ? pais.value : ''))
/** O valor do select do país: o da lista (mesmo escrito com outros acentos) ou o antigo. */
const paisSelect = computed(() => procurarPais(pais.value)?.pais ?? pais.value ?? '')

const bolsas = computed(() => bolsasDoPais(pais.value))
const bolsaAntiga = computed(() =>
  bolsaNome.value && !bolsas.value.some((b) => b.nome === bolsaNome.value) ? bolsaNome.value : '',
)
const codigos = computed(() => codigosDaBolsa(pais.value, bolsaNome.value))
const codigoAntigo = computed(() =>
  bolsaCodigo.value && !codigos.value.some((c) => c.codigo === bolsaCodigo.value) ? bolsaCodigo.value : '',
)

function escolherPais(evento: Event) {
  const valor = (evento.target as HTMLSelectElement).value
  pais.value = valor
  const resto = aoEscolherPais(valor, bolsaNome.value ?? '', bolsaCodigo.value ?? '')
  bolsaNome.value = resto.bolsaNome
  bolsaCodigo.value = resto.bolsaCodigo
}

function escolherBolsa(evento: Event) {
  const valor = (evento.target as HTMLSelectElement).value
  bolsaNome.value = valor
  bolsaCodigo.value = aoEscolherBolsa(pais.value ?? '', valor, bolsaCodigo.value ?? '')
}

function escolherCodigo(evento: Event) {
  bolsaCodigo.value = (evento.target as HTMLSelectElement).value
}
</script>

<template>
  <div class="linha">
    <div class="campo">
      <label :for="ids.pais">{{ t('contas.paisCotacaoOpcional') }}</label>
      <select :id="ids.pais" :value="paisSelect" @change="escolherPais">
        <option value="">{{ t('contas.escolherPais') }}</option>
        <option v-if="paisAntigo" :value="paisAntigo">{{ paisAntigo }}</option>
        <optgroup v-for="grupo in regioes" :key="grupo.regiao" :label="t(`bolsas.regiao.${grupo.regiao}`)">
          <option v-for="p in grupo.paises" :key="p.valor" :value="p.valor">{{ p.rotulo }}</option>
        </optgroup>
      </select>
    </div>
    <div class="campo">
      <label :for="ids.nome">{{ t('contas.bolsaNomeOpcional') }}</label>
      <select
        :id="ids.nome"
        :value="bolsaNome ?? ''"
        :disabled="!bolsas.length && !bolsaAntiga"
        @change="escolherBolsa"
      >
        <option value="">{{ pais ? t('contas.escolherBolsa') : t('contas.escolherPaisPrimeiro') }}</option>
        <option v-if="bolsaAntiga" :value="bolsaAntiga">{{ bolsaAntiga }}</option>
        <option v-for="bolsa in bolsas" :key="bolsa.nome" :value="bolsa.nome">{{ bolsa.nome }}</option>
      </select>
    </div>
  </div>
  <div class="linha">
    <div class="campo">
      <label :for="ids.codigo">{{ t('contas.bolsaCodigoOpcional') }}</label>
      <select
        :id="ids.codigo"
        :value="bolsaCodigo ?? ''"
        :disabled="!codigos.length && !codigoAntigo"
        @change="escolherCodigo"
      >
        <option value="">{{ bolsaNome ? t('contas.escolherCodigo') : t('contas.escolherBolsaPrimeiro') }}</option>
        <option v-if="codigoAntigo" :value="codigoAntigo">{{ codigoAntigo }}</option>
        <option v-for="c in codigos" :key="c.codigo" :value="c.codigo">
          {{ c.descricao ? `${c.codigo} — ${c.descricao}` : c.codigo }}
        </option>
      </select>
    </div>
  </div>
</template>
