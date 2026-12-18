<script setup lang="ts">
/**
 * Modal «Atualizar valor atual» da carteira de investimento de uma conta
 * (`/contas`, menu Ações). Emite `guardado` com a mensagem de sucesso.
 */
import type { Conta } from '~/types/dominio'

const props = defineProps<{ conta: Conta }>()
const emit = defineEmits<{ fechar: []; guardado: [mensagem: string] }>()
const { t } = useI18n()
const contas = useRecursos<Conta>('contas')

const valor = ref<number | null>(euroDeCentimos(props.conta.valor_atual))
const erro = ref('')
const aProcessar = ref(false)

async function guardar() {
  // Um toque já está a guardar: ignora os seguintes (evita gravar duas vezes).
  if (aProcessar.value) return
  erro.value = ''
  aProcessar.value = true
  try {
    await contas.atualizar(props.conta.id_conta, { valor_atual: paraCentimos(valor.value) })
    emit('guardado', t('contas.valorAtualAtualizado'))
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
      <form class="modal" role="dialog" aria-modal="true" data-testid="valor-atual-modal" @submit.prevent="guardar">
        <h2>{{ t('contas.atualizarValorAtual') }}</h2>
        <p class="fraco">{{ conta.nome }}</p>
        <div class="campo">
          <label for="valor-atual-input">
            {{ t('contas.valorAtualSigla', { sigla: conta.sigla_da_moeda }) }}
          </label>
          <CampoNumero id="valor-atual-input" v-model="valor" />
        </div>
        <p v-if="erro" class="aviso aviso--erro">{{ erro }}</p>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aProcessar" :aria-busy="aProcessar">
            {{ aProcessar ? t('comum.aGuardar') : t('comum.salvar') }}
          </button>
          <button class="btn" type="button" :disabled="aProcessar" @click="emit('fechar')">{{ t('comum.cancelar') }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>
