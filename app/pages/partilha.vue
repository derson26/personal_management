<script setup lang="ts">
/**
 * Partilha: espaços (escolher, criar, renomear), membros, convites enviados e
 * convites recebidos.
 *
 * Um espaço partilhado é lido e editado por todos os membros. O dono convida
 * por email; a pessoa vê o convite quando entrar na app com esse email.
 */
import type { ConvitePendente } from '~/composables/useConta'

type Membro = { id: number; nome: string; email: string; papel: 'dono' | 'membro' }
type ConviteEnviado = { id: number; email: string; criado_em: string; expira_em: string }

const { t } = useI18n()
const { conta, espaco, ehDono, idEspaco, mudarEspaco, atualizarConta } = useConta()
const { online } = useEstadoConexao()

useHead({ title: computed(() => `${t('partilha.titulo')} — Personal Management`) })

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const membros = ref<Membro[]>([])
const convites = ref<ConviteEnviado[]>([])
const emailConvite = ref('')
const nomeEspaco = ref('')
const nomeNovoEspaco = ref('')

const recebidos = computed<ConvitePendente[]>(() => conta.value?.convites ?? [])

function limparAvisos() {
  erro.value = ''
  sucesso.value = ''
}

async function carregar() {
  nomeEspaco.value = espaco.value?.nome ?? ''
  if (!navigator.onLine || idEspaco.value == null) return
  try {
    await atualizarConta()
    membros.value = await $fetch<Membro[]>(`/api/espacos/${idEspaco.value}/membros`)
    convites.value = ehDono.value ? await $fetch<ConviteEnviado[]>(`/api/espacos/${idEspaco.value}/convites`) : []
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
}

onMounted(carregar)
watch(idEspaco, carregar)

async function acao(fn: () => Promise<unknown>, mensagem?: string) {
  limparAvisos()
  aProcessar.value = true
  try {
    await fn()
    if (mensagem) sucesso.value = mensagem
    await carregar()
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

function convidar() {
  return acao(async () => {
    await $fetch(`/api/espacos/${idEspaco.value}/convites`, { method: 'POST', body: { email: emailConvite.value } })
    emailConvite.value = ''
  }, t('partilha.conviteEnviado'))
}

function cancelarConvite(c: ConviteEnviado) {
  return acao(() => $fetch(`/api/espacos/${idEspaco.value}/convites/cancelar`, { method: 'POST', body: { id: c.id } }))
}

async function removerMembro(m: Membro) {
  if (!(await confirmar(t('partilha.confirmarRemover', { nome: m.nome })))) return
  return acao(() => $fetch(`/api/espacos/${idEspaco.value}/membros/remover`, { method: 'POST', body: { id: m.id } }))
}

async function sairDoEspaco() {
  if (!espaco.value || !(await confirmar(t('partilha.confirmarSair', { espaco: espaco.value.nome })))) return
  return acao(async () => {
    await $fetch(`/api/espacos/${idEspaco.value}/sair`, { method: 'POST', body: {} })
    await atualizarConta()
    await mudarEspaco(conta.value?.espacos[0]?.id ?? 0)
  })
}

function aceitar(c: ConvitePendente) {
  return acao(async () => {
    await $fetch(`/api/convites/${c.id}/aceitar`, { method: 'POST', body: {} })
    await atualizarConta()
    await mudarEspaco(c.id_espaco)
  }, t('partilha.conviteAceite', { espaco: c.espaco }))
}

function recusar(c: ConvitePendente) {
  return acao(async () => {
    await $fetch(`/api/convites/${c.id}/recusar`, { method: 'POST', body: {} })
    await atualizarConta()
  })
}

function renomear() {
  return acao(async () => {
    await $fetch(`/api/espacos/${idEspaco.value}/nome`, { method: 'POST', body: { nome: nomeEspaco.value } })
    await atualizarConta()
  }, t('partilha.espacoRenomeado'))
}

function criarEspaco() {
  return acao(async () => {
    const r = await $fetch<{ id: number }>('/api/espacos', { method: 'POST', body: { nome: nomeNovoEspaco.value } })
    nomeNovoEspaco.value = ''
    await atualizarConta()
    await mudarEspaco(r.id)
  }, t('partilha.espacoCriado'))
}

async function escolher(evento: Event) {
  const id = Number((evento.target as HTMLSelectElement).value)
  limparAvisos()
  await mudarEspaco(id)
}
</script>

<template>
  <section>
    <h1>{{ t('partilha.titulo') }}</h1>
    <p class="fraco">{{ t('partilha.descricao') }}</p>
    <p v-if="!online" class="fraco">{{ t('layout.semInternet') }}</p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section v-if="recebidos.length" class="cartao cartao--destaque">
    <h2>{{ t('partilha.convitesRecebidos') }}</h2>
    <ul class="lista-itens">
      <li v-for="c in recebidos" :key="c.id" class="item">
        <span>{{ t('partilha.conviteDe', { nome: c.convidado_por, espaco: c.espaco }) }}</span>
        <span class="acoes">
          <button class="btn btn--primario" type="button" :disabled="aProcessar" @click="aceitar(c)">
            {{ t('partilha.aceitar') }}
          </button>
          <button class="btn" type="button" :disabled="aProcessar" @click="recusar(c)">
            {{ t('partilha.recusar') }}
          </button>
        </span>
      </li>
    </ul>
  </section>

  <section class="cartao">
    <h2>{{ t('partilha.espaco') }}</h2>
    <div class="campo">
      <label for="partilha-espaco">{{ t('partilha.espacoAtual') }}</label>
      <select id="partilha-espaco" :value="idEspaco ?? ''" @change="escolher">
        <option v-for="e in conta?.espacos ?? []" :key="e.id" :value="e.id">
          {{ e.nome }} ({{ e.papel === 'dono' ? t('partilha.dono') : t('partilha.membro') }})
        </option>
      </select>
    </div>
    <form v-if="ehDono" class="linha" @submit.prevent="renomear">
      <input v-model="nomeEspaco" type="text" maxlength="80" :aria-label="t('partilha.nomeEspaco')" />
      <button class="btn" type="submit" :disabled="aProcessar || !online || !nomeEspaco.trim()">
        {{ t('partilha.renomear') }}
      </button>
    </form>
    <button v-else-if="espaco" class="btn btn--perigo" type="button" :disabled="aProcessar || !online" @click="sairDoEspaco">
      {{ t('partilha.sairEspaco') }}
    </button>
  </section>

  <section class="cartao">
    <h2>{{ t('partilha.membros') }}</h2>
    <ul class="lista-itens">
      <li v-for="m in membros" :key="m.id" class="item">
        <span>
          <strong>{{ m.nome }}</strong>
          <span class="fraco"> · {{ m.email }}</span>
          <span class="badge" :class="m.papel === 'dono' ? 'badge--ativo' : 'badge--arquivado'">
            {{ m.papel === 'dono' ? t('partilha.dono') : t('partilha.membro') }}
          </span>
        </span>
        <button
          v-if="ehDono && m.papel !== 'dono'"
          class="btn btn--perigo"
          type="button"
          :disabled="aProcessar"
          @click="removerMembro(m)"
        >
          {{ t('partilha.remover') }}
        </button>
      </li>
    </ul>
  </section>

  <section v-if="ehDono" class="cartao">
    <h2>{{ t('partilha.convidar') }}</h2>
    <p class="fraco">{{ t('partilha.convidarDescricao') }}</p>
    <form class="linha" @submit.prevent="convidar">
      <input
        id="partilha-email"
        v-model="emailConvite"
        type="email"
        autocomplete="off"
        :placeholder="t('partilha.placeholderEmail')"
        :aria-label="t('entrar.email')"
        required
      />
      <button class="btn btn--primario" type="submit" :disabled="aProcessar || !online">
        {{ t('partilha.enviarConvite') }}
      </button>
    </form>
    <ul v-if="convites.length" class="lista-itens" style="margin-top: 0.75rem">
      <li v-for="c in convites" :key="c.id" class="item">
        <span>{{ c.email }} <span class="fraco">· {{ t('partilha.pendente') }}</span></span>
        <button class="btn" type="button" :disabled="aProcessar" @click="cancelarConvite(c)">
          {{ t('partilha.cancelar') }}
        </button>
      </li>
    </ul>
  </section>

  <section class="cartao">
    <h2>{{ t('partilha.novoEspaco') }}</h2>
    <p class="fraco">{{ t('partilha.novoEspacoDescricao') }}</p>
    <form class="linha" @submit.prevent="criarEspaco">
      <input v-model="nomeNovoEspaco" type="text" maxlength="80" :placeholder="t('partilha.nomeEspaco')" :aria-label="t('partilha.nomeEspaco')" />
      <button class="btn" type="submit" :disabled="aProcessar || !online || !nomeNovoEspaco.trim()">
        {{ t('partilha.criar') }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.lista-itens {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
}

.item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.6rem;
  padding: 0.6rem 0;
}

.item + .item {
  border-top: 1px solid var(--borda);
}

.badge {
  margin-left: 0.4rem;
}

.linha {
  gap: 0.6rem;
}
</style>
