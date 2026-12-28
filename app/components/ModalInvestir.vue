<script setup lang="ts">
/**
 * Modal «Investir / reforçar» de uma conta de investimento (`/contas`, menu
 * Ações): passa dinheiro do saldo para a carteira. Emite `guardado` com a
 * mensagem de sucesso.
 */
import type { Conta } from '~/types/dominio'
import { investir } from '~/db/cliente'

const props = defineProps<{ conta: Conta }>()
const emit = defineEmits<{ fechar: []; guardado: [mensagem: string] }>()
const { t } = useI18n()
const { disponivel } = useReservado()

const valor = ref<number | null>(0)
const erro = ref('')
const aProcessar = ref(false)

async function guardar() {
  if (aProcessar.value) return
  erro.value = ''
  aProcessar.value = true
  try {
    await investir({ id_conta: props.conta.id_conta, valor: paraCentimos(valor.value), data: dataHoje() })
    emit('guardado', t('contas.investimentoRegistado'))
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
        <h2>{{ t('contas.atualizarValorInvestido') }}</h2>
        <p class="fraco">{{ conta.nome }}</p>
        <div class="campo">
          <label for="valor-investir-input">
            {{ t('contas.montanteInvestir', { sigla: conta.sigla_da_moeda }) }}
          </label>
          <CampoNumero id="valor-investir-input" v-model="valor" min="0.01" />
          <span class="tom--positivo disponivel-investir" data-testid="disponivel-investir">
            {{ t('contas.disponivelInvestir', { valor: formatarDinheiro(disponivel(conta), conta.sigla_da_moeda) }) }}
          </span>
          <small class="fraco">{{ t('contas.descricaoInvestir') }}</small>
        </div>
        <p v-if="erro" class="aviso aviso--erro">{{ erro }}</p>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aProcessar" :aria-busy="aProcessar">
            {{ aProcessar ? t('comum.aGuardar') : t('contas.atualizarValorInvestido') }}
          </button>
          <button class="btn" type="button" :disabled="aProcessar" @click="emit('fechar')">{{ t('comum.cancelar') }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
/* Modal «Atualizar carteira de investimento»: líquido disponível para investir. */
.disponivel-investir {
  display: block;
  margin-top: var(--espaco-1);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
