<script setup lang="ts">
/**
 * Lista de transferências pendentes, com «Marcar como efetuado», Editar e Eliminar.
 * Usada em `/contas/pendentes` (todas) e no extrato de cada conta (`idConta`: o
 * valor aparece do lado dessa conta, com sinal). Não mexem em saldos até serem
 * efetuadas.
 */
import type { Conta, TransferenciaPendente } from '~/types/dominio'
import { efetuarTransferencia } from '~/db/cliente'

const props = defineProps<{ pendentes: TransferenciaPendente[]; contas: Conta[]; idConta?: number }>()
const emit = defineEmits<{ mudou: [] }>()
const { t } = useI18n()
const recurso = useRecursos<TransferenciaPendente>('transferencias-pendentes')

const contaPorId = computed(() => new Map(props.contas.map((c) => [c.id_conta, c])))
const nome = (id: number) => contaPorId.value.get(id)?.nome ?? '—'
const sigla = (id: number) => contaPorId.value.get(id)?.sigla_da_moeda ?? MOEDA_PADRAO
const rotulo = (p: TransferenciaPendente) =>
  p.descricao || `${nome(p.id_conta_origem)} → ${nome(p.id_conta_destino)}`

/** Entra na conta do extrato? (na lista geral mostra-se sempre o que sai da origem) */
const entra = (p: TransferenciaPendente) => props.idConta !== undefined && p.id_conta_destino === props.idConta
function valorVisivel(p: TransferenciaPendente): string {
  if (entra(p)) return formatarDinheiro(Math.round(p.valor * (p.cambio ?? 1)), sigla(p.id_conta_destino))
  return formatarDinheiro(props.idConta === undefined ? p.valor : -p.valor, sigla(p.id_conta_origem))
}

async function correr(texto: string, acao: () => Promise<unknown>, sucesso: string) {
  try {
    await comOperacao(texto, acao, sucesso)
    emit('mudou')
  } catch {
    // o popup já mostra o erro
  }
}

async function efetuar(p: TransferenciaPendente) {
  const texto = t('contas.confirmarEfetuarPendente', {
    valor: formatarDinheiro(p.valor, sigla(p.id_conta_origem)),
    origem: nome(p.id_conta_origem),
    destino: nome(p.id_conta_destino),
  })
  if (!(await confirmar(texto))) return
  // Prevista para mais tarde: fica com a data de hoje (não há transferências futuras).
  const hoje = dataHoje()
  await correr(
    t('contas.aTransferir'),
    () => efetuarTransferencia(p.id_pendente, p.data > hoje ? { data: hoje } : {}),
    t('contas.transferenciaEfetuada'),
  )
}

async function eliminar(p: TransferenciaPendente) {
  if (!(await confirmar(t('contas.confirmarEliminarPendente', { rotulo: rotulo(p) })))) return
  await correr(t('contas.aApagar'), () => recurso.remover(p.id_pendente), t('contas.pendenteEliminada'))
}
</script>

<template>
  <ul class="lista">
    <li v-for="p in pendentes" :key="p.id_pendente" class="item item--pendente" data-testid="transferencia-pendente">
      <span class="item__principal">
        <span>
          {{ rotulo(p) }}
          <span class="badge badge--pendente">{{ t('estado.pendente') }}</span>
        </span>
        <small>
          {{ t('contas.transferencia') }} · {{ formatarData(p.data) }} ·
          {{ nome(p.id_conta_origem) }} → {{ nome(p.id_conta_destino) }}
          <template v-if="p.taxa"> · {{ t('contas.taxaPendente', { valor: formatarDinheiro(p.taxa, sigla(p.id_conta_origem)) }) }}</template>
        </small>
      </span>
      <span class="item__valor" :class="entra(p) ? 'item__valor--credito' : 'item__valor--debito'">
        {{ valorVisivel(p) }}
      </span>
      <div class="acoes">
        <button class="btn btn--pequeno btn--primario" type="button" data-testid="efetuar-transferencia" @click="efetuar(p)">
          {{ t('estado.marcarEfetuado') }}
        </button>
        <NuxtLink
          class="btn btn--pequeno"
          :to="`/contas/movimentar?operacao=transferencia&pendente=${p.id_pendente}`"
          data-testid="editar-transferencia-pendente"
        >
          {{ t('comum.editar') }}
        </NuxtLink>
        <button class="btn btn--pequeno btn--perigo" type="button" data-testid="eliminar-transferencia" @click="eliminar(p)">
          {{ t('estado.eliminar') }}
        </button>
      </div>
      <div v-if="p.inserido_por" class="item__autor">
        <span class="fraco">{{ t('comum.inseridoPor') }}</span>
        <strong>{{ p.inserido_por }}</strong>
        <span v-if="p.inserido_em" class="fraco">· {{ formatarDataHoraUtc(p.inserido_em) }}</span>
      </div>
    </li>
  </ul>
</template>
