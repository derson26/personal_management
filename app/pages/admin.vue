<script setup lang="ts">
/**
 * Administração (só para contas com papel admin; o servidor também o exige):
 * quantas pessoas usam a app, a lista de contas, os papéis e a reposição de
 * password (o admin recebe uma password temporária para dar à pessoa).
 *
 * Não mostra dados financeiros: só emails, nomes, datas e contagens.
 */
type Resumo = { utilizadores: number; admins: number; ativos30d: number; ativos24h: number; espacos: number }
type Contagem = { nome: string; sessoes: number }
type Dispositivos = { sistemas: Contagem[]; browsers: Contagem[] }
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
const dispositivos = ref<Dispositivos>({ sistemas: [], browsers: [] })

/** Nomes que o servidor devolve sem tradução. */
function nomeContagem(nome: string): string {
  if (nome === 'Desconhecido') return t('admin.desconhecido')
  if (nome === 'Outro') return t('admin.outro')
  return nome
}
const filtro = ref('')
/** Popup «Ver contas» (nome, apelido e email). */
const verContas = ref(false)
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
    const dados = await $fetch<{ resumo: Resumo; utilizadores: UtilizadorAdmin[]; dispositivos: Dispositivos }>(
      '/api/admin',
    )
    resumo.value = dados.resumo
    utilizadores.value = dados.utilizadores
    dispositivos.value = dados.dispositivos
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
    temporaria.value = await $fetch<{ email: string; password: string }>('/api/admin/password', {
      method: 'POST',
      body: { id: u.id },
    })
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
    await $fetch('/api/admin/papel', { method: 'POST', body: { id: u.id, papel } })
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
      <code style="font-size: var(--letra-lg); letter-spacing: 0.05em">{{ temporaria.password }}</code>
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

    <section class="cartao" data-testid="dispositivos-admin">
      <h2>{{ t('admin.dispositivos') }}</h2>
      <p class="fraco">{{ t('admin.dispositivosNota') }}</p>
      <p v-if="!dispositivos.sistemas.length" class="vazio">{{ t('admin.semSessoes') }}</p>
      <template v-else>
        <h3>{{ t('admin.porSistema') }}</h3>
        <div class="grelha">
          <div v-for="c in dispositivos.sistemas" :key="c.nome" class="indicador" data-testid="contagem-sistema">
            <span class="indicador__rotulo">{{ nomeContagem(c.nome) }}</span>
            <span class="indicador__valor">{{ c.sessoes }}</span>
          </div>
        </div>
        <h3>{{ t('admin.porBrowser') }}</h3>
        <div class="grelha">
          <div v-for="c in dispositivos.browsers" :key="c.nome" class="indicador" data-testid="contagem-browser">
            <span class="indicador__rotulo">{{ nomeContagem(c.nome) }}</span>
            <span class="indicador__valor">{{ c.sessoes }}</span>
          </div>
        </div>
      </template>
    </section>

    <section class="cartao">
      <div class="cartao__topo">
        <h2>{{ t('admin.listaContas') }}</h2>
        <button class="btn btn--pequeno" type="button" data-testid="admin-ver-contas-botao" @click="verContas = true">
          <Icone nome="olho" /> {{ t('admin.verContas') }}
        </button>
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

    <AdminVerContas :aberto="verContas" :contas="utilizadores" @fechar="verContas = false" />
  </template>
</template>
