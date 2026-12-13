<script setup lang="ts">
import type {
  Conta,
  Gasto,
  Movimento,
  PercentagensPlano,
  Plano,
  Rendimento,
} from '~/types/dominio'
import { calcularPlanos, transferenciasPoupancaPorMes, type TipoCategoria } from '~/utils/plano'
import { gerarPdfAnalise, nomeAnalise, type LinhaAnalise } from '~/utils/analise'
import { composicaoPoupanca } from '~/utils/poupanca-plano'

const { t } = useI18n()

useHead({ title: computed(() => `${t('painel.titulo')} — Personal Management`) })


const { data: planos, pending } = useDados<Plano>('planos')
const { data: percentagens } = useDados<PercentagensPlano>('percentagens-plano')
const { data: gastos } = useDados<Gasto>('gastos')
const { data: rendimentos } = useDados<Rendimento>('rendimentos')
const { data: contas } = useDados<Conta>('contas')
const { data: listaMovimentos } = useDados<Movimento>('movimentos')

// --- Seleção (relatório) ----------------------------------------------------
/** Plano escolhido: «MM-AAAA|SIGLA» (há um plano por mês e por moeda). */
const filtroMesAno = ref('')
const { sigla: siglaAtiva, escolher: escolherMoeda } = useMoedaAtiva()
/**
 * O seletor de plano lista os planos de **todas** as moedas: primeiro os ativos
 * (um por moeda), depois os outros, do mais recente para o mais antigo.
 */
const porMesDesc = (a: Plano, b: Plano) =>
  indiceMesAno(b.mes_ano) - indiceMesAno(a.mes_ano) || a.sigla_da_moeda.localeCompare(b.sigla_da_moeda)
const planosAtivos = computed(() => (planos.value ?? []).filter((p) => p.estado === 'Ativo').sort(porMesDesc))
const outrosPlanos = computed(() => (planos.value ?? []).filter((p) => p.estado !== 'Ativo').sort(porMesDesc))
// Escolher um plano de outra moeda muda também a moeda ativa (seletor de moeda).
watch(filtroMesAno, () => {
  const plano = planoSelecionado.value
  if (plano && plano.sigla_da_moeda !== siglaAtiva.value) escolherMoeda(plano.sigla_da_moeda)
})
// Ao mudar de moeda no seletor, passa para o plano ativo dessa moeda (se houver).
watch(siglaAtiva, (nova) => {
  const plano = planoSelecionado.value
  if (!plano || plano.sigla_da_moeda === nova) return
  filtroMesAno.value = planosAtivos.value.find((p) => p.sigla_da_moeda === nova)?.id_plano ?? ''
})
const modo = ref<'' | 'Relatorio' | 'Rendimento' | 'Gastos' | 'Contas' | 'Plano'>('')

// --- Derivados -------------------------------------------------------------
const planoSelecionado = computed(() =>
  (planos.value ?? []).find((p) => p.id_plano === filtroMesAno.value) ?? null,
)

const mesAnoSelecionado = computed(() => planoSelecionado.value?.mes_ano ?? '')


/** Resumo do plano selecionado (inclui o rendimento transferido do plano anterior). */
const resumoSelecionado = computed(() =>
  calcularPlanos(
    planos.value ?? [],
    percentagens.value ?? [],
    rendimentos.value ?? [],
    gastos.value ?? [],
    transferenciasPoupancaPorMes(listaMovimentos.value ?? [], contas.value ?? []),
  )[filtroMesAno.value] ?? null,
)

const ROTULO_CATEGORIA = {
  Necessidade: 'painel.necessidades',
  Lazer: 'painel.lazer',
  Poupanca: 'painel.poupanca',
} as const satisfies Record<TipoCategoria, string>
const CLASSE_CATEGORIA: Record<TipoCategoria, string> = {
  Necessidade: 'badge--necessidade',
  Lazer: 'badge--lazer',
  Poupanca: 'badge--poupanca',
}

/** Categorias do plano (idêntico à card de "Planos registados"). */
const categoriasDoPlanoSelecionado = computed(() => {
  const resumo = resumoSelecionado.value
  if (!resumo?.categorias.length) return null
  return resumo.categorias.map((c) => ({
    rotulo: t(ROTULO_CATEGORIA[c.tipo]),
    classe: CLASSE_CATEGORIA[c.tipo],
    tipo: c.tipo,
    percentagem: c.percentagem,
    reforco: c.reforco,
    valor: c.base,
    gasto: c.gasto,
    total: c.restante,
    progresso: c.progresso,
  }))
})

const rendimentoTransferido = computed(() => resumoSelecionado.value?.rendimentoTransferido ?? 0)

// --- PDF (Analisar › Contas e Dados do plano) ------------------------------
const linhaVazia: LinhaAnalise = { rotulo: '', detalhe: '', valor: '' }

/** PDF dos dados do plano: rendimento, cada categoria (gasto, reforço, total) e a Poupança. */
async function gerarPdfPlano(): Promise<Uint8Array> {
  const plano = planoSelecionado.value!
  const resumo = resumoSelecionado.value
  const m = (valor: number) => formatarMontante(valor, plano.sigla_da_moeda)
  const linhas: LinhaAnalise[] = [
    { rotulo: t('planos.poupancaRendimentos'), detalhe: '', valor: m(resumo?.rendimentoRegistado ?? 0) },
  ]
  if (rendimentoTransferido.value > 0) {
    linhas.push({ rotulo: t('planos.poupancaTransferido'), detalhe: '', valor: m(rendimentoTransferido.value) })
  }
  linhas.push({ rotulo: t('painel.rendimentoTotal'), detalhe: '', valor: m(resumo?.rendimentoTotal ?? 0), _negrito: '1' })
  for (const c of categoriasDoPlanoSelecionado.value ?? []) {
    linhas.push(linhaVazia)
    if (c.tipo === 'Poupanca') {
      const composicao = composicaoPoupanca(contas.value ?? [], plano.sigla_da_moeda)
      linhas.push(
        { rotulo: t('planos.poupancaAtual'), detalhe: formatarPercentagem(c.percentagem), valor: m(c.valor), _negrito: '1' },
        {
          rotulo: `   ${t('planos.poupancaBase', { pct: formatarPercentagem(c.percentagem), total: m(resumo?.rendimentoTotal ?? 0) })}`,
          detalhe: '',
          valor: '',
        },
        { rotulo: `   ${t('planos.poupancaAtualContas')}`, detalhe: '', valor: m(composicao.poupanca) },
        { rotulo: `   ${t('planos.poupancaAtualInvestimento')}`, detalhe: '', valor: m(composicao.investimento) },
      )
      continue
    }
    linhas.push(
      { rotulo: c.rotulo, detalhe: formatarPercentagem(c.percentagem), valor: m(c.valor), _negrito: '1' },
      { rotulo: `   ${t('painel.gasto')}`, detalhe: '', valor: m(c.gasto) },
      { rotulo: `   ${t('painel.reforco')}`, detalhe: '', valor: m(c.reforco) },
      { rotulo: `   ${t('painel.total')}`, detalhe: '', valor: m(c.total) },
    )
  }
  return await gerarPdfAnalise(
    t('painel.dadosPlano'),
    [
      { rotulo: '', chave: 'rotulo', peso: 3.2 },
      { rotulo: '', chave: 'detalhe', peso: 0.8 },
      { rotulo: '', chave: 'valor', peso: 1.6 },
    ],
    linhas,
    `${nomeDoMes(plano.mes_ano)} · ${plano.moeda} (${plano.sigla_da_moeda}) · ${plano.estado}`,
  )
}
</script>

<template>
  <section>
    <h1>{{ t('painel.titulo') }}</h1>

    <SeletorMoeda />

    <div class="linha">
      <div class="campo">
        <label for="p-plano">{{ t('painel.plano') }}</label>
        <select id="p-plano" v-model="filtroMesAno">
          <option value="" disabled>{{ t('painel.escolhePlano') }}</option>
          <optgroup v-if="planosAtivos.length" :label="t('painel.planosAtivos')">
            <option v-for="plano in planosAtivos" :key="plano.id_plano" :value="plano.id_plano">
              {{ nomeDoMes(plano.mes_ano) }} · {{ plano.sigla_da_moeda }}
            </option>
          </optgroup>
          <optgroup v-if="outrosPlanos.length" :label="t('painel.outrosPlanos')">
            <option v-for="plano in outrosPlanos" :key="plano.id_plano" :value="plano.id_plano">
              {{ nomeDoMes(plano.mes_ano) }} · {{ plano.sigla_da_moeda }}
            </option>
          </optgroup>
        </select>
      </div>
      <div class="campo">
        <label for="p-modo">{{ t('painel.analisar') }}</label>
        <select id="p-modo" v-model="modo">
          <option value="" disabled>{{ t('painel.escolheAnalisar') }}</option>
          <option value="Relatorio">{{ t('painel.relatorio') }}</option>
          <option value="Rendimento">{{ t('painel.rendimento') }}</option>
          <option value="Gastos">{{ t('painel.gastos') }}</option>
          <option value="Contas">{{ t('painel.contas') }}</option>
          <option value="Plano">{{ t('painel.dadosPlano') }}</option>
        </select>
      </div>
    </div>
  </section>

  <Carregando v-if="pending && !planos" />

  <p v-else-if="!planos?.length" class="aviso aviso--erro">
    {{ t('painel.semPlanos') }}
    <NuxtLink to="/planos/inserir">{{ t('painel.criaPrimeiro') }}</NuxtLink>.
  </p>

  <section v-if="planos?.length && !filtroMesAno" class="cartao">
    <p class="vazio">{{ t('painel.nadaSelecionado') }}</p>
  </section>

  <section v-else-if="planoSelecionado && !modo" class="cartao">
    <p class="vazio">{{ t('painel.escolhePretendes') }}</p>
  </section>

  <!-- Relatório: plano, gastos, contas e desafio num só documento, com gráficos. -->
  <RelatorioFinanceiro v-else-if="planoSelecionado && modo === 'Relatorio'" :plano="planoSelecionado" />

  <!--
    Rendimento, Gastos e Contas: o mesmo painel das análises (indicadores, tabelas e
    PDF), do plano escolhido, e por baixo as listas de /rendimentos e /gastos.
  -->
  <template v-else-if="planoSelecionado && modo === 'Rendimento'">
    <PainelRendimentos pagina="painel" :mes="mesAnoSelecionado" />
    <div class="painel-lista">
      <RendimentosLista :mes="mesAnoSelecionado" com-painel />
    </div>
  </template>
  <template v-else-if="planoSelecionado && modo === 'Gastos'">
    <PainelGastos pagina="painel" :mes="mesAnoSelecionado" />
    <div class="painel-lista">
      <GastosLista :mes="mesAnoSelecionado" com-painel />
    </div>
  </template>
  <AnaliseContas v-else-if="planoSelecionado && modo === 'Contas'" painel />

  <section v-else-if="planoSelecionado && modo" class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('painel.dadosPlano') }}</h2>
      <BotoesPdf :gerar="gerarPdfPlano" :nome="nomeAnalise('plano')" />
    </div>

    <template v-if="modo === 'Plano'">
      <div style="display: flex; align-items: flex-start; flex-wrap: wrap; gap: 0.75rem">
        <div class="item__principal" style="flex: 1 1 14rem">
          <span>
            <strong>{{ nomeDoMes(mesAnoSelecionado) }}</strong>
            <small class="fraco">
              · {{ planoSelecionado.moeda }} ({{ planoSelecionado.sigla_da_moeda }})
            </small>
          </span>
        </div>

        <span class="badge" :class="CLASSE_ESTADO[planoSelecionado.estado]">
          {{ planoSelecionado.estado }}
        </span>

        <small v-if="rendimentoTransferido > 0" style="flex-basis: 100%; margin-top: 0.4rem">
          ↪ {{ t('planos.rendimentoTransferido') }}:
          <strong>{{ formatarDinheiro(rendimentoTransferido, planoSelecionado.sigla_da_moeda) }}</strong>
        </small>

        <div
          v-if="categoriasDoPlanoSelecionado"
          class="grelha grelha--pct"
          style="flex-basis: 100%; margin-top: 0.5rem"
        >
          <div
            v-for="categoria in categoriasDoPlanoSelecionado"
            :key="categoria.rotulo"
            class="pct"
            :class="{ 'pct--poupanca': categoria.tipo === 'Poupanca' }"
          >
            <!-- Poupança: cartão próprio (na mesma linha no desktop; empilhado no telemóvel). -->
            <PoupancaAtual
              v-if="categoria.tipo === 'Poupanca'"
              :plano="planoSelecionado"
              :contas="contas ?? []"
              :percentagem="categoria.percentagem"
              :valor="categoria.valor"
              :rendimento-registado="resumoSelecionado?.rendimentoRegistado ?? 0"
              :rendimento-transferido="rendimentoTransferido"
            />
            <template v-else>
              <!-- Cabeçalho: rótulo à esquerda, percentagem à direita e, por baixo, o valor
                   alinhado com a percentagem. -->
              <div class="pct__topo">
                <span class="badge" :class="categoria.classe">{{ categoria.rotulo }}</span>
                <span class="pct__percentagem">{{ formatarPercentagem(categoria.percentagem) }}</span>
              </div>
              <span class="pct__valor">{{ formatarDinheiro(categoria.valor, planoSelecionado.sigla_da_moeda) }}</span>
              <div class="pct__barra" aria-hidden="true">
                <span :style="{ width: `${categoria.progresso}%` }" />
              </div>
              <hr class="pct__traco" />
              <div class="pct__gasto">
                <span class="pct__gasto-rotulo">{{ t('painel.gasto') }}</span>
                <span class="pct__gasto-valor">
                  {{ formatarDinheiro(categoria.gasto, planoSelecionado.sigla_da_moeda) }}
                </span>
              </div>
              <hr class="pct__traco" />
              <div class="pct__reforco">
                <span class="pct__reforco-rotulo">{{ t('painel.reforco') }}</span>
                <span class="pct__reforco-valor">
                  {{ formatarDinheiro(categoria.reforco, planoSelecionado.sigla_da_moeda) }}
                </span>
              </div>
              <hr class="pct__traco" />
              <div class="pct__total">
                <span class="pct__total-rotulo">{{ t('painel.total') }}</span>
                <span
                  class="pct__total-valor"
                  :class="{ 'pct__valor--erro': categoria.total < 0 }"
                >
                  {{ formatarDinheiro(categoria.total, planoSelecionado.sigla_da_moeda) }}
                </span>
              </div>
            </template>
          </div>
        </div>
        <small v-else class="fraco" style="flex-basis: 100%; margin-top: 0.25rem">
          {{ t('painel.semPercentagens') }}
        </small>
      </div>
    </template>

  </section>
</template>
