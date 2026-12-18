<script setup lang="ts">
/**
 * Modal «Resgatar valor» de uma conta de investimento (`/contas`, menu Ações):
 * passa parte (ou todo) o valor atual da carteira para o saldo. Emite
 * `guardado` com a mensagem de sucesso.
 */
import type { Conta } from '~/types/dominio'
import { resgatar } from '~/db/cliente'

const props = defineProps<{ conta: Conta }>()
const emit = defineEmits<{ fechar: []; guardado: [mensagem: string] }>()
const { t } = useI18n()

const valor = ref<number | null>(euroDeCentimos(props.conta.valor_atual))
const erro = ref('')
const aProcessar = ref(false)
const variacao = computed(() => props.conta.valor_atual - props.conta.valor_investido)

async function guardar() {
  if (aProcessar.value) return
  erro.value = ''
  const centimos = paraCentimos(valor.value)
  if (centimos <= 0) {
    erro.value = t('contas.erroResgateZero')
    return
  }
  if (centimos > props.conta.valor_atual) {
    erro.value = t('contas.erroResgateExcede')
    return
  }
  aProcessar.value = true
  try {
    await resgatar({ id_conta: props.conta.id_conta, data: dataHoje(), valor: centimos })
    emit('guardado', t('contas.valorResgatado'))
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="modal-fundo" @click.self="!aProcessar && emit('fechar')">
      <form class="modal" role="dialog" aria-modal="true" @submit.prevent="guardar">
        <h2>{{ t('contas.resgatarValor') }}</h2>
        <p class="fraco">{{ conta.nome }}</p>

        <div class="grelha grelha--categorias modal-resgatar__resumo">
          <div class="indicador">
            <span class="indicador__rotulo">{{ t('contas.valorInvestido') }}</span>
            <span class="indicador__valor">{{ formatarDinheiro(conta.valor_investido, conta.sigla_da_moeda) }}</span>
          </div>
          <div class="indicador">
            <span class="indicador__rotulo">{{ t('contas.valorAtual') }}</span>
            <span class="indicador__valor">{{ formatarDinheiro(conta.valor_atual, conta.sigla_da_moeda) }}</span>
          </div>
          <div class="indicador">
            <span class="indicador__rotulo">{{ t('contas.variacao') }}</span>
            <span class="indicador__valor" :class="variacao >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'">
              {{ setaVariacao(variacao) }}
              {{ formatarDinheiro(Math.abs(variacao), conta.sigla_da_moeda) }}
            </span>
          </div>
        </div>

        <div class="campo">
          <label for="valor-resgate-input">
            {{ t('contas.valorResgatar', { sigla: conta.sigla_da_moeda }) }}
          </label>
          <CampoNumero id="valor-resgate-input" v-model="valor" min="0.01" :max="euroDeCentimos(conta.valor_atual)" />
          <small class="fraco">
            {{ t('contas.maximoResgate', { valor: formatarDinheiro(conta.valor_atual, conta.sigla_da_moeda) }) }}
            {{ t('contas.resgatarParteTotal') }}
          </small>
        </div>

        <p v-if="erro" class="aviso aviso--erro">{{ erro }}</p>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aProcessar" :aria-busy="aProcessar">
            {{ aProcessar ? t('comum.aGuardar') : t('contas.resgatar') }}
          </button>
          <button class="btn" type="button" :disabled="aProcessar" @click="emit('fechar')">{{ t('comum.cancelar') }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-resgatar__resumo {
  margin-bottom: var(--espaco-3);
}
</style>
