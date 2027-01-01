<script setup lang="ts">
import type { Conta, Lembrete, LembreteGasto, LembreteRendimento, Plano } from '~/types/dominio'
import {
  categoriaDoLembrete,
  detalheDoLembrete,
  filtrarLembretes,
  ordenarLembretes,
  quandoLembrete,
  rotuloTipoLembrete,
  temFiltrosLembretes,
  tipoDoLembrete,
} from '~/utils/lembretes'
import type { FiltrosLembretes } from '~/utils/lembretes'
import { gerarPdfLembretes } from '~/utils/pdf-lembretes'

/**
 * Lembretes de gastos (`/gastos/lembretes`) e de rendimentos (`/rendimentos/lembretes`;
 * menu Finanças › Gastos ou Rendimentos › Lembrete): avisos de gastos fixos (débitos,
 * pagamentos) ou de dinheiro a receber (salário) com a data, por plano. A página lista os
 * lembretes do plano escolhido, com Editar (`?id=`, abre o formulário) e Excluir. Criam-se
 * a partir de um gasto ou rendimento (`useAdicionarLembrete` e `CampoLembrete`) e, só nos
 * gastos, também à mão (abas Ver/Inserir, `?inserir=1`), para gastos futuros. Ao passar um
 * lembrete de gasto a «Pago» escolhe-se a conta e o servidor regista o gasto, ligado ao
 * lembrete; ligado, o estado é o do gasto. Nos rendimentos é igual ao passar a «Recebido»
 * (conta de destino, regista o rendimento). Ao criar um plano novo, o servidor copia para ele
 * os lembretes do plano anterior da mesma moeda (`app/db/lembretes.ts`).
 */
const props = defineProps<{ seccao: 'gastos' | 'rendimentos' }>()

const { t } = useI18n()
const route = useRoute()

/** O que muda entre os gastos e os rendimentos (a secção é fixa em cada página). */
const deRendimentos = props.seccao === 'rendimentos'
const cfg = deRendimentos
  ? {
      recurso: 'lembretes-rendimento',
      titulo: 'lembretes.tituloRendimentos',
      descricao: 'lembretes.descricaoRendimentos',
      dataNota: 'lembretes.dataNotaRendimentos',
      lista: 'lembretes.listaRendimentos',
      pesquisa: 'lembretes.pesquisaPlaceholderRendimentos',
      estado: 'lembretes.estadoRendimentos',
      feito: { valor: 'Recebido', rotulo: 'lembretes.recebido' },
      porFazer: { valor: 'Não Recebido', rotulo: 'lembretes.naoRecebido' },
      verSeccao: 'rendimentos.verRendimentos',
      tipoInicial: 'Salario',
      conta: 'lembretes.contaDestino',
      dataPagamento: 'lembretes.dataRecebimento',
      pagarNota: 'lembretes.receberNota',
      ligadoNota: 'lembretes.ligadoNotaRendimentos',
      aPagar: 'rendimentos.aRegistar',
      registado: 'lembretes.recebidoRegistado',
      erroConta: 'erros.lembreteContaDestino',
      planoNaoAtivo: 'lembretes.planoNaoAtivoRendimentos',
      pdf: 'lembretes-rendimentos',
      classeValor: 'item__valor--credito',
    } as const
  : {
      recurso: 'lembretes-gasto',
      titulo: 'lembretes.titulo',
      descricao: 'lembretes.descricao',
      dataNota: 'lembretes.dataNota',
      lista: 'lembretes.lista',
      pesquisa: 'lembretes.pesquisaPlaceholder',
      estado: 'lembretes.estado',
      feito: { valor: 'Pago', rotulo: 'lembretes.pago' },
      porFazer: { valor: 'Não Pago', rotulo: 'lembretes.naoPago' },
      verSeccao: 'gastos.verGastos',
      tipoInicial: 'Necessidade',
      conta: 'lembretes.conta',
      dataPagamento: 'lembretes.dataPagamento',
      pagarNota: 'lembretes.pagarNota',
      ligadoNota: 'lembretes.ligadoNota',
      aPagar: 'lembretes.aPagar',
      registado: 'lembretes.pagoRegistado',
      erroConta: 'erros.lembreteConta',
      planoNaoAtivo: 'gastos.planoNaoAtivo',
      pdf: 'lembretes',
      classeValor: 'item__valor--debito',
    } as const
const caminho = `/${props.seccao}/lembretes`

const lembretes = useRecursos<Lembrete>(cfg.recurso)
const { data: planos } = useDados<Plano>('planos')
const { data: lista, refresh, pending } = useDados<Lembrete>(cfg.recurso)

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

const id = computed(() => (route.query.id ? Number(route.query.id) : null))
const emEdicao = computed(() => id.value !== null)
/** O formulário está aberto: a editar ou, nos gastos, a inserir à mão. */
const aInserir = computed(() => !emEdicao.value && !deRendimentos && !!route.query.inserir)
const formAberto = computed(() => emEdicao.value || aInserir.value)

const form = reactive({
  /** «MM-AAAA|SIGLA» */
  plano: '',
  tipo: cfg.tipoInicial as string,
  /** Só nos gastos. */
  subtipo: 'Habitação',
  /** Só nos rendimentos «Por Categoria». */
  categoria: '',
  valor: 0 as number | null,
  descricao: '',
  data: '',
  estado: cfg.porFazer.valor as string,
  /** Ao passar a «Pago»/«Recebido»: conta e dia do débito ou do recebimento. */
  id_conta: '' as string | number,
  dataPagamento: '',
})

const { sigla: siglaAtiva } = useMoedaAtiva()

const semPlano = computed(() => !!planos.value && !planos.value.length)
/** Plano da lista; o do formulário é o `form.plano`. */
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
  },
  { immediate: true },
)

// Ao abrir ou fechar o formulário, volta ao topo.
watch(formAberto, () => window.scrollTo({ top: 0 }), { flush: 'post' })
// O lembrete novo começa em branco, no plano da lista.
watch(
  [aInserir, planoLista],
  ([inserir]) => {
    if (!inserir) return
    Object.assign(form, {
      plano: planoLista.value,
      tipo: cfg.tipoInicial,
      subtipo: 'Habitação',
      valor: 0,
      descricao: '',
      data: '',
      estado: cfg.porFazer.valor,
      id_conta: '',
      dataPagamento: '',
    })
  },
  { immediate: true },
)

/** Ligado a um gasto ou rendimento. */
function estaLigado(registo: Lembrete): boolean {
  return ('tipo_de_gasto' in registo ? registo.id_gasto : registo.id_rendimento) != null
}
/** Preenche o formulário ao editar (?id=). */
const lembreteEmEdicao = computed(() => (lista.value ?? []).find((l) => l.id_lembrete === id.value) ?? null)
watch(
  lembreteEmEdicao,
  (registo) => {
    if (!registo) return
    form.plano = `${registo.mes_ano}|${registo.sigla_da_moeda}`
    form.tipo = tipoDoLembrete(registo)
    if ('tipo_de_gasto' in registo) form.subtipo = registo.subtipo
    else form.categoria = registo.categoria ?? ''
    form.valor = euroDeCentimos(registo.valor)
    form.descricao = registo.descricao
    form.data = registo.data
    // Ligado a um rendimento, está sempre recebido.
    form.estado = deRendimentos && estaLigado(registo) ? cfg.feito.valor : (registo.estado ?? cfg.porFazer.valor)
    form.id_conta = ''
    form.dataPagamento = ''
  },
  { immediate: true },
)

/** Ligado: o estado é o do gasto ou rendimento (não se muda aqui). */
const ligado = computed(() => !!lembreteEmEdicao.value && estaLigado(lembreteEmEdicao.value))
/** A passar a «Pago» ou «Recebido»: pede a conta e regista o gasto ou o rendimento. */
const aPagar = computed(
  () =>
    !!lembreteEmEdicao.value &&
    !ligado.value &&
    lembreteEmEdicao.value.estado !== cfg.feito.valor &&
    form.estado === cfg.feito.valor,
)
const { data: contas } = useDados<Conta>('contas')
const planoDoForm = computed(() => (planos.value ?? []).find((p) => p.id_plano === form.plano) ?? null)
const planoInativo = computed(() => !!planoDoForm.value && planoDoForm.value.estado !== 'Ativo')
/** Contas na moeda do plano (nos gastos, as Refeição só pagam alimentação). */
const contasParaPagar = computed(() =>
  (contas.value ?? []).filter(
    (c) =>
      c.sigla_da_moeda === planoDoForm.value?.sigla_da_moeda &&
      (deRendimentos || subtiposDeGastoParaConta(c.tipo_de_conta).includes(form.subtipo)),
  ),
)
const contaEscolhida = computed(() => contasParaPagar.value.find((c) => c.id_conta === Number(form.id_conta)) ?? null)
watch(contasParaPagar, () => {
  if (!contaEscolhida.value) form.id_conta = ''
})
// O débito (ou o recebimento) já aconteceu: por omissão no dia do lembrete, no máximo hoje.
watch(aPagar, (pagar) => {
  if (pagar) form.dataPagamento = form.data && form.data < dataHoje() ? form.data : dataHoje()
})

/** Tipos: como no Inserir (nos gastos sem Poupança, exceto num lembrete antigo que a tenha). */
const tipos = computed<string[]>(() => {
  if (deRendimentos) return [...TIPOS_DE_RENDIMENTO]
  return form.tipo === 'Poupanca' ? [...TIPOS_DE_GASTO_INSERIR, 'Poupanca'] : [...TIPOS_DE_GASTO_INSERIR]
})
const porCategoria = computed(() => deRendimentos && form.tipo === TIPO_RENDIMENTO_POR_CATEGORIA)
function rotuloTipo(tipo: string): string {
  return deRendimentos ? rotuloTipoRendimento(tipo, t) : tipo
}

/** Lembretes do plano escolhido, pela data. */
const doPlano = computed(() =>
  ordenarLembretes((lista.value ?? []).filter((l) => `${l.mes_ano}|${l.sigla_da_moeda}` === planoLista.value)),
)

/** Filtros da lista (pesquisa, tipo, subtipo e quando); a lista, o total e o PDF seguem-nos. */
const filtros = reactive<Required<FiltrosLembretes>>({ pesquisa: '', tipo: '', subtipo: '', quando: '' })
const comFiltros = computed(() => temFiltrosLembretes(filtros))
const filtrados = computed(() => filtrarLembretes(doPlano.value, filtros))
const tiposNosLembretes = computed<string[]>(() => {
  if (deRendimentos) return [...TIPOS_DE_RENDIMENTO]
  const usados = new Set(doPlano.value.map(tipoDoLembrete))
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
  const comum = {
    plano: comFiltros.value
      ? `${nomePlano.value} · ${t('lembretes.filtrados', { n: filtrados.value.length, total: doPlano.value.length })}`
      : nomePlano.value,
    sigla: planoEscolhido.value?.sigla_da_moeda ?? '',
  }
  return deRendimentos
    ? gerarPdfLembretes({ ...comum, seccao: 'rendimentos', lembretes: filtrados.value as LembreteRendimento[] })
    : gerarPdfLembretes({ ...comum, lembretes: filtrados.value as LembreteGasto[] })
}
const nomePdf = computed(() => {
  const p = planoEscolhido.value
  return p ? `${cfg.pdf}-${p.mes_ano}-${p.sigla_da_moeda}.pdf` : `${cfg.pdf}.pdf`
})

function limparMensagens() {
  erro.value = ''
  sucesso.value = ''
}

async function cancelarEdicao() {
  limparMensagens()
  await navigateTo(caminho)
}

async function guardar() {
  erro.value = ''
  sucesso.value = ''
  if (!formAberto.value) return
  const plano = (planos.value ?? []).find((p) => p.id_plano === form.plano)
  if (!plano) {
    erro.value = t('erros.lembretePlano')
    return
  }
  if (porCategoria.value && !form.categoria) {
    erro.value = t('rendimentos.erroCategoria')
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
  if (aPagar.value && !contaEscolhida.value) {
    erro.value = t(cfg.erroConta)
    return
  }
  const corpo = {
    mes_ano: plano.mes_ano,
    moeda: plano.moeda,
    sigla_da_moeda: plano.sigla_da_moeda,
    ...(deRendimentos
      ? { tipo_de_rendimento: form.tipo, categoria: porCategoria.value ? form.categoria : null }
      : { tipo_de_gasto: form.tipo, subtipo: form.subtipo }),
    valor: paraCentimos(form.valor),
    descricao: form.descricao.trim() || (deRendimentos ? rotuloTipo(form.tipo) : form.subtipo),
    data: form.data,
    estado: form.estado,
  }
  aProcessar.value = true
  try {
    const idEditar = id.value
    if (idEditar === null) {
      await lembretes.criar(corpo)
      sucesso.value = t('lembretes.inserido', { descricao: corpo.descricao })
    } else if (aPagar.value) {
      const pagamento = { id_conta: Number(form.id_conta), data: form.dataPagamento || dataHoje() }
      await comOperacao(
        t(cfg.aPagar),
        () => lembretes.atualizar(idEditar, corpo, { pagamento }),
        t(cfg.registado, { descricao: corpo.descricao }),
      )
    } else {
      await lembretes.atualizar(idEditar, corpo)
      sucesso.value = t('lembretes.atualizado')
    }
    // Volta à lista no plano do lembrete, sem filtros que o pudessem esconder.
    planoLista.value = plano.id_plano
    limparFiltros()
    await refresh()
    await navigateTo(caminho)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function excluir(lembrete: Lembrete) {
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
  <nav v-if="!deRendimentos" class="subnav" :aria-label="t(cfg.titulo)" data-testid="lembretes-abas">
    <NuxtLink
      :to="caminho"
      class="subnav__item"
      :class="{ 'subnav__item--ativo': !formAberto }"
      :aria-current="!formAberto ? 'page' : undefined"
      data-testid="lembretes-aba-ver"
      @click="limparMensagens"
    >
      <Icone nome="olho" /> {{ t('nav.ver') }}
    </NuxtLink>
    <NuxtLink
      :to="`${caminho}?inserir=1`"
      class="subnav__item"
      :class="{ 'subnav__item--ativo': aInserir }"
      :aria-current="aInserir ? 'page' : undefined"
      data-testid="lembretes-aba-inserir"
      @click="limparMensagens"
    >
      <Icone nome="mais" /> {{ t('nav.inserir') }}
    </NuxtLink>
  </nav>

  <section v-if="formAberto" class="cartao" data-testid="lembretes-form">
    <h2>{{ emEdicao ? t('lembretes.editar') : t('lembretes.novo') }}</h2>
    <p class="fraco">{{ t(cfg.descricao) }}</p>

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
          <small class="fraco">{{ t(cfg.dataNota) }}</small>
        </div>
      </div>

      <div class="linha">
        <div class="campo">
          <label for="lembrete-tipo">{{ t('comum.tipo') }}</label>
          <select id="lembrete-tipo" v-model="form.tipo">
            <option v-for="tipo in tipos" :key="tipo" :value="tipo">{{ rotuloTipo(tipo) }}</option>
          </select>
        </div>
        <div v-if="porCategoria" class="campo">
          <label for="lembrete-categoria">{{ t('rendimentos.categoria') }}</label>
          <select id="lembrete-categoria" v-model="form.categoria" required>
            <option value="" disabled>{{ t('rendimentos.escolherCategoria') }}</option>
            <option v-for="categoria in CATEGORIAS_RENDIMENTO" :key="categoria" :value="categoria">
              {{ t(CHAVE_CATEGORIA[categoria]!) }}
            </option>
          </select>
        </div>
        <div v-if="!deRendimentos" class="campo">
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
          <input
            id="lembrete-descricao"
            v-model="form.descricao"
            type="text"
            :placeholder="deRendimentos ? t('rendimentos.placeholderSalario') : 'Renda da casa'"
          />
        </div>
      </div>

      <div v-if="emEdicao" class="linha">
        <div class="campo">
          <label for="lembrete-estado">{{ t(cfg.estado) }}</label>
          <select id="lembrete-estado" v-model="form.estado" :disabled="ligado">
            <option :value="cfg.porFazer.valor">{{ t(cfg.porFazer.rotulo) }}</option>
            <option :value="cfg.feito.valor">{{ t(cfg.feito.rotulo) }}</option>
          </select>
          <small v-if="ligado" class="fraco" data-testid="lembrete-ligado">{{ t(cfg.ligadoNota) }}</small>
        </div>
      </div>

      <div v-if="aPagar" class="linha" data-testid="lembrete-pagamento">
        <div class="campo">
          <label for="lembrete-conta">{{ t(cfg.conta) }}</label>
          <select id="lembrete-conta" v-model="form.id_conta" required>
            <option value="" disabled>{{ t('comum.escolherConta') }}</option>
            <optgroup
              v-for="grupo in agruparContasPorTipo(contasParaPagar)"
              :key="grupo.tipo"
              :label="NOMES_TIPO_CONTA[grupo.tipo] ?? grupo.tipo"
            >
              <option v-for="conta in grupo.contas" :key="conta.id_conta" :value="conta.id_conta">
                {{ conta.nome }}<template v-if="ibanVisivel(conta)"> — {{ ibanVisivel(conta) }}</template> ({{ conta.sigla_da_moeda }})
              </option>
            </optgroup>
          </select>
          <SaldoConta :conta="contaEscolhida" />
          <small class="fraco">{{ t(cfg.pagarNota) }}</small>
          <p v-if="contas && planoDoForm && !contasParaPagar.length" class="aviso aviso--erro">
            {{ t('comum.semContaNaMoeda', { moeda: planoDoForm.sigla_da_moeda }) }}
            <NuxtLink to="/contas/inserir">{{ t('comum.criarUmaConta') }}</NuxtLink>
          </p>
        </div>
        <div class="campo">
          <label for="lembrete-data-pagamento">{{ t(cfg.dataPagamento) }}</label>
          <input id="lembrete-data-pagamento" v-model="form.dataPagamento" type="date" :max="dataHoje()" required />
        </div>
      </div>
      <p v-if="aPagar && planoInativo" class="aviso aviso--erro" data-testid="lembrete-plano-inativo">{{ t(cfg.planoNaoAtivo) }}</p>

      <div class="acoes">
        <button
          class="btn btn--primario"
          type="submit"
          data-testid="guardar-lembrete"
          :disabled="aProcessar || semPlano || (aPagar && planoInativo)"
        >
          {{ aProcessar ? t('comum.aGuardar') : emEdicao ? t('comum.guardarAlteracoes') : t('lembretes.inserir') }}
        </button>
        <button v-if="emEdicao" class="btn" type="button" @click="cancelarEdicao">
          {{ t('lembretes.cancelarEdicao') }}
        </button>
        <NuxtLink class="btn" :to="`/${seccao}`">{{ t(cfg.verSeccao) }}</NuxtLink>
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
      <h2>{{ t(cfg.lista, { plano: nomePlano }) }}</h2>
      <BotoesPdf
        recolhido
        :gerar="gerarPdf"
        :nome="nomePdf"
        :email="t(cfg.lista, { plano: nomePlano })"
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

    <div v-if="doPlano.length" class="lembretes-filtros" :class="{ 'lembretes-filtros--3': deRendimentos }" data-testid="lembretes-filtros">
      <div class="campo lembretes-filtros__pesquisa">
        <label for="filtro-lembrete-pesquisa">{{ t('lembretes.pesquisar') }}</label>
        <input
          id="filtro-lembrete-pesquisa"
          v-model="filtros.pesquisa"
          type="search"
          :placeholder="t(cfg.pesquisa)"
          autocomplete="off"
        />
      </div>
      <div class="campo">
        <label for="filtro-lembrete-tipo">{{ t('gastos.filtrarTipo') }}</label>
        <select id="filtro-lembrete-tipo" v-model="filtros.tipo">
          <option value="">{{ t('comum.todos') }}</option>
          <option v-for="tipo in tiposNosLembretes" :key="tipo" :value="tipo">{{ rotuloTipo(tipo) }}</option>
        </select>
      </div>
      <div v-if="!deRendimentos" class="campo">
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

    <p v-if="filtrados.length && planoEscolhido" class="item__valor" :class="cfg.classeValor" data-testid="lembretes-total">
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
          <span class="item__valor" :class="cfg.classeValor" data-testid="lembrete-valor">
            {{ formatarDinheiro(lembrete.valor, lembrete.sigla_da_moeda) }}
          </span>
        </div>
        <div class="lembrete__corpo" data-testid="lembrete-corpo">
          <span class="item__principal lembrete__dados">
            <small>
              <span class="badge" :class="CLASSE_TIPO_GASTO[categoriaDoLembrete(lembrete)]" data-testid="lembrete-tipo">{{ rotuloTipoLembrete(lembrete) }}</span>
              {{ detalheDoLembrete(lembrete) }}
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
            <NuxtLink class="btn btn--pequeno" :to="`${caminho}?id=${lembrete.id_lembrete}`" data-testid="editar-lembrete" @click="limparMensagens">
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
            :class="lembrete.estado === cfg.feito.valor ? 'badge--ativo' : 'badge--pendente'"
            data-testid="lembrete-estado"
          >{{ t(lembrete.estado === cfg.feito.valor ? cfg.feito.rotulo : cfg.porFazer.rotulo) }}</span>
        </div>
      </li>
    </ul>

    <p v-else-if="doPlano.length" class="vazio" data-testid="lembretes-sem-resultados">{{ t('lembretes.semResultados') }}</p>
    <p v-else class="vazio" data-testid="lembretes-vazio">
      {{ t(deRendimentos ? 'lembretes.semLembretes' : 'lembretes.semLembretesGastos') }}
      <NuxtLink :to="`/${seccao}`">{{ t(cfg.verSeccao) }}</NuxtLink>
    </p>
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
  justify-content: flex-end;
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

  .lembretes-filtros--3 {
    grid-template-columns: minmax(0, 1.4fr) repeat(2, minmax(0, 1fr));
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
