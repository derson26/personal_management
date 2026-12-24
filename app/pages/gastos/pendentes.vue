<script setup lang="ts">
/** Gastos pendentes de todos os planos e moedas (menu Finanças › Gastos › Pendente). */
import type { Conta, Gasto } from '~/types/dominio'

const { t } = useI18n()
useHead({ title: computed(() => `${t('gastos.pendentesTitulo')} — Personal Management`) })

const { data: contas } = useDados<Conta>('contas')
const { data: pendentes, refresh, pending } = useDados<Gasto>('gastos', { estado: 'Pendente' })
const { apagarGasto, efetuarGasto } = useAcoesGasto()

const contaDe = (gasto: Gasto) => (contas.value ?? []).find((c) => c.id_conta === gasto.id_conta)

async function efetuar(gasto: Gasto) {
  if (await efetuarGasto(gasto, contaDe(gasto))) await refresh()
}
async function eliminar(gasto: Gasto) {
  if (await apagarGasto(gasto)) await refresh()
}
</script>

<template>
  <section class="cartao" data-testid="gastos-pendentes">
    <h2>{{ t('gastos.pendentesTitulo') }}</h2>
    <p class="fraco">{{ t('gastos.pendentesDescricao') }}</p>

    <Carregando v-if="pending && !pendentes" />
    <ul v-else-if="pendentes?.length" class="lista">
      <li v-for="gasto in pendentes" :key="gasto.id_gasto" class="item item--pendente" data-testid="gasto-pendente">
        <span class="item__principal">
          <span>
            {{ gasto.descricao }}
            <span class="badge badge--pendente">{{ t('estado.pendente') }}</span>
          </span>
          <small>
            <span class="badge" :class="CLASSE_TIPO_GASTO[gasto.tipo_de_gasto]">{{ gasto.tipo_de_gasto }}</span>
            {{ gasto.subtipo }} · {{ nomeDoMes(gasto.mes_ano) }} · {{ contaDe(gasto)?.nome ?? '—' }}
            <template v-if="gasto.data"> · {{ formatarData(gasto.data) }}</template>
          </small>
        </span>
        <span class="item__valor item__valor--debito">{{ formatarDinheiro(gasto.valor, gasto.sigla_da_moeda) }}</span>
        <div class="acoes">
          <button class="btn btn--pequeno btn--primario" type="button" data-testid="efetuar-gasto" @click="efetuar(gasto)">
            {{ t('estado.marcarEfetuado') }}
          </button>
          <NuxtLink class="btn btn--pequeno" :to="`/gastos/inserir?id=${gasto.id_gasto}&return=/gastos/pendentes`">
            {{ t('comum.editar') }}
          </NuxtLink>
          <button class="btn btn--pequeno btn--perigo" type="button" data-testid="eliminar-gasto" @click="eliminar(gasto)">
            {{ t('estado.eliminar') }}
          </button>
        </div>
        <div v-if="gasto.inserido_por" class="item__autor">
          <span class="fraco">{{ t('comum.inseridoPor') }}</span>
          <strong>{{ gasto.inserido_por }}</strong>
          <span v-if="gasto.inserido_em" class="fraco">· {{ formatarDataHoraUtc(gasto.inserido_em) }}</span>
        </div>
      </li>
    </ul>
    <p v-else class="vazio" data-testid="pendentes-vazio">{{ t('gastos.semPendentes') }}</p>

    <div class="acoes pendentes__rodape">
      <NuxtLink class="btn" to="/gastos">{{ t('gastos.verGastos') }}</NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.pendentes__rodape {
  margin-top: var(--espaco-3);
}
</style>
