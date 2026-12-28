<script setup lang="ts">
import type { EstadoLembreteGasto, LembreteGasto, Plano } from '~/types/dominio'
import { filtrarLembretes, ordenarLembretes, quandoLembrete, temFiltrosLembretes } from '~/utils/lembretes'
import type { FiltrosLembretes } from '~/utils/lembretes'
import { gerarPdfLembretes } from '~/utils/pdf-lembretes'

/**
 * Lembretes de gastos (menu Finanças › Gastos › Lembrete): avisos de gastos fixos
 * (débitos, pagamentos) com a data, por plano. O formulário é como o de Inserir
 * gasto, sem a conta, e a data é a do lembrete. Dois botões fixos por baixo da barra
 * superior: **Ver** (por omissão: os lembretes do plano escolhido, com Editar e
 * Excluir) e **Inserir** (`?inserir=1`, ou `?id=` ao editar). Não mexem em saldos. Ao criar um plano novo, o
 * servidor copia para ele os lembretes do plano anterior da mesma moeda
 * (`app/db/lembretes.ts`).
 */
const { t } = useI18n()
const route = useRoute()

const lembretes = useRecursos<LembreteGasto>('lembretes-gasto')
const { data: planos } = useDados<Plano>('planos')
const { data: lista, refresh, pending } = useDados<LembreteGasto>('lembretes-gasto')

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)
/** O formulário está aberto (Inserir/Editar); senão, a lista (Ver). */
const aInserir = computed(() => emEdicao.value || !!route.query.inserir)

const form = reactive({
  /** «MM-AAAA|SIGLA» */
  plano: '',
  tipo_de_gasto: 'Necessidade',
  subtipo: 'Habitação',
  valor: 0 as number | null,
  descricao: '',
  data: '',
  estado: 'Não Pago' as EstadoLembreteGasto,
})

const { sigla: siglaAtiva } = useMoedaAtiva()

const semPlano = computed(() => !!planos.value && !planos.value.length)
/** Plano da lista (Ver); o do formulário é o `form.plano`. */
const planoLista = ref('')
const planoEscolhido = computed(() => (planos.value ?? []).find((p) => p.id_plano === planoLista.value) ?? null)

// Por omissão: o plano Ativo da moeda escolhida nas páginas (ou outro plano Ativo).
watch(
  [planos, siglaAtiva],
  () => {
    if (planoLista.value) return
    const todos = planos.value ?? []
    const ativos = todos.filter((p) => p.estado === 'Ativo')
    planoLista.value = (ativos.find((p) => p.sigla_da_moeda === siglaAtiva.value) ?? ativos[0] ?? todos[0])?.id_plano ?? ''
    if (!form.plano) form.plano = planoLista.value
  },
  { immediate: true },
)

// Ao trocar entre Ver e Inserir: volta ao topo e o formulário novo começa no plano da lista.
watch(aInserir, (inserir) => {
  if (inserir && !emEdicao.value) form.plano = planoLista.value
  window.scrollTo({ top: 0 })
}, { flush: 'post' })
// Ao sair da edição, o formulário fica limpo (senão «Inserir» duplicava o lembrete).
watch(id, (novo) => {
  if (novo !== null) return
  limpar()
  form.plano = planoLista.value
})

/** Preenche o formulário ao editar (?id=). */
const lembreteEmEdicao = computed(() => (lista.value ?? []).find((l) => l.id_lembrete === id.value) ?? null)
watch(
  lembreteEmEdicao,
  (registo) => {
    if (!registo) return
    form.plano = `${registo.mes_ano}|${registo.sigla_da_moeda}`
    form.tipo_de_gasto = registo.tipo_de_gasto
    form.subtipo = registo.subtipo
    form.valor = euroDeCentimos(registo.valor)
    form.descricao = registo.descricao
    form.data = registo.data
    form.estado = registo.estado ?? 'Não Pago'
  },
  { immediate: true },
)

/** Tipos: como no Inserir gasto (sem Poupança, exceto num lembrete antigo que a tenha). */
const tiposDeGasto = computed<string[]>(() =>
  form.tipo_de_gasto === 'Poupanca' ? [...TIPOS_DE_GASTO_INSERIR, 'Poupanca'] : [...TIPOS_DE_GASTO_INSERIR],
)

/** Lembretes do plano escolhido, pela data. */
const doPlano = computed(() =>
  ordenarLembretes((lista.value ?? []).filter((l) => `${l.mes_ano}|${l.sigla_da_moeda}` === planoLista.value)),
)

/** Filtros da lista (pesquisa, tipo, subtipo e quando); a lista, o total e o PDF seguem-nos. */
const filtros = reactive<Required<FiltrosLembretes>>({ pesquisa: '', tipo: '', subtipo: '', quando: '' })
const comFiltros = computed(() => temFiltrosLembretes(filtros))
const filtrados = computed(() => filtrarLembretes(doPlano.value, filtros))
const tiposNosLembretes = computed(() => {
  const usados = new Set(doPlano.value.map((l) => l.tipo_de_gasto))
  return TIPOS_DE_GASTO.filter((tipo) => TIPOS_DE_GASTO_INSERIR.includes(tipo as never) || usados.has(tipo))
})
function limparFiltros() {
  Object.assign(filtros, { pesquisa: '', tipo: '', subtipo: '', quando: '' })
}
const totalDoPlano = computed(() => filtrados.value.reduce((soma, l) => soma + l.valor, 0))

const CLASSE_QUANDO = {
  hoje: 'lembrete__quando--hoje',
  breve: 'lembrete__quando--breve',
  futuro: '',
  passou: 'lembrete__quando--passou',
} as const
function estadoDoLembrete(data: string): { texto: string; classe: string } {
  const q = quandoLembrete(data)
  return { texto: q.texto, classe: CLASSE_QUANDO[q.estado] }
}

/** Nome do plano escolhido («Dezembro 2026 (EUR)»), para o título e o PDF. */
const nomePlano = computed(() =>
  planoEscolhido.value ? `${nomeDoMes(planoEscolhido.value.mes_ano)} (${planoEscolhido.value.sigla_da_moeda})` : '—',
)

/** PDF dos lembretes do plano escolhido (Descarregar, Imprimir e Enviar por email). */
function gerarPdf() {
  return gerarPdfLembretes({
    plano: comFiltros.value
      ? `${nomePlano.value} · ${t('lembretes.filtrados', { n: filtrados.value.length, total: doPlano.value.length })}`
      : nomePlano.value,
    sigla: planoEscolhido.value?.sigla_da_moeda ?? '',
    lembretes: filtrados.value,
  })
}
const nomePdf = computed(() => {
  const p = planoEscolhido.value
  return p ? `lembretes-${p.mes_ano}-${p.sigla_da_moeda}.pdf` : 'lembretes.pdf'
})

function limpar() {
  form.valor = 0
  form.descricao = ''
  form.data = ''
  form.estado = 'Não Pago'
}

function limparMensagens() {
  erro.value = ''
  sucesso.value = ''
}

async function cancelarEdicao() {
  limparMensagens()
  await navigateTo('/gastos/lembretes')
}

async function guardar() {
  erro.value = ''
  sucesso.value = ''
  const plano = (planos.value ?? []).find((p) => p.id_plano === form.plano)
  if (!plano) {
    erro.value = t('erros.lembretePlano')
    return
  }
  if (paraCentimos(form.valor) <= 0) {
    erro.value = t('comum.erroValorZero')
    return
  }
  if (!form.data) {
    erro.value = t('erros.lembreteData')
    return
  }
  const corpo = {
    mes_ano: plano.mes_ano,
    moeda: plano.moeda,
    sigla_da_moeda: plano.sigla_da_moeda,
    tipo_de_gasto: form.tipo_de_gasto,
    subtipo: form.subtipo,
    valor: paraCentimos(form.valor),
    descricao: form.descricao.trim() || form.subtipo,
    data: form.data,
    estado: form.estado,
  }
  aProcessar.value = true
  try {
    if (id.value !== null) {
      await lembretes.atualizar(id.value, corpo)
      sucesso.value = t('lembretes.atualizado')
    } else {
      await lembretes.criar(corpo)
      sucesso.value = t('lembretes.inserido', { descricao: corpo.descricao })
    }
    limpar()
    // Abre o Ver no plano do lembrete, sem filtros que o pudessem esconder.
    planoLista.value = plano.id_plano
    limparFiltros()
    await refresh()
    await navigateTo('/gastos/lembretes')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function excluir(lembrete: LembreteGasto) {
  if (!(await confirmar(t('lembretes.confirmarExcluir', { descricao: lembrete.descricao })))) return
  erro.value = ''
  sucesso.value = ''
  try {
    await lembretes.remover(lembrete.id_lembrete)
    sucesso.value = t('lembretes.excluido')
    await refresh()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}
</script>

<template>
  <nav class="subnav" :aria-label="t('lembretes.titulo')" data-testid="lembretes-abas">
    <NuxtLink
      to="/gastos/lembretes"
      class="subnav__item"
      :class="{ 'subnav__item--ativo': !aInserir }"
      :aria-current="!aInserir ? 'page' : undefined"
      data-testid="lembretes-aba-ver"
      @click="limparMensagens"
    >
      <Icone nome="olho" /> {{ t('nav.ver') }}
    </NuxtLink>
    <NuxtLink
      to="/gastos/lembretes?inserir=1"
      class="subnav__item"
      :class="{ 'subnav__item--ativo': aInserir }"
      :aria-current="aInserir ? 'page' : undefined"
      data-testid="lembretes-aba-inserir"
      @click="limparMensagens"
    >
      <Icone nome="mais" /> {{ t('nav.inserir') }}
    </NuxtLink>
  </nav>

  <section v-if="aInserir" class="cartao" data-testid="lembretes-form">
    <h2>{{ emEdicao ? t('lembretes.editar') : t('lembretes.novo') }}</h2>
    <p class="fraco">{{ t('lembretes.descricao') }}</p>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <p v-if="semPlano" class="aviso aviso--erro">
      {{ t('lembretes.semPlano') }}
      <NuxtLink to="/planos/inserir">{{ t('comum.criarPlanoMes') }}</NuxtLink>
    </p>

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label for="lembrete-plano">{{ t('comum.mes') }}</label>
          <select id="lembrete-plano" v-model="form.plano">
            <option value="" disabled>{{ t('comum.escolherMes') }}</option>
            <option v-for="plano in planos" :key="plano.id_plano" :value="plano.id_plano">
              {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }}){{ plano.estado !== 'Ativo' ? ` — ${plano.estado}` : '' }}
            </option>
          </select>
        </div>
        <div class="campo">
          <label for="lembrete-data">{{ t('lembretes.data') }}</label>
          <input id="lembrete-data" v-model="form.data" type="date" required />
          <small class="fraco">{{ t('lembretes.dataNota') }}</small>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="lembrete-tipo">{{ t('comum.tipo') }}</label>
          <select id="lembrete-tipo" v-model="form.tipo_de_gasto">
            <option v-for="tipo in tiposDeGasto" :key="tipo" :value="tipo">{{ tipo }}</option>
          </select>
        </div>
        <div class="campo">
          <label for="lembrete-subtipo">{{ t('comum.subtipo') }}</label>
          <select id="lembrete-subtipo" v-model="form.subtipo">
            <option v-for="subtipo in SUBTIPOS_DE_GASTO" :key="subtipo" :value="subtipo">{{ subtipo }}</option>
          </select>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="lembrete-valor">{{ t('comum.valorEuro') }}</label>
          <CampoNumero id="lembrete-valor" v-model="form.valor" min="0.01" />
        </div>
        <div class="campo">
          <label for="lembrete-descricao">{{ t('comum.descricao') }}</label>
          <input id="lembrete-descricao" v-model="form.descricao" type="text" placeholder="Renda da casa" />
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="lembrete-estado">{{ t('lembretes.estado') }}</label>
          <select id="lembrete-estado" v-model="form.estado">
            <option value="Não Pago">{{ t('lembretes.naoPago') }}</option>
            <option value="Pago">{{ t('lembretes.pago') }}</option>
          </select>
        </div>
      </div>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          data-testid="inserir-lembrete"
          :disabled="aProcessar || semPlano"
        >
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('lembretes.inserir') }}
        </button>
        <button v-if="emEdicao" class="btn" type="button" @click="cancelarEdicao">
          {{ t('lembretes.cancelarEdicao') }}
        </button>
        <NuxtLink class="btn" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
      </div>
    </form>
  </section>

  <section v-else class="cartao" data-testid="lembretes-lista">
    <Avisos :erro="erro" :sucesso="sucesso" />
    <p v-if="semPlano" class="aviso aviso--erro">
      {{ t('lembretes.semPlano') }}
      <NuxtLink to="/planos/inserir">{{ t('comum.criarPlanoMes') }}</NuxtLink>
    </p>
    <div class="lembretes__topo">
      <h2>{{ t('lembretes.lista', { plano: nomePlano }) }}</h2>
      <BotoesPdf
        recolhido
        :gerar="gerarPdf"
        :nome="nomePdf"
        :email="t('lembretes.lista', { plano: nomePlano })"
        :desativado="!planoEscolhido || !filtrados.length"
      />
    </div>

    <div v-if="planos?.length" class="campo">
      <label for="lembretes-plano">{{ t('lembretes.plano') }}</label>
      <select id="lembretes-plano" v-model="planoLista">
        <option v-for="plano in planos" :key="plano.id_plano" :value="plano.id_plano">
          {{ nomeDoMes(plano.mes_ano) }} ({{ plano.sigla_da_moeda }}){{ plano.estado !== 'Ativo' ? ` — ${plano.estado}` : '' }}
        </option>
      </select>
    </div>

    <div v-if="doPlano.length" class="lembretes-filtros" data-testid="lembretes-filtros">
      <div class="campo lembretes-filtros__pesquisa">
        <label for="filtro-lembrete-pesquisa">{{ t('lembretes.pesquisar') }}</label>
        <input
          id="filtro-lembrete-pesquisa"
          v-model="filtros.pesquisa"
          type="search"
          :placeholder="t('lembretes.pesquisaPlaceholder')"
          autocomplete="off"
        />
      </div>
      <div class="campo">
        <label for="filtro-lembrete-tipo">{{ t('gastos.filtrarTipo') }}</label>
        <select id="filtro-lembrete-tipo" v-model="filtros.tipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="tipo in tiposNosLembretes" :key="tipo" :value="tipo">{{ tipo }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-lembrete-subtipo">{{ t('gastos.filtrarSubtipo') }}</label>
        <select id="filtro-lembrete-subtipo" v-model="filtros.subtipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="subtipo in SUBTIPOS_DE_GASTO" :key="subtipo" :value="subtipo">{{ subtipo }}</option>
        </select>
      </div>
      <div class="campo">
        <label for="filtro-lembrete-quando">{{ t('lembretes.quando') }}</label>
        <select id="filtro-lembrete-quando" v-model="filtros.quando">
          <option value="">{{ t('comum.todos') }}</option>
          <option value="porVir">{{ t('lembretes.porVir') }}</option>
          <option value="passados">{{ t('lembretes.passados') }}</option>
        </select>
      </div>
    </div>
    <div v-if="comFiltros && doPlano.length" class="lembretes-filtros__estado">
      <span class="fraco" data-testid="lembretes-filtrados">
        {{ t('lembretes.filtrados', { n: filtrados.length, total: doPlano.length }) }}
      </span>
      <button class="btn btn--pequeno" type="button" data-testid="limpar-filtros-lembretes" @click="limparFiltros">
        {{ t('lembretes.limparFiltros') }}
      </button>
    </div>

    <p v-if="filtrados.length && planoEscolhido" class="item__valor item__valor--debito" data-testid="lembretes-total">
      {{ t('comum.total') }}: {{ formatarDinheiro(totalDoPlano, planoEscolhido.sigla_da_moeda) }}
    </p>

    <Carregando v-if="pending && !lista" />

    <ul v-else-if="filtrados.length" class="lista">
      <li
        v-for="lembrete in filtrados"
        :key="lembrete.id_lembrete"
        class="item lembrete"
        data-testid="lembrete"
      >
        <div class="lembrete__cabecalho" data-testid="lembrete-cabecalho">
          <span class="lembrete__descricao"><Icone nome="sino" /> {{ lembrete.descricao }}</span>
          <span class="item__valor item__valor--debito" data-testid="lembrete-valor">
            {{ formatarDinheiro(lembrete.valor, lembrete.sigla_da_moeda) }}
          </span>
        </div>
        <div class="lembrete__corpo" data-testid="lembrete-corpo">
          <span class="item__principal lembrete__dados">
            <small>
              <span class="badge" :class="CLASSE_TIPO_GASTO[lembrete.tipo_de_gasto]">{{ lembrete.tipo_de_gasto }}</span>
              {{ lembrete.subtipo }}
            </small>
            <small class="lembrete__data">
              <strong data-testid="lembrete-data">{{ formatarData(lembrete.data) }}</strong>
              <span
                class="lembrete__quando"
                :class="estadoDoLembrete(lembrete.data).classe"
                data-testid="lembrete-quando"
              >{{ estadoDoLembrete(lembrete.data).texto }}</span>
            </small>
          </span>
          <div class="acoes">
            <NuxtLink class="btn btn--pequeno" :to="`/gastos/lembretes?id=${lembrete.id_lembrete}`" data-testid="editar-lembrete" @click="limparMensagens">
              {{ t('comum.editar') }}
            </NuxtLink>
            <button class="btn btn--pequeno btn--perigo" type="button" data-testid="excluir-lembrete" @click="excluir(lembrete)">
              {{ t('lembretes.excluir') }}
            </button>
          </div>
        </div>
        <div class="item__autor lembrete__rodape" data-testid="lembrete-rodape">
          <span v-if="lembrete.inserido_por" class="lembrete__autor">
            <span class="fraco">{{ t('comum.inseridoPor') }}</span>
            <strong>{{ lembrete.inserido_por }}</strong>
          </span>
          <span
            class="badge lembrete__estado"
            :class="lembrete.estado === 'Pago' ? 'badge--ativo' : 'badge--pendente'"
            data-testid="lembrete-estado"
          >{{ lembrete.estado === 'Pago' ? t('lembretes.pago') : t('lembretes.naoPago') }}</span>
        </div>
      </li>
    </ul>

    <p v-else-if="doPlano.length" class="vazio" data-testid="lembretes-sem-resultados">{{ t('lembretes.semResultados') }}</p>
    <p v-else class="vazio" data-testid="lembretes-vazio">{{ t('lembretes.semLembretes') }}</p>
  </section>
</template>

<style scoped>
/* Cartão em três partes separadas por um traço (como os cards dos gastos): cabeçalho
   (descrição e valor), corpo (dados e botões) e rodapé (quem inseriu e Pago/Não Pago).
   O valor, o Excluir e o Pago/Não Pago ficam encostados à margem direita. */
.lembrete {
  flex-direction: column;
  align-items: stretch;
}

.lembrete__cabecalho {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--espaco-3);
}

.lembrete__descricao {
  min-width: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.lembrete__corpo {
  display: flex;
  flex-direction: column;
  gap: var(--espaco-3);
  padding-top: var(--espaco-3);
  border-top: 2px dashed var(--borda);
}

.lembrete__dados {
  flex: none;
  gap: var(--espaco-2);
}

.lembrete__corpo > .acoes {
  flex-wrap: nowrap;
  justify-content: space-between;
}

@media (min-width: 640px) {
  .lembrete__corpo {
    flex-direction: row;
    align-items: center;
  }

  .lembrete__dados {
    flex: 1;
  }
}

/* Rodapé: quem inseriu à esquerda e Pago/Não Pago no canto direito (o nome quebra
   linha na sua coluna). */
.lembrete__rodape {
  flex-wrap: nowrap;
  flex-basis: auto;
  gap: var(--espaco-3);
  margin-top: 0;
  padding-top: var(--espaco-3);
  border-top-width: 2px;
}

.lembrete__autor {
  min-width: 0;
}

.lembrete__autor > strong {
  margin-left: var(--espaco-1);
}

.lembrete__estado {
  flex-shrink: 0;
  margin-left: auto;
  white-space: nowrap;
}

/* Filtros da lista de lembretes: pesquisa a toda a largura no telemóvel; a partir
   de 640 px, tudo numa linha. */
.lembretes-filtros {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 var(--espaco-3);
  align-items: end;
  margin-top: var(--espaco-3);
}

.lembretes-filtros > * {
  min-width: 0;
}

.lembretes-filtros__pesquisa {
  grid-column: 1 / -1;
}

@media (min-width: 640px) {
  .lembretes-filtros {
    grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr));
  }

  .lembretes-filtros__pesquisa {
    grid-column: auto;
  }
}

.lembretes-filtros__estado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--espaco-2);
  margin-bottom: var(--espaco-2);
}
</style>
