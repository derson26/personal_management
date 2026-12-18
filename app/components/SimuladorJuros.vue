<script setup lang="ts">
import type { ContaBase, Desafio } from '~/types/dominio'
import { nomeAnalise } from '~/utils/analise'
import { gerarPdfDesafio } from '~/utils/pdf-desafio'

const { t, lingua } = useI18n()

const props = defineProps<{
  moeda: string
  sigla: string
  desafio: Desafio | null
  base: number
  /** O que está nas contas Poupança Normal (não investido). */
  liquido: number
  contas: ContaBase[]
}>()

const desafios = useRecursos<Desafio>('desafios')
const { refresh } = useDados<Desafio>('desafios')

// Pré-requisito ao criar um desafio: conta + plano ativo.
const { garantir } = usePrerequisitos()

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)

// --- formulário: percentagem, data de início e número de anos ---------------
const form = reactive({ percentagem: 10, data_inicio: dataHoje(), anos: 5 })

/** Anos do desafio (1 a 50). */
function anosValidos(valor: unknown): number {
  return Math.min(50, Math.max(1, Math.floor(Number(valor) || 1)))
}

watch(
  () => props.desafio,
  (desafio) => {
    if (desafio) {
      form.percentagem = desafio.percentagem
      form.data_inicio = desafio.data_inicio || desafio.criado_em.slice(0, 10)
      form.anos = desafio.duracao > 0 ? anosValidos(Math.round(desafio.duracao / 12)) : 5
    }
  },
  { immediate: true },
)

/** A data de fim é calculada: data de início + número de anos. */
const dataFim = computed(() => (form.data_inicio ? somarAnos(form.data_inicio, anosValidos(form.anos)) : ''))

/** "Ano 1 - 30 Out 2027": a data em que termina cada ano do desafio. */
function rotuloAno(ano: number): string {
  if (!form.data_inicio) return t('desafios.ano', { ano })
  return t('desafios.anoData', { ano, data: formatarDiaMesAno(somarAnos(form.data_inicio, ano), lingua.value) })
}

const taxas = ref<number[]>([])

/**
 * Um ano está "atingido" quando a sua data (início + n anos) já chegou: a
 * percentagem desse ano deixa de poder ser editada.
 */
function anoAtingido(ano: number): boolean {
  if (!form.data_inicio) return false
  const data = somarAnos(form.data_inicio, ano)
  return !!data && data <= dataHoje()
}

const percentagem = computed(() => props.desafio?.percentagem ?? 0)

/** Recomeça com a percentagem do desafio quando ele muda. */
watch(
  percentagem,
  (pct) => {
    taxas.value = Array.from({ length: anosValidos(form.anos) }, () => pct)
  },
  { immediate: true },
)

/** Ajusta o número de taxas ao mudar os anos (preserva as já editadas). */
watch(
  () => form.anos,
  (novo) => {
    const pct = percentagem.value
    taxas.value = Array.from({ length: anosValidos(novo) }, (_, i) => taxas.value[i] ?? pct)
  },
)

// --- valor inicial (fixo) vs valor atual (reativo) ---------------------------
const valorInicial = computed(() => props.desafio?.valor_base ?? 0)
const valorAtual = computed(() => props.base)

/** Juros compostos: cada ano acumula sobre o valor do ano anterior (valor inicial). */
const linhas = computed(() =>
  simularJurosCompostos(valorInicial.value, taxas.value, percentagem.value),
)

/**
 * Card Variação: o ano em curso (o primeiro cujo acumulado ainda não foi
 * alcançado) e a variação desde o início desse ano. Ao chegar ao acumulado passa
 * ao ano seguinte (variação 0); se o valor descer, volta ao ano anterior.
 */
const emCurso = computed(() => anoEmCurso(linhas.value, valorInicial.value, valorAtual.value))
const variacao = computed(() => emCurso.value?.variacao ?? valorAtual.value - valorInicial.value)
const rotuloVariacao = computed(() => {
  const linha = emCurso.value ? linhas.value[emCurso.value.indice] : undefined
  return linha ? t('desafios.variacaoAno', { ano: rotuloAno(linha.ano) }) : t('desafios.variacao')
})

/**
 * Juros do ano em curso (acumulado do ano − início do ano) e o que falta para os
 * alcançar (acumulado − valor atual; 0 quando já alcançado).
 */
const jurosDoAno = computed(() => {
  const linha = emCurso.value ? linhas.value[emCurso.value.indice] : undefined
  if (!linha) return null
  return { juros: linha.juros, falta: Math.max(0, linha.acumulado - valorAtual.value) }
})

/** Progresso (0 a 1) de cada ano: do acumulado do ano anterior ao deste ano. */
const progressos = computed(() =>
  linhas.value.map((linha, i) =>
    progressoAno(i === 0 ? valorInicial.value : linhas.value[i - 1]!.acumulado, linha.acumulado, valorAtual.value),
  ),
)

/**
 * Bola como barra de progresso: verde até à percentagem alcançada, vermelha no resto.
 * Em andamento as duas cores ficam sempre visíveis (verde entre 15% e 85% da bola):
 * a 99% a parte vermelha teria uma fração de píxel e a bola pareceria toda verde.
 * A percentagem exata está no `title`.
 */
function estiloProgresso(progresso: number): Record<string, string> {
  const visivel = Math.min(0.85, Math.max(0.15, progresso))
  const pct = `${(visivel * 100).toFixed(1)}%`
  return { background: `linear-gradient(to right, var(--ok) ${pct}, var(--erro) ${pct})` }
}

const totalFinal = computed(() => {
  const atual = linhas.value
  return atual.at(-1)?.acumulado ?? valorInicial.value
})

const jurosTotal = computed(() => totalFinal.value - valorInicial.value)

// --- PDF do desafio (Descarregar, Imprimir e Enviar por email) -------------
const tituloPdf = computed(() => `${t('desafios.titulo')} · ${props.moeda} (${props.sigla})`)

async function gerarPdf(): Promise<Uint8Array> {
  const fim = form.data_inicio ? somarAnos(form.data_inicio, anosValidos(form.anos)) : ''
  return await gerarPdfDesafio({
    moeda: props.moeda,
    sigla: props.sigla,
    subtitulo: t('desafios.subtituloPdf', {
      pct: `${String(percentagem.value).replace('.', ',')}%`,
      inicio: form.data_inicio ? formatarDiaMesAno(form.data_inicio, lingua.value) : '—',
      fim: fim ? formatarDiaMesAno(fim, lingua.value) : '—',
    }),
    valorInicial: valorInicial.value,
    valorAtual: valorAtual.value,
    liquido: props.liquido,
    rotuloVariacao: rotuloVariacao.value,
    variacao: variacao.value,
    jurosDoAno: jurosDoAno.value,
    linhas: linhas.value.map((linha, i) => ({ ...linha, rotulo: rotuloAno(linha.ano), progresso: progressos.value[i] ?? 0 })),
    totalFinal: totalFinal.value,
    jurosTotal: jurosTotal.value,
    contas: props.contas,
  })
}

// --- criar/editar o desafio inline ------------------------------------------
async function guardar() {
  erro.value = ''
  sucesso.value = ''
  if (!(form.percentagem > 0)) {
    erro.value = t('desafios.erroPercentagem')
    return
  }
  if (!form.data_inicio) {
    erro.value = t('desafios.erroDataInicio')
    return
  }
  const anos = Math.floor(Number(form.anos))
  if (!(anos >= 1 && anos <= 50)) {
    erro.value = t('desafios.erroAnos')
    return
  }
  const duracao = anos * 12

  // Pré-requisito ao criar: conta + plano ativo.
  if (!props.desafio) {
    const ok = await garantir('desafio')
    if (!ok) return
  }

  // Ao criar usa a poupança atual; ao editar mantém o valor inicial fixo.
  const base = props.desafio ? valorInicial.value : valorAtual.value
  const retorno = Math.round(base * (form.percentagem / 100))

  const corpo = {
    moeda: props.moeda,
    sigla_da_moeda: props.sigla,
    percentagem: Number(form.percentagem),
    data_inicio: form.data_inicio,
    data_fim: somarAnos(form.data_inicio, anos),
    valor_base: base,
    duracao,
    valor_retorno: retorno,
    total_vencimento: base + retorno,
  }

  aProcessar.value = true
  try {
    if (props.desafio) {
      await desafios.atualizar(props.desafio.id_desafio, corpo)
    } else {
      await desafios.criar(corpo)
    }
    await refresh()
    sucesso.value = t('desafios.simulacaoGuardada')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

// --- rebase: atualizar o valor inicial para a poupança atual -----------------
const aRebasar = ref(false)

async function rebasar() {
  if (!props.desafio) return
  erro.value = ''
  sucesso.value = ''
  aProcessar.value = true
  try {
    const retorno = Math.round(valorAtual.value * (percentagem.value / 100))
    await desafios.atualizar(props.desafio.id_desafio, {
      valor_base: valorAtual.value,
      valor_retorno: retorno,
      total_vencimento: valorAtual.value + retorno,
    })
    await refresh()
    aRebasar.value = false
    sucesso.value = t('desafios.rebasarSucesso')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}
</script>

<template>
  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ moeda }} <span class="badge">{{ sigla }}</span></h2>
      <BotoesPdf
        v-if="desafio"
        :gerar="gerarPdf"
        :nome="nomeAnalise(`desafio-${sigla}`)"
        :email="tituloPdf"
      />
    </div>

    <Avisos :erro="erro" :sucesso="sucesso" />

    <form @submit.prevent="guardar">
      <div class="linha">
        <div class="campo">
          <label :for="`desafio-pct-${sigla}`">{{ t('desafios.percentagemAlvo') }}</label>
          <CampoNumero
            :id="`desafio-pct-${sigla}`"
            v-model="form.percentagem"
            min="0.01"
          />
        </div>
        <div class="campo">
          <label :for="`desafio-data-${sigla}`">{{ t('desafios.dataInicio') }}</label>
          <input :id="`desafio-data-${sigla}`" v-model="form.data_inicio" type="date" />
        </div>
        <div class="campo">
          <label :for="`simular-anos-${sigla}`">{{ t('desafios.numeroAnos') }}</label>
          <input
            :id="`simular-anos-${sigla}`"
            v-model.number="form.anos"
            type="number"
            min="1"
            max="50"
            step="1"
          />
        </div>
      </div>
      <small v-if="dataFim" class="fraco" data-testid="desafio-data-fim">
        {{ t('desafios.dataFimAuto', { data: formatarDiaMesAno(dataFim, lingua) }) }}
      </small>

      <div class="acoes acoes--desafio" style="margin-top: 0.5rem">
        <button class="btn btn--primario" type="submit" :disabled="aProcessar">
          {{ aProcessar ? t('comum.aGuardar') : desafio ? t('comum.guardarAlteracoes') : t('desafios.criarSimulacao') }}
        </button>
        <button
          v-if="desafio"
          class="btn"
          type="button"
          :disabled="aProcessar"
          @click="aRebasar = true"
        >
          {{ t('desafios.rebasar') }}
        </button>
      </div>
    </form>

    <template v-if="desafio">
      <div class="grelha" style="margin-top: 0.75rem">
        <div class="indicador indicador--desafio">
          <span class="indicador__rotulo">{{ t('desafios.valorInicial') }}</span>
          <span class="indicador__valor">{{ formatarDinheiro(valorInicial, sigla) }}</span>
          <small class="fraco">{{ t('desafios.valorInicialInfo') }}</small>
        </div>
        <div class="indicador indicador--desafio">
          <span class="indicador__rotulo">{{ t('desafios.valorAtual') }}</span>
          <span class="indicador__valor">{{ formatarDinheiro(valorAtual, sigla) }}</span>
          <span class="indicador__rotulo" style="margin-top: 0.5rem">{{ t('desafios.valorLiquido') }}</span>
          <span class="indicador__valor" data-testid="desafio-liquido">{{ formatarDinheiro(liquido, sigla) }}</span>
          <small class="fraco">{{ t('desafios.valorLiquidoInfo') }}</small>
        </div>
        <div class="indicador indicador--desafio">
          <span class="indicador__rotulo" data-testid="desafio-variacao-rotulo">{{ rotuloVariacao }}</span>
          <span
            data-testid="desafio-variacao"
            class="indicador__valor"
            :class="variacao >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'"
          >
            {{ setaVariacao(variacao) }}
            {{ formatarDinheiro(Math.abs(variacao), sigla) }}
          </span>
          <!-- Juros do mesmo ano e o que falta para os alcançar. -->
          <template v-if="jurosDoAno">
            <div class="variacao__linha" data-testid="desafio-juros-ano">
              <span class="variacao__rotulo">{{ t('desafios.jurosDoAno') }}</span>
              <strong>{{ formatarDinheiro(jurosDoAno.juros, sigla) }}</strong>
            </div>
            <div class="variacao__linha" data-testid="desafio-falta">
              <span class="variacao__rotulo">{{ t('desafios.faltaJuros') }}</span>
              <strong :class="jurosDoAno.falta > 0 ? 'tom--negativo' : 'tom--positivo'">
                {{ jurosDoAno.falta > 0 ? formatarDinheiro(jurosDoAno.falta, sigla) : t('desafios.jurosAlcancados') }}
              </strong>
            </div>
          </template>
        </div>
      </div>


      <div class="juros">
        <div v-for="(linha, i) in linhas" :key="linha.ano" class="juros__ano">
          <div class="juros__topo">
            <span class="juros__rotulo" data-testid="desafio-ano">{{ rotuloAno(linha.ano) }}</span>
            <span class="juros__taxa-campo">
              <!--
                Verde: objetivo do ano conseguido (valor atual ≥ acumulado). Vermelho: ainda
                nada do caminho do ano. Verde e vermelho (barra de progresso): em andamento.
              -->
              <span
                v-if="progressos[i]! >= 1"
                class="objetivo objetivo--conseguido"
                role="img"
                data-testid="objetivo-conseguido"
                :aria-label="t('desafios.objetivoConseguido')"
                :title="t('desafios.objetivoConseguido')"
              />
              <span
                v-else-if="progressos[i]! > 0"
                class="objetivo"
                :style="estiloProgresso(progressos[i]!)"
                role="img"
                data-testid="objetivo-em-andamento"
                :aria-label="t('desafios.objetivoEmAndamento', { pct: Math.floor(progressos[i]! * 100) })"
                :title="t('desafios.objetivoEmAndamento', { pct: Math.floor(progressos[i]! * 100) })"
              />
              <span
                v-else
                class="objetivo objetivo--por-alcancar"
                role="img"
                data-testid="objetivo-por-alcancar"
                :aria-label="t('desafios.objetivoPorAlcancar')"
                :title="t('desafios.objetivoPorAlcancar')"
              />
              <CampoNumero
                v-model="taxas[i]"
                :disabled="i === 0 || anoAtingido(linha.ano)"
                class="juros__taxa"
                data-testid="desafio-taxa"
                :aria-label="t('desafios.taxaAno', { ano: linha.ano })"
                :title="
                  anoAtingido(linha.ano)
                    ? t('desafios.anoAtingido')
                    : i === 0
                      ? t('desafios.percentagemDefinida')
                      : ''
                "
              />
              <span>%</span>
            </span>
          </div>
          <div class="juros__detalhe">
            <span>{{ t('desafios.juros', { valor: formatarDinheiro(linha.juros, sigla) }) }}</span>
            <span>{{ t('desafios.acumulado', { valor: formatarDinheiro(linha.acumulado, sigla) }) }}</span>
          </div>
        </div>
      </div>

      <div class="grelha" style="margin-top: 0.75rem">
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('desafios.totalFinal') }}</span>
          <span class="indicador__valor">{{ formatarDinheiro(totalFinal, sigla) }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('desafios.jurosAcumulados') }}</span>
          <span
            class="indicador__valor"
            :class="jurosTotal >= 0 ? 'indicador__valor--ok' : 'indicador__valor--erro'"
          >
            {{ formatarDinheiro(jurosTotal, sigla) }}
          </span>
        </div>
      </div>

      <!-- Por último: as contas, com o valor disponível e a carteira de investimento. -->
      <ul class="contas-desafio">
        <li v-for="conta in contas" :key="conta.id_conta" data-testid="desafio-conta">
          {{ conta.nome }} {{ formatarDinheiro(conta.base, sigla) }}
          <!-- Sempre visível: pode ser a totalidade da conta ou 0 €. -->
          <span class="conta-valor conta-valor--disponivel">
            - {{ t('desafios.valorDisponivel', { valor: formatarDinheiro(conta.disponivel, sigla) }) }}
          </span>
          <span v-if="conta.carteira" class="conta-valor conta-valor--carteira">
            - {{ t('desafios.valorCarteira', { valor: formatarDinheiro(conta.carteira, sigla) }) }}
          </span>
        </li>
      </ul>
    </template>
  </section>

  <!-- Modal: rebase -->
  <div v-if="aRebasar" class="modal-fundo" @click.self="aRebasar = false">
    <div class="modal">
      <h2>{{ t('desafios.rebasar') }}</h2>
      <p class="fraco">{{ t('desafios.rebasarDescricao') }}</p>
      <div class="indicador">
        <span class="indicador__rotulo">{{ t('desafios.valorAtual') }}</span>
        <span class="indicador__valor">{{ formatarDinheiro(valorAtual, sigla) }}</span>
      </div>
      <div class="acoes" style="margin-top: 1rem">
        <button class="btn btn--primario" type="button" :disabled="aProcessar" @click="rebasar">
          {{ t('comum.confirmar') }}
        </button>
        <button class="btn" type="button" @click="aRebasar = false">{{ t('comum.cancelar') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/*
 * Bola antes da percentagem: verde (conseguido), vermelha (por alcançar) ou, em
 * andamento, uma barra de progresso verde/vermelha (estilo inline).
 */
.objetivo {
  display: inline-block;
  width: 0.8rem;
  height: 0.8rem;
  border-radius: 50%;
  flex-shrink: 0;
  overflow: hidden;
}

.objetivo--conseguido {
  background: var(--ok);
}

/* Bola vermelha: objetivo do ano ainda não alcançado. */
.objetivo--por-alcancar {
  background: var(--erro);
}

/* Cada conta do desafio numa caixa com borda, para não se misturarem. */
.contas-desafio {
  list-style: none;
  margin: 0.75rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  color: var(--texto-fraco);
  font-size: var(--letra-sm);
}

.contas-desafio li {
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--borda);
  border-radius: 10px;
}

/* Juros do ano em curso e o que falta, no cartão da variação. */
.variacao__linha {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  margin-top: 0.4rem;
  font-size: var(--letra-sm);
}

.variacao__linha:first-of-type {
  margin-top: 0.6rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--borda);
}

.variacao__rotulo {
  color: var(--texto-fraco);
}

/* Valor disponível e carteira de investimento, por baixo de cada conta (mais pequeno). */
.conta-valor {
  display: block;
  font-size: var(--letra-xs);
}

.conta-valor--disponivel {
  color: var(--ok);
}

/* Carteira de investimento em destaque (índigo claro, legível no tema escuro). */
.conta-valor--carteira {
  color: #a5b4fc;
  font-weight: 600;
}
</style>
