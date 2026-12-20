<script setup lang="ts">
/**
 * Popup «Ver contas» da página Admin: o nome, o apelido e o email de cada conta
 * registada, numa tabela. O apelido é o que vem depois da primeira palavra do
 * nome (`separarNome`).
 */
const props = defineProps<{ aberto: boolean; contas: { id: number; nome: string; email: string }[] }>()
const emit = defineEmits<{ fechar: [] }>()
const { t } = useI18n()

const linhas = computed(() =>
  props.contas
    .map((c) => ({ id: c.id, email: c.email, ...separarNome(c.nome) }))
    .sort((a, b) => a.nome.localeCompare(b.nome) || a.apelido.localeCompare(b.apelido) || a.email.localeCompare(b.email)),
)

useBloquearScroll(() => props.aberto)

function aoCarregarTecla(e: KeyboardEvent) {
  if (props.aberto && e.key === 'Escape') emit('fechar')
}
onMounted(() => document.addEventListener('keydown', aoCarregarTecla))
onBeforeUnmount(() => document.removeEventListener('keydown', aoCarregarTecla))
</script>

<template>
  <Teleport to="body">
    <div v-if="aberto" class="modal-fundo" @click.self="emit('fechar')">
      <div
        class="modal modal--contas-admin"
        role="dialog"
        aria-modal="true"
        :aria-label="t('admin.verContasTitulo')"
        data-testid="admin-ver-contas"
      >
        <div class="contas-admin__topo">
          <h3 style="margin: 0">{{ t('admin.verContasTitulo') }}</h3>
          <button class="btn btn--pequeno" type="button" :aria-label="t('comum.fechar')" @click="emit('fechar')">
            <Icone nome="fechar" />
          </button>
        </div>
        <p class="fraco">{{ t('admin.verContasTotal', { n: linhas.length }) }}</p>
        <div class="tabela-scroll">
          <table class="tabela">
            <thead>
              <tr>
                <th>{{ t('admin.colNome') }}</th>
                <th>{{ t('admin.colApelido') }}</th>
                <th>{{ t('admin.colEmail') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="l in linhas" :key="l.id" data-testid="admin-conta-linha">
                <td data-testid="admin-conta-nome">{{ l.nome || '—' }}</td>
                <td data-testid="admin-conta-apelido">{{ l.apelido || '—' }}</td>
                <td data-testid="admin-conta-email">{{ l.email }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="acoes" style="justify-content: flex-end">
          <button class="btn" type="button" @click="emit('fechar')">{{ t('comum.fechar') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal--contas-admin {
  width: min(48rem, 100%);
}
.contas-admin__topo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--espaco-3);
}
</style>
