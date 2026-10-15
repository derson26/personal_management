<script setup lang="ts">
import type { Conta } from '~/types/dominio'

const route = useRoute()

const contas = useRecursos<Conta>('contas')
const { data: lista } = await useFetch<Conta[]>('/api/recursos/contas')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)

const form = reactive({
  nome: '',
  tipo_de_conta: 'Ordem',
  moeda: 'Euro',
  sigla: 'EUR',
  iban_id: '',
  valor: 0,
  id_conta_mae: '' as string | number,
})

const contasOrdem = computed(() =>
  (lista.value ?? []).filter(
    (conta) => conta.tipo_de_conta === 'Ordem' && conta.id_conta !== id.value,
  ),
)
const semContaOrdem = computed(() => !contasOrdem.value.length)

/** Preenche o formulário quando se edita (?id=). */
watch(
  [id, lista],
  () => {
    const registo = (lista.value ?? []).find((conta) => conta.id_conta === id.value)
    if (!registo) return

    form.nome = registo.nome
    form.tipo_de_conta = registo.tipo_de_conta
    form.moeda = registo.moeda
    form.sigla = registo.sigla_da_moeda
    form.iban_id = registo.iban_id
    form.valor = euroDeCentimos(registo.valor)
    form.id_conta_mae = registo.id_conta_mae ?? ''
  },
  { immediate: true },
)

async function guardar() {
  erro.value = ''
  sucesso.value = ''

  if (!form.nome.trim()) {
    erro.value = 'O nome da conta é obrigatório.'
    return
  }
  if (!form.iban_id.trim()) {
    erro.value = 'O IBAN/identificador é obrigatório.'
    return
  }
  if (form.tipo_de_conta === 'Poupança' && !form.id_conta_mae) {
    erro.value = 'Escolhe a conta à Ordem associada.'
    return
  }

  const corpo = {
    nome: form.nome.trim(),
    tipo_de_conta: form.tipo_de_conta,
    moeda: form.moeda,
    sigla_da_moeda: form.sigla,
    iban_id: form.iban_id.trim(),
    valor: paraCentimos(form.valor),
    id_conta_mae: form.tipo_de_conta === 'Poupança' ? Number(form.id_conta_mae) : null,
  }

  aProcessar.value = true
  try {
    if (id.value !== null) {
      await contas.atualizar(id.value, corpo)
    } else {
      await contas.criar(corpo)
    }
    await navigateTo('/contas')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ emEdicao ? 'Editar conta' : 'Nova conta' }}</h2>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <div class="campo">
        <label for="conta-nome">Nome</label>
        <input id="conta-nome" v-model="form.nome" type="text" placeholder="Conta principal" />
      </div>

      <div class="linha">
        <div class="campo">
          <label for="conta-tipo">Tipo de conta</label>
          <select id="conta-tipo" v-model="form.tipo_de_conta">
            <option v-for="tipo in TIPOS_DE_CONTA" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="conta-moeda">Moeda</label>
          <select
            id="conta-moeda"
            v-model="form.moeda"
            @change="form.sigla = siglaDeMoeda(form.moeda)"
          >
            <option v-for="item in MOEDAS" :key="item.sigla" :value="item.moeda">
              {{ item.moeda }} ({{ item.sigla }})
            </option>
          </select>
        </div>
      </div>

      <div v-if="form.tipo_de_conta === 'Poupança'" class="campo">
        <label for="conta-mae">Conta à Ordem associada</label>
        <select id="conta-mae" v-model="form.id_conta_mae">
          <option value="" disabled>Escolhe a conta à Ordem</option>
          <option v-for="conta in contasOrdem" :key="conta.id_conta" :value="conta.id_conta">
            {{ conta.nome }}
          </option>
        </select>
        <small class="fraco">A conta Poupança fica ligada a uma conta à Ordem.</small>
      </div>

      <p v-if="form.tipo_de_conta === 'Poupança' && semContaOrdem" class="aviso aviso--erro">
        Ainda não existe nenhuma conta à Ordem.
        <NuxtLink to="/contas/inserir">Cria primeiro a conta à Ordem</NuxtLink> e depois a Poupança.
      </p>

      <div class="campo">
        <label for="conta-iban">IBAN / identificador</label>
        <input id="conta-iban" v-model="form.iban_id" type="text" placeholder="PT50…" />
      </div>

      <div class="campo">
        <label for="conta-valor">Saldo atual (€)</label>
        <input id="conta-valor" v-model.number="form.valor" type="number" step="0.01" />
      </div>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          :disabled="aProcessar || (form.tipo_de_conta === 'Poupança' && semContaOrdem)"
        >
          {{ aProcessar ? 'A guardar…' : emEdicao ? 'Guardar alterações' : 'Criar conta' }}
        </button>
        <NuxtLink class="btn" to="/contas">Ver contas</NuxtLink>
      </div>
    </form>
  </section>
</template>
