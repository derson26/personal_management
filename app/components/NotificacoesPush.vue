<script setup lang="ts">
/**
 * Ligar/desligar as notificações deste dispositivo. `faixa`: convite curto no topo das
 * mensagens (só enquanto estão desligadas, e pode dispensar-se); sem ela, o cartão
 * completo da página Conta.
 */
const props = defineProps<{ faixa?: boolean }>()
const CHAVE_DISPENSADA = 'pm.notificacoes.dispensada.chamadas'

const { t } = useI18n()
const { online } = useEstadoConexao()
const { estado, ativar, desativar, testar } = useNotificacoes()
const { chamada } = useChamada()
const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const dispensada = ref(false)

try {
  dispensada.value = localStorage.getItem(CHAVE_DISPENSADA) === '1'
} catch {
  // sem armazenamento: mostra sempre
}

const visivel = computed(
  () => !props.faixa || (!dispensada.value && (estado.value === 'desligadas' || estado.value === 'instalar')),
)
const descricao = computed(() => {
  if (estado.value === 'instalar') return t('notificacoes.instalar')
  if (estado.value === 'bloqueadas') return t('notificacoes.bloqueadas')
  if (estado.value === 'indisponivel') return t('notificacoes.indisponivel')
  if (estado.value === 'ligadas') return t('notificacoes.ligadas')
  return t('notificacoes.desligadas')
})

async function mudar(acao: () => Promise<void>) {
  erro.value = sucesso.value = ''
  aProcessar.value = true
  try {
    await acao()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function enviarTeste() {
  await testar()
  sucesso.value = t('notificacoes.testeEnviado')
}

// Ouvir o toque aqui confirma o volume e o som deste dispositivo antes de uma chamada.
const DURACAO_TOQUE_MS = 4000
const aOuvir = ref(false)
let relogioToque: ReturnType<typeof setTimeout> | undefined
function calarToque() {
  clearTimeout(relogioToque)
  // Se entretanto chegou uma chamada, o toque é o dela.
  if (aOuvir.value && chamada.value.fase === 'livre') pararToque()
  aOuvir.value = false
}
function ouvirToque() {
  if (aOuvir.value) return calarToque()
  if (chamada.value.fase !== 'livre') return
  tocarToque('a-receber')
  aOuvir.value = true
  relogioToque = setTimeout(calarToque, DURACAO_TOQUE_MS)
}
onBeforeUnmount(calarToque)

function dispensar() {
  dispensada.value = true
  try {
    localStorage.setItem(CHAVE_DISPENSADA, '1')
  } catch {
    // ignora
  }
}
</script>

<template>
  <div v-if="visivel && faixa" class="faixa" data-testid="notificacoes-faixa">
    <Icone nome="sino" />
    <p>{{ erro || descricao }}</p>
    <button
      v-if="estado === 'desligadas'"
      class="btn btn--pequeno btn--primario"
      type="button"
      :disabled="aProcessar || !online"
      data-testid="notificacoes-ativar"
      @click="mudar(ativar)"
    >
      {{ t('notificacoes.ativar') }}
    </button>
    <button class="faixa__fechar" type="button" :aria-label="t('comum.fechar')" data-testid="notificacoes-dispensar" @click="dispensar">
      <Icone nome="fechar" />
    </button>
  </div>
  <section v-else-if="visivel" class="cartao" data-testid="notificacoes-cartao">
    <h2>{{ t('notificacoes.titulo') }}</h2>
    <Avisos :erro="erro" :sucesso="sucesso" />
    <p class="fraco" data-testid="notificacoes-estado">{{ descricao }}</p>
    <div class="acoes">
      <button
        v-if="estado === 'desligadas'"
        class="btn btn--primario"
        type="button"
        :disabled="aProcessar || !online"
        data-testid="notificacoes-ativar"
        @click="mudar(ativar)"
      >
        {{ t('notificacoes.ativar') }}
      </button>
      <button
        v-else-if="estado === 'ligadas'"
        class="btn"
        type="button"
        :disabled="aProcessar || !online"
        data-testid="notificacoes-desativar"
        @click="mudar(desativar)"
      >
        {{ t('notificacoes.desativar') }}
      </button>
      <button
        v-if="estado === 'ligadas'"
        class="btn"
        type="button"
        :disabled="aProcessar || !online"
        data-testid="notificacoes-testar"
        @click="mudar(enviarTeste)"
      >
        {{ t('notificacoes.testar') }}
      </button>
      <button class="btn" type="button" data-testid="toque-ouvir" @click="ouvirToque">
        {{ t(aOuvir ? 'notificacoes.pararToque' : 'notificacoes.ouvirToque') }}
      </button>
    </div>
    <p class="fraco">{{ t('notificacoes.ajudaToque') }}</p>
  </section>
</template>

<style scoped>
.faixa {
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
  padding: var(--espaco-2) var(--espaco-3);
  border-bottom: 1px solid var(--borda);
  background: var(--fundo-3);
  font-size: var(--letra-sm);
}

.faixa p {
  flex: 1;
  min-width: 0;
  margin: 0;
}

.faixa__fechar {
  flex-shrink: 0;
  padding: var(--espaco-2);
  border: none;
  background: none;
  color: var(--texto-fraco);
  cursor: pointer;
}
</style>
