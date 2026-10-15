<script setup lang="ts">
import type { PercentagensPlano, Plano } from '~/types/dominio'

useHead({ title: 'Planos — Personal Management' })

const planos = useRecursos<Plano>('planos')
const percentagens = useRecursos<PercentagensPlano>('percentagens-plano')

const { data: listaPlanos, refresh: refreshPlanos } = await useFetch<Plano[]>('/api/recursos/planos')
const { data: listaPercentagens, refresh: refreshPercentagens } =
  await useFetch<PercentagensPlano[]>('/api/recursos/percentagens-plano')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

/** Últimas percentagens registadas por mês. */
const percentagensPorMes = computed(() => {
  const mapa: Record<string, PercentagensPlano> = {}
  for (const linha of listaPercentagens.value ?? []) {
    if (!mapa[linha.mes_ano]) mapa[linha.mes_ano] = linha
  }
  return mapa
})

// --- criar plano -----------------------------------------------------------

const form = reactive({
  mes: mesAnoAtual(),
  moeda: 'Euro',
  sigla: 'EUR',
  necessidade: 50,
  lazer: 30,
  poupanca: 20,
})

const soma = computed(() => Number(form.necessidade) + Number(form.lazer) + Number(form.poupanca))

watch(
  () => form.moeda,
  (moeda) => {
    form.sigla = siglaDeMoeda(moeda)
  },
)

async function criarPlano() {
  erro.value = ''
  sucesso.value = ''

  if (!form.mes) {
    erro.value = 'Escolhe o mês do plano.'
    return
  }
  if (Math.abs(soma.value - 100) > 0.001) {
    erro.value = `A soma das percentagens deve ser 100% (está em ${soma.value}%).`
    return
  }

  aProcessar.value = true
  try {
    const mesAno = inputParaMesAno(form.mes)

    await planos.criar({
      mes_ano: mesAno,
      moeda: form.moeda,
      sigla_da_moeda: form.sigla,
      estado: 'Ativo',
    })

    await percentagens.criar({
      mes_ano: mesAno,
      percentagem_necessidade: Number(form.necessidade),
      percentagem_lazer: Number(form.lazer),
      percentagem_poupanca: Number(form.poupanca),
    })

    await desativarOutrosPlanos(mesAno)

    await Promise.all([refreshPlanos(), refreshPercentagens()])
    sucesso.value = `Plano de ${nomeDoMes(mesAno)} criado.`
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

/** Só um plano pode estar Ativo: os restantes passam a Anterior. */
async function desativarOutrosPlanos(mesAnoAtivo: string) {
  const outros = (listaPlanos.value ?? []).filter(
    (plano) => plano.mes_ano !== mesAnoAtivo && plano.estado === 'Ativo',
  )
  for (const plano of outros) {
    await planos.atualizar(plano.mes_ano, { estado: 'Anterior' })
  }
}

// --- ações ----------------------------------------------------------------

async function ativar(mesAno: string) {
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.atualizar(mesAno, { estado: 'Ativo' })
    await desativarOutrosPlanos(mesAno)
    await refreshPlanos()
    sucesso.value = 'Plano ativado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function arquivar(mesAno: string) {
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.atualizar(mesAno, { estado: 'Arquivado' })
    await refreshPlanos()
    sucesso.value = 'Plano arquivado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

async function apagar(mesAno: string) {
  if (!confirm(`Apagar o plano de ${nomeDoMes(mesAno)} e tudo o que depende dele?`)) return
  erro.value = ''
  sucesso.value = ''
  try {
    await planos.remover(mesAno)
    await Promise.all([refreshPlanos(), refreshPercentagens()])
    sucesso.value = 'Plano apagado.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

// --- editar percentagens ---------------------------------------------------

const mesEmEdicao = ref<string | null>(null)
const edicaoPercentagens = reactive({ necessidade: 0, lazer: 0, poupanca: 0 })

const somaEdicao = computed(
  () =>
    Number(edicaoPercentagens.necessidade) +
    Number(edicaoPercentagens.lazer) +
    Number(edicaoPercentagens.poupanca),
)

function abrirEdicaoPercentagens(mesAno: string) {
  const atuais = percentagensPorMes.value[mesAno]
  edicaoPercentagens.necessidade = atuais ? percentagemDeDecimal(atuais.percentagem_necessidade) : 0
  edicaoPercentagens.lazer = atuais ? percentagemDeDecimal(atuais.percentagem_lazer) : 0
  edicaoPercentagens.poupanca = atuais ? percentagemDeDecimal(atuais.percentagem_poupanca) : 0
  mesEmEdicao.value = mesAno
}

async function guardarPercentagens() {
  const mesAno = mesEmEdicao.value
  if (!mesAno) return

  erro.value = ''
  sucesso.value = ''

  if (Math.abs(somaEdicao.value - 100) > 0.001) {
    erro.value = `A soma das percentagens deve ser 100% (está em ${somaEdicao.value}%).`
    return
  }

  const corpo = {
    percentagem_necessidade: Number(edicaoPercentagens.necessidade),
    percentagem_lazer: Number(edicaoPercentagens.lazer),
    percentagem_poupanca: Number(edicaoPercentagens.poupanca),
  }

  try {
    const atuais = percentagensPorMes.value[mesAno]
    if (atuais) {
      await percentagens.atualizar(atuais.id_percentagem_plano, corpo)
    } else {
      await percentagens.criar({ mes_ano: mesAno, ...corpo })
    }
    await refreshPercentagens()
    mesEmEdicao.value = null
    sucesso.value = 'Percentagens atualizadas.'
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

// --- reforçar (duplicar) para outro mês ------------------------------------

const mesAduplicar = ref<string | null>(null)
const novoMes = ref(mesAnoAtual())

async function reforcar(origem: Plano) {
  erro.value = ''
  sucesso.value = ''

  if (!novoMes.value) {
    erro.value = 'Escolhe o mês de destino.'
    return
  }

  const destino = inputParaMesAno(novoMes.value)
  try {
    await planos.criar({
      mes_ano: destino,
      moeda: origem.moeda,
      sigla_da_moeda: origem.sigla_da_moeda,
      estado: 'Ativo',
    })

    const anteriores = percentagensPorMes.value[origem.mes_ano]
    if (anteriores) {
      await percentagens.criar({
        mes_ano: destino,
        percentagem_necessidade: percentagemDeDecimal(anteriores.percentagem_necessidade),
        percentagem_lazer: percentagemDeDecimal(anteriores.percentagem_lazer),
        percentagem_poupanca: percentagemDeDecimal(anteriores.percentagem_poupanca),
      })
    }

    await desativarOutrosPlanos(destino)
    await Promise.all([refreshPlanos(), refreshPercentagens()])
    mesAduplicar.value = null
    sucesso.value = `Plano reforçado para ${nomeDoMes(destino)}.`
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <section>
    <h1>Planos financeiros</h1>
    <p class="fraco">
      Um plano por mês, com a moeda e a divisão em necessidades, lazer e poupança. Só um plano pode
      estar <strong>Ativo</strong> — os anteriores passam a <strong>Anterior</strong>.
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <details class="cartao">
    <summary><strong>Novo plano</strong></summary>
    <form style="margin-top: 0.75rem" @submit.prevent="criarPlano">
      <div class="linha">
        <div class="campo">
          <label for="plano-mes">Mês</label>
          <input id="plano-mes" v-model="form.mes" type="month" required />
        </div>
        <div class="campo">
          <label for="plano-moeda">Moeda</label>
          <select id="plano-moeda" v-model="form.moeda">
            <option v-for="item in MOEDAS" :key="item.sigla" :value="item.moeda">
              {{ item.moeda }} ({{ item.sigla }})
            </option>
          </select>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="plano-necessidade">Necessidades (%)</label>
          <input id="plano-necessidade" v-model.number="form.necessidade" type="number" min="0" max="100" step="0.01" />
        </div>
        <div class="campo">
          <label for="plano-lazer">Lazer (%)</label>
          <input id="plano-lazer" v-model.number="form.lazer" type="number" min="0" max="100" step="0.01" />
        </div>
      </div>

      <div class="campo">
        <label for="plano-poupanca">Poupança (%)</label>
        <input id="plano-poupanca" v-model.number="form.poupanca" type="number" min="0" max="100" step="0.01" />
        <small class="fraco" :class="{ 'indicador__valor--erro': Math.abs(soma - 100) > 0.001 }">
          Soma atual: {{ soma }}%
        </small>
      </div>

      <button class="btn btn--primario" type="submit" :disabled="aProcessar">
        {{ aProcessar ? 'A criar…' : 'Criar plano' }}
      </button>
    </form>
  </details>

  <section class="cartao">
    <h2>Planos registados</h2>
    <ul v-if="listaPlanos?.length" class="lista">
      <li v-for="plano in listaPlanos" :key="plano.mes_ano" class="cartao">
        <div class="cartao__topo">
          <div>
            <strong>{{ nomeDoMes(plano.mes_ano) }}</strong>
            <small class="fraco"> · {{ plano.moeda }} ({{ plano.sigla_da_moeda }})</small>
          </div>
          <span class="badge" :class="CLASSE_ESTADO[plano.estado]">{{ plano.estado }}</span>
        </div>

        <p v-if="percentagensPorMes[plano.mes_ano]" class="etiquetas">
          <span class="badge badge--necessidade">
            Necessidades {{ formatarPercentagem(percentagensPorMes[plano.mes_ano].percentagem_necessidade) }}
          </span>
          <span class="badge badge--lazer">
            Lazer {{ formatarPercentagem(percentagensPorMes[plano.mes_ano].percentagem_lazer) }}
          </span>
          <span class="badge badge--poupanca">
            Poupança {{ formatarPercentagem(percentagensPorMes[plano.mes_ano].percentagem_poupanca) }}
          </span>
        </p>
        <p v-else class="fraco">Sem percentagens definidas.</p>

        <div class="acoes" style="margin-top: 0.6rem">
          <button v-if="plano.estado !== 'Ativo'" class="btn btn--pequeno" @click="ativar(plano.mes_ano)">
            Ativar
          </button>
          <button v-if="plano.estado !== 'Arquivado'" class="btn btn--pequeno" @click="arquivar(plano.mes_ano)">
            Arquivar
          </button>
          <button class="btn btn--pequeno" @click="abrirEdicaoPercentagens(plano.mes_ano)">
            Editar percentagens
          </button>
          <button
            class="btn btn--pequeno"
            @click="mesAduplicar = mesAduplicar === plano.mes_ano ? null : plano.mes_ano"
          >
            Reforçar
          </button>
          <button class="btn btn--pequeno btn--perigo" @click="apagar(plano.mes_ano)">Apagar</button>
        </div>

        <form
          v-if="mesEmEdicao === plano.mes_ano"
          style="margin-top: 0.75rem"
          @submit.prevent="guardarPercentagens"
        >
          <div class="linha">
            <div class="campo">
              <label>Necessidades (%)</label>
              <input v-model.number="edicaoPercentagens.necessidade" type="number" min="0" max="100" step="0.01" />
            </div>
            <div class="campo">
              <label>Lazer (%)</label>
              <input v-model.number="edicaoPercentagens.lazer" type="number" min="0" max="100" step="0.01" />
            </div>
          </div>
          <div class="campo">
            <label>Poupança (%)</label>
            <input v-model.number="edicaoPercentagens.poupanca" type="number" min="0" max="100" step="0.01" />
            <small class="fraco">Soma atual: {{ somaEdicao }}%</small>
          </div>
          <div class="acoes">
            <button class="btn btn--primario" type="submit">Guardar</button>
            <button class="btn" type="button" @click="mesEmEdicao = null">Cancelar</button>
          </div>
        </form>

        <form
          v-if="mesAduplicar === plano.mes_ano"
          style="margin-top: 0.75rem"
          @submit.prevent="reforcar(plano)"
        >
          <div class="campo">
            <label>Reforçar para o mês</label>
            <input v-model="novoMes" type="month" />
            <small class="fraco">
              Cria um novo plano com a mesma moeda e percentagens deste mês, e ativa-o.
            </small>
          </div>
          <div class="acoes">
            <button class="btn btn--primario" type="submit">Reforçar</button>
            <button class="btn" type="button" @click="mesAduplicar = null">Cancelar</button>
          </div>
        </form>
      </li>
    </ul>
    <p v-else class="vazio">Ainda não há planos. Cria o primeiro acima.</p>
  </section>
</template>
