<script setup lang="ts">
import { formatarDuracao, nomeContacto } from '~/utils/mensagens'

/**
 * Ecrã da chamada de voz, por cima de qualquer página (`app.vue`): enquanto toca é um
 * cartão ao centro; depois de atendida passa a uma barra em baixo, para se poder
 * continuar a usar a app durante a conversa.
 */
const { t } = useI18n()
const { chamada, atender, desligar, alternarMudo } = useChamada()

const aTocar = computed(() => chamada.value.fase === 'a-ligar' || chamada.value.fase === 'a-receber')
const agora = ref(0)
let relogio: ReturnType<typeof setInterval> | undefined
watch(
  () => chamada.value.fase === 'em-curso',
  (emCurso) => {
    clearInterval(relogio)
    agora.value = Date.now()
    if (emCurso) relogio = setInterval(() => (agora.value = Date.now()), 500)
  },
)
onBeforeUnmount(() => clearInterval(relogio))
useBloquearScroll(aTocar)

// A barra não tapa o fim da página nem o campo de escrever das mensagens.
watch(
  () => chamada.value.fase !== 'livre' && !aTocar.value,
  (comBarra) => document.documentElement.classList.toggle('com-chamada', comBarra),
)

const nome = computed(() => (chamada.value.contacto ? nomeContacto(chamada.value.contacto) : ''))
const estado = computed(() => {
  const c = chamada.value
  if (c.erro) return c.erro
  switch (c.fase) {
    case 'a-ligar':
      return t(c.id && c.toca ? 'chamada.aTocar' : 'chamada.aLigar')
    case 'a-receber':
      return t('chamada.aReceber')
    case 'a-estabelecer':
      return t(c.inicio ? 'chamada.aReligar' : 'chamada.aEstabelecer')
    case 'em-curso':
      return formatarDuracao(agora.value - (c.inicio ?? agora.value))
    default:
      return t(`chamada.fim.${c.fim ?? 'terminada'}`)
  }
})

// O botão principal recebe o foco quando a chamada começa a tocar (teclado).
const principal = ref<HTMLButtonElement | null>(null)
watch(aTocar, async (sim) => {
  if (!sim) return
  await nextTick()
  principal.value?.focus()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="chamada.fase !== 'livre'"
      :class="aTocar ? 'chamada-fundo' : 'chamada-baixo'"
      data-testid="chamada"
      :data-fase="chamada.fase"
    >
      <div
        class="chamada"
        :class="{ 'chamada--grande': aTocar }"
        :role="aTocar ? 'dialog' : 'region'"
        :aria-modal="aTocar || undefined"
        :aria-label="t('chamada.titulo')"
      >
        <span class="chamada__icone" :class="{ 'chamada__icone--toca': aTocar }"><Icone nome="telefone" /></span>
        <div class="chamada__quem">
          <strong data-testid="chamada-nome">{{ nome }}</strong>
          <!-- O tempo não é anunciado a cada segundo pelo leitor de ecrã. -->
          <span :role="chamada.fase === 'em-curso' ? undefined : 'status'" data-testid="chamada-estado">{{ estado }}</span>
          <span v-if="chamada.fase === 'a-receber' && toqueBloqueado" data-testid="chamada-sem-som">{{ t('chamada.semSom') }}</span>
          <span v-else-if="vozBloqueada" role="alert" data-testid="chamada-sem-voz">{{ t('chamada.semVoz') }}</span>
        </div>
        <div class="chamada__acoes">
          <template v-if="chamada.fase === 'a-receber'">
            <button class="btn chamada__desligar" type="button" data-testid="chamada-recusar" @click="desligar()">
              <Icone nome="desligar" /> {{ t('chamada.recusar') }}
            </button>
            <button ref="principal" class="btn chamada__atender" type="button" data-testid="chamada-atender" @click="atender">
              <Icone nome="telefone" /> {{ t('chamada.atender') }}
            </button>
          </template>
          <button v-else-if="chamada.fase === 'a-ligar'" ref="principal" class="btn chamada__desligar" type="button" data-testid="chamada-desligar" @click="desligar()">
            <Icone nome="desligar" /> {{ t('comum.cancelar') }}
          </button>
          <button v-else-if="chamada.fase === 'terminada'" class="btn" type="button" :aria-label="t('comum.fechar')" data-testid="chamada-fechar" @click="desligar()">
            <Icone nome="fechar" />
          </button>
          <template v-else>
            <button
              class="btn"
              :class="{ 'btn--primario': chamada.mudo }"
              type="button"
              :aria-pressed="chamada.mudo"
              :aria-label="t('chamada.silenciar')"
              :title="t('chamada.silenciar')"
              data-testid="chamada-mudo"
              @click="alternarMudo"
            >
              <Icone :nome="chamada.mudo ? 'microfoneMudo' : 'microfone'" />
            </button>
            <button class="btn chamada__desligar" type="button" :aria-label="t('chamada.desligar')" :title="t('chamada.desligar')" data-testid="chamada-desligar" @click="desligar()">
              <Icone nome="desligar" />
            </button>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style>
/* Espaço que a barra da chamada ocupa em baixo (usado também em `mensagens.vue`). */
:root {
  --altura-chamada: 0px;
}

:root.com-chamada {
  --altura-chamada: 5.5rem;
}

:root body {
  padding-bottom: var(--altura-chamada);
}
</style>

<style scoped>
.chamada-fundo {
  position: fixed;
  inset: 0;
  z-index: 930;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--espaco-4);
  background: rgba(2, 6, 23, 0.85);
}

.chamada-baixo {
  position: fixed;
  right: var(--espaco-3);
  bottom: calc(var(--espaco-3) + env(safe-area-inset-bottom, 0px));
  left: var(--espaco-3);
  z-index: 930;
  display: flex;
  justify-content: center;
  /* Só a barra recebe toques, não o espaço dos lados. */
  pointer-events: none;
}

.chamada {
  display: flex;
  align-items: center;
  gap: var(--espaco-3);
  width: 100%;
  max-width: 26rem;
  padding: var(--espaco-3);
  border: 1px solid var(--borda);
  border-radius: var(--raio);
  background: var(--fundo-3);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
  pointer-events: auto;
}

.chamada--grande {
  flex-direction: column;
  max-width: 22rem;
  padding: var(--espaco-6) var(--espaco-4);
  background: var(--fundo-2);
  text-align: center;
}

.chamada__icone {
  display: inline-flex;
  flex-shrink: 0;
  color: var(--ok);
  font-size: var(--letra-xl);
}

.chamada--grande .chamada__icone {
  padding: var(--espaco-4);
  border-radius: 50%;
  background: var(--fundo-3);
  font-size: var(--letra-2xl);
}

.chamada__icone--toca {
  animation: chamada-toca 1.4s ease-out infinite;
}

.chamada__quem {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
}

.chamada--grande .chamada__quem strong {
  font-size: var(--letra-xl);
}

.chamada__quem span {
  color: var(--texto-fraco);
  font-variant-numeric: tabular-nums;
}

.chamada__acoes {
  display: flex;
  flex-shrink: 0;
  gap: var(--espaco-2);
}

.chamada--grande .chamada__acoes {
  justify-content: center;
  width: 100%;
  margin-top: var(--espaco-3);
}

.chamada--grande .btn {
  flex: 1;
  max-width: 10rem;
  justify-content: center;
}

.chamada__desligar {
  border-color: #dc2626;
  background: #dc2626;
  color: #fff;
}

.chamada__atender {
  border-color: var(--ok-forte);
  background: var(--ok-forte);
  color: #fff;
}

@keyframes chamada-toca {
  from {
    box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.5);
  }

  to {
    box-shadow: 0 0 0 1.2rem rgba(34, 197, 94, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .chamada__icone--toca {
    animation: none;
  }
}
</style>
