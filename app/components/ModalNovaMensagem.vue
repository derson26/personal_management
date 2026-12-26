<script setup lang="ts">
import { filtrarContactos, MAX_TEXTO_MENSAGEM, nomeContacto, type ContactoMensagens } from '~/utils/mensagens'

/** «Nova mensagem» (só admin): escreve a todos os utilizadores ou às pessoas escolhidas. */
const emit = defineEmits<{ enviada: [resultado: { enviadas: number; id: number | null }]; fechar: [] }>()
const { t } = useI18n()

const contactos = ref<ContactoMensagens[] | null>(null)
const modo = ref<'alguns' | 'todos'>('alguns')
const escolhidos = ref<number[]>([])
const procura = ref('')
const texto = ref('')
const erro = ref('')
const aEnviar = ref(false)

const visiveis = computed(() => filtrarContactos(contactos.value ?? [], procura.value))
const total = computed(() => (modo.value === 'todos' ? (contactos.value?.length ?? 0) : escolhidos.value.length))

onMounted(async () => {
  try {
    contactos.value = await $fetch<ContactoMensagens[]>('/api/mensagens/contactos')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  }
})

async function enviar() {
  if (aEnviar.value || !total.value || !texto.value.trim()) return
  erro.value = ''
  aEnviar.value = true
  try {
    const { enviadas } = await $fetch<{ enviadas: number }>('/api/mensagens', {
      method: 'POST',
      body: { para: modo.value === 'todos' ? 'todos' : escolhidos.value, texto: texto.value },
    })
    emit('enviada', { enviadas, id: modo.value === 'alguns' && escolhidos.value.length === 1 ? escolhidos.value[0]! : null })
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aEnviar.value = false
  }
}

useBloquearScroll(() => true)

function fechar() {
  if (!aEnviar.value) emit('fechar')
}
function aoTeclar(e: KeyboardEvent) {
  if (e.key === 'Escape') fechar()
}
onMounted(() => document.addEventListener('keydown', aoTeclar))
onBeforeUnmount(() => document.removeEventListener('keydown', aoTeclar))
</script>

<template>
  <Teleport to="body">
    <div class="modal-fundo" @click.self="fechar">
      <form class="modal modal--nova" role="dialog" aria-modal="true" aria-labelledby="nova-mensagem-titulo" data-testid="nova-mensagem" @submit.prevent="enviar">
        <h2 id="nova-mensagem-titulo">{{ t('mensagens.nova') }}</h2>
        <Avisos :erro="erro" />
        <fieldset class="para">
          <legend>{{ t('mensagens.para') }}</legend>
          <label class="para__opcao">
            <input v-model="modo" type="radio" value="alguns" data-testid="nova-para-alguns" />
            {{ t('mensagens.paraAlguns') }}
          </label>
          <label class="para__opcao">
            <input v-model="modo" type="radio" value="todos" data-testid="nova-para-todos" />
            {{ t('mensagens.paraTodos', { n: contactos?.length ?? 0 }) }}
          </label>
        </fieldset>

        <template v-if="modo === 'alguns'">
          <div class="campo">
            <label for="nova-procurar">{{ t('mensagens.procurar') }}</label>
            <input id="nova-procurar" v-model="procura" type="search" autocomplete="off" @keydown.enter.prevent />
          </div>
          <ul class="pessoas">
            <li v-for="c in visiveis" :key="c.id">
              <label class="para__opcao" data-testid="nova-pessoa">
                <input v-model="escolhidos" type="checkbox" :value="c.id" />
                <span class="pessoas__nome">{{ nomeContacto(c) }} <small class="fraco">{{ c.email }}</small></span>
              </label>
            </li>
            <li v-if="contactos && !visiveis.length" class="fraco">{{ t('mensagens.semContactos') }}</li>
          </ul>
        </template>

        <div class="campo">
          <label for="nova-texto">{{ t('mensagens.mensagem') }}</label>
          <textarea id="nova-texto" v-model="texto" rows="4" :maxlength="MAX_TEXTO_MENSAGEM" />
        </div>
        <div class="acoes">
          <button class="btn btn--primario" type="submit" :disabled="aEnviar || !total || !texto.trim()" data-testid="nova-enviar">
            {{ aEnviar ? t('mensagens.aEnviar') : total ? t('mensagens.enviarA', { n: total }) : t('mensagens.enviar') }}
          </button>
          <button class="btn" type="button" :disabled="aEnviar" @click="fechar">{{ t('comum.cancelar') }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.modal--nova {
  max-width: 30rem;
}

.para {
  margin: 0 0 var(--espaco-3);
  padding: 0;
  border: none;
}

.para legend {
  color: var(--texto-fraco);
  font-size: var(--letra-xs);
}

.para__opcao {
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
  padding: var(--espaco-1) 0;
  cursor: pointer;
}

.para__opcao input {
  flex-shrink: 0;
  width: auto;
}

.pessoas {
  max-height: 12rem;
  margin: 0 0 var(--espaco-3);
  padding: var(--espaco-1) var(--espaco-3);
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--borda);
  border-radius: 10px;
  list-style: none;
}

.pessoas__nome {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
