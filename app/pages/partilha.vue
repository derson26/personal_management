<script setup lang="ts">
/**
 * Partilha: convites recebidos, pessoas com acesso e convidar.
 *
 * Quem aceita um convite lê e edita os mesmos dados do dono. Só quem tem acesso
 * a mais do que uma base com dados (`espacosVisiveis`) vê a escolha dos dados.
 */
import type { ConvitePendente, Espaco } from '~/composables/useConta'
import { espacosVisiveis, rotuloEspaco } from '~/utils/espacos'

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

const recebidos = computed<ConvitePendente[]>(() => conta.value?.convites ?? [])
const espacos = computed(() => espacosVisiveis(conta.value?.espacos ?? [], idEspaco.value))

function rotulo(e: Espaco): string {
  return rotuloEspaco(e, conta.value?.espacos ?? [], t)
}

function limparAvisos() {
  erro.value = ''
  sucesso.value = ''
}

async function carregar() {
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
  if (!espaco.value || !(await confirmar(t('partilha.confirmarSair', { nome: espaco.value.dono || espaco.value.nome })))) return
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
  }, t('partilha.conviteAceite', { nome: c.convidado_por }))
}

function recusar(c: ConvitePendente) {
  return acao(async () => {
    await $fetch(`/api/convites/${c.id}/recusar`, { method: 'POST', body: {} })
    await atualizarConta()
  })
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
        <span>{{ t('partilha.conviteDe', { nome: c.convidado_por }) }}</span>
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

  <section v-if="espacos.length > 1" class="cartao">
    <div class="campo">
      <label for="partilha-espaco">{{ t('partilha.dadosAtuais') }}</label>
      <select id="partilha-espaco" :value="idEspaco ?? ''" @change="escolher">
        <option v-for="e in espacos" :key="e.id" :value="e.id">{{ rotulo(e) }}</option>
      </select>
    </div>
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
    <button
      v-if="espaco && !ehDono"
      class="btn btn--perigo partilha-sair"
      type="button"
      data-testid="partilha-sair"
      :disabled="aProcessar || !online"
      @click="sairDoEspaco"
    >
      {{ t('partilha.sair') }}
    </button>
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
  padding: 0.6rem;
}

.item + .item {
  border-top: 1px solid var(--borda);
}

.badge {
  margin-left: 0.4rem;
}

.partilha-sair {
  margin-top: var(--espaco-3);
}

.linha {
  gap: 0.6rem;
}
</style>
