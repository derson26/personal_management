<script setup lang="ts">
import type { Conta } from '~/types/dominio'

useHead({ title: 'Contas — Personal Management' })

const contas = useRecursos<Conta>('contas')
const { data: lista, refresh } = await useFetch<Conta[]>('/api/recursos/contas')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const idEmEdicao = ref<number | null>(null)

const form = reactive({
  nome: '',
  tipo_de_conta: 'Ordem',
  moeda: 'Euro',
  sigla: 'EUR',
  iban_id: '',
  valor: 0,
})

watch(
  () => form.moeda,
  (moeda) => {
    form.sigla = siglaDeMoeda(moeda)
  },
)

const totalPorMoeda = computed(() => {
  const totais: Record<string, number> = {}
  for (const conta of lista.value ?? []) {
    totais[conta.sigla_da_moeda] = (totais[conta.sigla_da_moeda] ?? 0) + conta.valor
  }
  return totais
})

function limparFormulario() {
  idEmEdicao.value = null
  form.nome = ''
  form.tipo_de_conta = 'Ordem'
  form.moeda = 'Euro'
  form.sigla = 'EUR'
  form.iban_id = ''
  form.valor = 0
}

function editar(conta: Conta) {
  idEmEdicao.value = conta.id_conta
  form.nome = conta.nome
  form.tipo_de_conta = conta.tipo_de_conta
  form.moeda = conta.moeda
  form.sigla = conta.sigla_da_moeda
  form.iban_id = conta.iban_id
  form.valor = euroDeCentimos(conta.valor)
}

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

  const corpo = {
    nome: form.nome.trim(),
    tipo_de_conta: form.tipo_de_conta,
    moeda: form.moeda,
    sigla_da_moeda: form.sigla,
    iban_id: form.iban_id.trim(),
    valor: paraCentimos(form.valor),
  }

  aProcessar.value = true
  try {
    if (idEmEdicao.value) {
      await contas.atualizar(idEmEdicao.value, corpo)
      sucesso.value = 'Conta atualizada.'
    } else {
      await contas.criar(corpo)
      sucesso.value = 'Conta criada.'
    }
    limparFormulario()
    await refresh()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function apagar(conta: Conta) {
  if (!confirm(`Apagar a conta “${conta.nome}”?`)) return
  erro.value = ''
  sucesso.value = ''
  try {
    await contas.remover(conta.id_conta)
    if (idEmEdicao.value === conta.id_conta) limparFormulario()
    await refresh()
    sucesso.value = 'Conta apagada.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <section>
    <h1>Contas bancárias</h1>
    <p class="fraco">
      O saldo é atualizado automaticamente quando registas gastos e rendimentos. Editar o valor à mão
      serve apenas para corrigir o saldo inicial.
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="grelha">
      <div v-for="(total, sigla) in totalPorMoeda" :key="sigla" class="indicador">
        <span class="indicador__rotulo">Total {{ sigla }}</span>
        <span class="indicador__valor">{{ formatarDinheiro(total, sigla) }}</span>
      </div>
    </div>
  </section>

  <form class="cartao" @submit.prevent="guardar">
    <h2>{{ idEmEdicao ? 'Editar conta' : 'Nova conta' }}</h2>

    <div class="campo">
      <label for="conta-nome">Nome</label>
      <input id="conta-nome" v-model="form.nome" type="text" placeholder="Conta principal" required />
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
        <select id="conta-moeda" v-model="form.moeda">
          <option v-for="item in MOEDAS" :key="item.sigla" :value="item.moeda">
            {{ item.moeda }} ({{ item.sigla }})
          </option>
        </select>
      </div>
    </div>

    <div class="campo">
      <label for="conta-iban">IBAN / identificador</label>
      <input id="conta-iban" v-model="form.iban_id" type="text" placeholder="PT50…" required />
    </div>

    <div class="campo">
      <label for="conta-valor">Saldo atual (€)</label>
      <input id="conta-valor" v-model.number="form.valor" type="number" step="0.01" />
    </div>

    <div class="acoes">
      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ idEmEdicao ? 'Guardar alterações' : 'Criar conta' }}
      </button>
      <button v-if="idEmEdicao" class="btn" type="button" @click="limparFormulario">Cancelar</button>
    </div>
  </form>

  <section class="cartao">
    <h2>As minhas contas</h2>
    <ul v-if="lista?.length" class="lista">
      <li v-for="conta in lista" :key="conta.id_conta" class="item">
        <span class="item__principal">
          <span>{{ conta.nome }}</span>
          <small>{{ conta.tipo_de_conta }} · {{ conta.iban_id }} · {{ conta.moeda }}</small>
        </span>
        <span class="item__valor">{{ formatarDinheiro(conta.valor, conta.sigla_da_moeda) }}</span>
        <span class="acoes">
          <button class="btn btn--pequeno" @click="editar(conta)">Editar</button>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(conta)">Apagar</button>
        </span>
      </li>
    </ul>
    <p v-else class="vazio">Sem contas criadas.</p>
  </section>
</template>
