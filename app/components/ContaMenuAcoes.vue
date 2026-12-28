<script setup lang="ts">
/**
 * Botão e menu «Ações» de uma conta (`/contas`): cartão ao centro do ecrã
 * (Teleport), com as operações que a conta permite (editar, ações, depositar,
 * levantar, investir, atualizar valor atual, resgatar, transferir e apagar).
 * Aberto/fechado é controlado pela página (um menu de cada vez).
 */
import type { Conta } from '~/types/dominio'

const props = defineProps<{
  conta: Conta
  /** Saldo sem o que está reservado em transferências pendentes. */
  disponivel: number
  aberto: boolean
  /** Título do tipo da conta (quando não tem subtipo). */
  tituloTipo: string
  temAcoes: boolean
  /** Motivo para a conta não se poder apagar, ou ''. */
  bloqueioApagar: string
}>()
const emit = defineEmits<{
  alternar: []
  fechar: []
  verAcoes: []
  investir: []
  valorAtual: []
  resgatar: []
  apagar: []
}>()
const { t } = useI18n()

const investimento = computed(() => ehContaInvestimento(props.conta))
const simbolo = computed(() => simboloDeMoeda(props.conta.sigla_da_moeda))
</script>

<template>
  <div class="menu-acoes">
    <button class="btn btn--pequeno" :class="{ 'filtros__item--ativo': aberto }" @click="emit('alternar')">
      {{ t('contas.acoes') }} ▾
    </button>
    <Teleport to="body">
      <div v-if="aberto" class="menu-fundo" @click.self="emit('fechar')">
        <div class="menu__lista" role="menu" data-testid="menu-acoes-conta">
          <div class="menu__cabecalho">
            <span class="menu__titulo">
              {{ conta.nome }}
              <small>{{ conta.subtipo_de_conta ?? tituloTipo }} · {{ conta.moeda }}</small>
            </span>
            <button class="menu__fechar" :aria-label="t('comum.fechar')" @click="emit('fechar')"><Icone nome="fechar" /></button>
          </div>
          <NuxtLink :to="`/contas/inserir?id=${conta.id_conta}`">{{ t('comum.editar') }}</NuxtLink>
          <template v-if="investimento">
            <NuxtLink
              v-if="(conta.valor_investido ?? 0) > 0"
              :to="`/contas/inserir?tipo=Investimento&id_conta=${conta.id_conta}`"
            >
              {{ t('contas.inserirAcoes') }}
            </NuxtLink>
            <span v-else class="menu__desabilitado" :title="t('contas.atualizarPrimeiroInvestido')">
              {{ t('contas.inserirAcoes') }}
            </span>
            <button
              data-testid="ver-acoes"
              :disabled="!temAcoes"
              :title="temAcoes ? '' : t('contas.semAcoesParaVer')"
              @click="emit('verAcoes')"
            >
              {{ t('contas.verAcoes') }}
            </button>
            <NuxtLink
              v-if="temAcoes"
              data-testid="transferir-acoes"
              :to="`/contas/transferir-acoes?id_conta=${conta.id_conta}`"
            >
              {{ t('contas.transferirAcoes') }}
            </NuxtLink>
            <span v-else class="menu__desabilitado" :title="t('contas.semAcoesParaVer')">
              {{ t('contas.transferirAcoes') }}
            </span>
          </template>
          <NuxtLink v-else :to="`/contas/movimentar?operacao=deposito&id_conta=${conta.id_conta}`">
            {{ t('contas.depositar') }}
          </NuxtLink>
          <template v-if="conta.tipo_de_conta === 'Ordem'">
            <NuxtLink
              v-if="disponivel > 0"
              data-testid="levantar"
              :to="`/contas/movimentar?operacao=levantamento&id_conta=${conta.id_conta}`"
            >
              {{ simbolo }} {{ t('contas.levantamento') }}
            </NuxtLink>
            <span v-else class="menu__desabilitado" :title="t('contas.semSaldoLevantar')">
              {{ simbolo }} {{ t('contas.levantamento') }}
            </span>
          </template>
          <template v-if="investimento">
            <button
              :disabled="disponivel <= 0"
              :title="disponivel <= 0 ? t('contas.semSaldoInvestir') : ''"
              @click="emit('investir')"
            >
              {{ simbolo }} {{ t('contas.investirReforcar') }}
            </button>
            <button
              :disabled="(conta.valor_investido ?? 0) <= 0"
              :title="(conta.valor_investido ?? 0) <= 0 ? t('contas.investirPrimeiro') : ''"
              @click="emit('valorAtual')"
            >
              {{ simbolo }} {{ t('contas.atualizarValorAtual') }}
            </button>
            <button
              :disabled="(conta.valor_atual ?? 0) <= 0"
              :title="(conta.valor_atual ?? 0) <= 0 ? t('contas.atualizarPrimeiroAtual') : ''"
              @click="emit('resgatar')"
            >
              {{ simbolo }} {{ t('contas.resgatarValor') }}
            </button>
          </template>
          <template v-if="conta.tipo_de_conta !== 'Refeição'">
            <NuxtLink
              v-if="disponivel > 0"
              :to="`/contas/movimentar?operacao=transferencia&origem=${conta.id_conta}`"
            >
              {{ simbolo }} {{ t('contas.transferir') }}
            </NuxtLink>
            <span v-else class="menu__desabilitado" :title="t('contas.semSaldoTransferir')">
              {{ simbolo }} {{ t('contas.transferir') }}
            </span>
          </template>
          <button
            class="menu__perigo"
            data-testid="apagar-conta"
            :disabled="!!bloqueioApagar"
            :title="bloqueioApagar"
            @click="emit('apagar')"
          >
            {{ t('comum.apagar') }}
          </button>
          <small v-if="bloqueioApagar" class="menu__nota" data-testid="apagar-conta-bloqueado">
            {{ bloqueioApagar }}
          </small>
        </div>
      </div>
    </Teleport>
  </div>
</template>
