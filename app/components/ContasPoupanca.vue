<script setup lang="ts">
import type { ContaBase } from '~/types/dominio'

/** Contas Poupança e Investimento, com o valor disponível e a carteira (Desafio e página Poupança). */
defineProps<{ contas: ContaBase[]; sigla: string }>()
const { t } = useI18n()
</script>

<template>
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

<style scoped>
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
