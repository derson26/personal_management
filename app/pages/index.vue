<script setup lang="ts">
import type {
  Conta,
  Gasto,
  Movimento,
  PercentagensPlano,
  Plano,
  Rendimento,
} from '~/types/dominio'
import { mesNoAno, planoDaMoedaNoAno } from '~/utils/anos'
import { calcularPlanos, transferenciasPoupancaPorMes } from '~/utils/plano'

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
/** Ano escolhido (vazio = todos): o seletor de plano só mostra os planos desse ano. */
const filtroAno = ref('')
const planosDoAno = computed(() => (planos.value ?? []).filter((p) => mesNoAno(p.mes_ano, filtroAno.value)))
/**
 * O seletor de plano lista os planos de **todas** as moedas: primeiro os ativos
 * (um por moeda), depois os outros, do mais recente para o mais antigo.
 */
const porMesDesc = (a: Plano, b: Plano) =>
  indiceMesAno(b.mes_ano) - indiceMesAno(a.mes_ano) || a.sigla_da_moeda.localeCompare(b.sigla_da_moeda)
const planosAtivos = computed(() => planosDoAno.value.filter((p) => p.estado === 'Ativo').sort(porMesDesc))
const outrosPlanos = computed(() => planosDoAno.value.filter((p) => p.estado !== 'Ativo').sort(porMesDesc))
// Escolher um plano de outra moeda muda também a moeda ativa (seletor de moeda).
watch(filtroMesAno, () => {
  const plano = planoSelecionado.value
  if (plano && plano.sigla_da_moeda !== siglaAtiva.value) escolherMoeda(plano.sigla_da_moeda)
})
// Ao mudar de moeda no seletor, passa para o plano ativo dessa moeda (ou, com um
// ano escolhido sem o plano ativo, para o mais recente desse ano).
watch(siglaAtiva, (nova) => {
  const plano = planoSelecionado.value
  if (!plano || plano.sigla_da_moeda === nova) return
  filtroMesAno.value = planoDaMoedaNoAno(planos.value ?? [], nova, filtroAno.value)?.id_plano ?? ''
})
// Ao mudar de ano, um plano de outro ano dá lugar ao desse ano (na mesma moeda).
watch(filtroAno, (ano) => {
  const plano = planoSelecionado.value
  if (!plano || mesNoAno(plano.mes_ano, ano)) return
  filtroMesAno.value = planoDaMoedaNoAno(planos.value ?? [], plano.sigla_da_moeda, ano)?.id_plano ?? ''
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
</script>

<template>
  <section>
    <h1>{{ t('painel.titulo') }}</h1>

    <SeletorMoeda />

    <div class="linha linha--painel">
      <SeletorAno id="p-ano" v-model="filtroAno" :meses="(planos ?? []).map((p) => p.mes_ano)" />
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

  <!-- Dados do plano: o mesmo cartão de /planos, sem os botões. -->
  <CartaoPlano
    v-else-if="planoSelecionado && modo === 'Plano'"
    :plano="planoSelecionado"
    :resumo="resumoSelecionado"
    :contas="contas ?? []"
  />
</template>

<style scoped>
/* Ano, Plano e Analisar: um por linha no telemóvel; a partir de 768 px, os três lado a lado. */
@media (min-width: 768px) {
  .linha--painel {
    grid-template-columns: minmax(0, 11rem) minmax(0, 1fr) minmax(0, 1fr);
  }
}

@media (min-width: 480px) and (max-width: 767px) {
  .linha--painel > :first-child {
    grid-column: 1 / -1;
  }
}
</style>
