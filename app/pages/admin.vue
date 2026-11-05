<script setup lang="ts">
/**
 * Administração (só para contas com papel admin; o servidor também o exige):
 * quantas pessoas usam a app, a lista de contas, os papéis e a reposição de
 * password (o admin recebe uma password temporária para dar à pessoa).
 *
 * Não mostra dados financeiros: só emails, nomes, datas e contagens.
 */
type Resumo = { utilizadores: number; admins: number; ativos30d: number; ativos24h: number; espacos: number }
type UtilizadorAdmin = {
  id: number
  email: string
  nome: string
  papel: 'admin' | 'user'
  passwordTemporaria: boolean
  criadoEm: string
  ultimoAcesso: string | null
  sessoes: number
}

const { t } = useI18n()
const { conta } = useConta()
const { online } = useEstadoConexao()

useHead({ title: computed(() => `${t('admin.titulo')} — Personal Management`) })

const erro = ref('')
const sucesso = ref('')
const aCarregar = ref(true)
const aProcessar = ref(false)
const resumo = ref<Resumo | null>(null)
const utilizadores = ref<UtilizadorAdmin[]>([])
const filtro = ref('')
/** Password temporária acabada de gerar (mostrada uma única vez). */
const temporaria = ref<{ email: string; password: string } | null>(null)

const filtrados = computed(() => {
  const termo = filtro.value.trim().toLowerCase()
  if (!termo) return utilizadores.value
  return utilizadores.value.filter((u) => u.email.includes(termo) || u.nome.toLowerCase().includes(termo))
})

function dataHora(valor: string | null): string {
  if (!valor) return t('admin.nunca')
  const data = new Date(valor)
  return Number.isNaN(data.getTime()) ? valor : data.toLocaleString()
}

async function carregar() {
  erro.value = ''
  if (!navigator.onLine) {
    aCarregar.value = false
    return
  }
  try {
    const dados = await $fetch<{ resumo: Resumo; utilizadores: UtilizadorAdmin[] }>('/api/admin')
    resumo.value = dados.resumo
    utilizadores.value = dados.utilizadores
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aCarregar.value = false
  }
}

onMounted(carregar)

async function reporPassword(u: UtilizadorAdmin) {
  if (!(await confirmar(t('admin.confirmarRepor', { email: u.email })))) return
  erro.value = ''
  sucesso.value = ''
  aProcessar.value = true
  try {
    temporaria.value = await $fetch<{ email: string; password: string }>(
      `/api/admin/utilizadores/${u.id}/password`,
      { method: 'POST', body: {} },
    )
    await carregar()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function mudarPapel(u: UtilizadorAdmin, papel: 'admin' | 'user') {
  const chave = papel === 'admin' ? 'admin.confirmarTornarAdmin' : 'admin.confirmarTirarAdmin'
  if (!(await confirmar(t(chave, { email: u.email })))) return
  erro.value = ''
  sucesso.value = ''
  aProcessar.value = true
  try {
    await $fetch(`/api/admin/utilizadores/${u.id}/papel`, { method: 'POST', body: { papel } })
    sucesso.value = t('admin.papelAlterado')
    await carregar()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto)
    sucesso.value = t('admin.copiada')
  } catch {
    // sem acesso à área de transferência: o utilizador copia à mão
  }
}
</script>

<template>
  <section>
    <h1>{{ t('admin.titulo') }}</h1>
    <p class="fraco">{{ t('admin.descricao') }}</p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <p v-if="!online" class="aviso aviso--info">{{ t('admin.semInternet') }}</p>

  <section v-if="temporaria" class="cartao" data-testid="password-temporaria">
    <h2>{{ t('admin.temporariaTitulo') }}</h2>
    <p>{{ t('admin.temporariaPara', { email: temporaria.email }) }}</p>
    <p class="linha" style="align-items: center">
      <code style="font-size: 1.2rem; letter-spacing: 0.05em">{{ temporaria.password }}</code>
      <button class="btn btn--pequeno" type="button" @click="copiar(temporaria.password)">
        {{ t('admin.copiar') }}
      </button>
    </p>
    <p class="fraco">{{ t('admin.temporariaNota') }}</p>
    <button class="btn btn--pequeno" type="button" @click="temporaria = null">{{ t('admin.fechar') }}</button>
  </section>

  <Carregando v-if="aCarregar" />

  <template v-else-if="resumo">
    <section class="cartao">
      <h2>{{ t('admin.utilizacao') }}</h2>
      <div class="grelha" data-testid="resumo-admin">
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('admin.contas') }}</span>
          <span class="indicador__valor" data-testid="total-utilizadores">{{ resumo.utilizadores }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('admin.ativos24h') }}</span>
          <span class="indicador__valor">{{ resumo.ativos24h }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('admin.ativos30d') }}</span>
          <span class="indicador__valor">{{ resumo.ativos30d }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('admin.admins') }}</span>
          <span class="indicador__valor">{{ resumo.admins }}</span>
        </div>
        <div class="indicador">
          <span class="indicador__rotulo">{{ t('admin.espacos') }}</span>
          <span class="indicador__valor">{{ resumo.espacos }}</span>
        </div>
      </div>
    </section>

    <section class="cartao">
      <div class="cartao__topo">
        <h2>{{ t('admin.listaContas') }}</h2>
      </div>
      <div class="campo">
        <label for="admin-filtro">{{ t('admin.procurar') }}</label>
        <input id="admin-filtro" v-model="filtro" type="search" :placeholder="t('admin.procurarExemplo')" />
      </div>

      <ul class="lista">
        <li v-for="u in filtrados" :key="u.id" class="item" data-testid="utilizador-admin">
          <span class="item__principal">
            <span>
              {{ u.nome }}
              <span v-if="u.papel === 'admin'" class="badge badge--ativo">{{ t('admin.papelAdmin') }}</span>
              <span v-if="u.passwordTemporaria" class="badge badge--anterior">{{ t('admin.temporariaBadge') }}</span>
            </span>
            <small>{{ u.email }}</small>
            <small class="fraco">
              {{ t('admin.criadaEm', { data: dataHora(u.criadoEm) }) }} ·
              {{ t('admin.ultimoAcesso', { data: dataHora(u.ultimoAcesso) }) }} ·
              {{ t('admin.sessoes', { n: u.sessoes }) }}
            </small>
          </span>
          <div class="acoes">
            <button
              class="btn btn--pequeno"
              type="button"
              :disabled="aProcessar || !online || u.id === conta?.utilizador.id"
              @click="reporPassword(u)"
            >
              {{ t('admin.reporPassword') }}
            </button>
            <button
              v-if="u.papel === 'user'"
              class="btn btn--pequeno"
              type="button"
              :disabled="aProcessar || !online"
              @click="mudarPapel(u, 'admin')"
            >
              {{ t('admin.tornarAdmin') }}
            </button>
            <button
              v-else
              class="btn btn--pequeno btn--perigo"
              type="button"
              :disabled="aProcessar || !online || resumo.admins <= 1"
              @click="mudarPapel(u, 'user')"
            >
              {{ t('admin.tirarAdmin') }}
            </button>
          </div>
        </li>
      </ul>
    </section>
  </template>
</template>
