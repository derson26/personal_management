<script setup lang="ts">
/** Lista dos dispositivos emparelhados (presença, impressão digital, ações). */
import { estaOnline, type DispositivoConexao, type EstadoChavePar } from '~/composables/useConexao'

type EstadoSync = 'desligado' | 'a-ligar' | 'ligado' | 'erro'

defineProps<{
  pares: DispositivoConexao[]
  impressoes: Record<string, string>
  estadosChave: Record<string, EstadoChavePar>
  estado: EstadoSync
  erro: string
}>()

const emit = defineEmits<{
  confiar: [par: DispositivoConexao]
  remover: [par: DispositivoConexao]
}>()

const { t, lingua } = useI18n()

const rotuloEstado = computed<Record<EstadoSync, string>>(() => ({
  'a-ligar': t('conexao.estadoALigar'),
  ligado: t('conexao.estadoLigado'),
  erro: t('conexao.estadoErro'),
  desligado: t('conexao.estadoDesligado'),
}))

/** Código ISO do país -> nome localizado (ex.: "PT" -> "Portugal"). */
function nomeDoPais(codigo?: string): string {
  if (!codigo) return '—'
  try {
    return new Intl.DisplayNames([lingua.value], { type: 'region' }).of(codigo) ?? codigo
  } catch {
    return codigo
  }
}
</script>

<template>
  <section class="cartao">
    <h2>{{ t('conexao.dispositivosLigados') }}</h2>
    <p v-if="!pares.length" class="fraco">{{ t('conexao.semDispositivos') }}</p>

    <ul v-if="pares.length" class="lista-base">
      <li v-for="par in pares" :key="par.id" class="conexao-par">
        <div class="conexao-par__info">
          <span
            class="presenca"
            :class="estaOnline(par) ? 'presenca--online' : 'presenca--offline'"
            :title="estaOnline(par) ? t('conexao.online') : t('conexao.offline')"
            role="img"
            :aria-label="estaOnline(par) ? t('conexao.online') : t('conexao.offline')"
          ></span>
          <strong>{{ par.nome }}</strong>
          <span class="fraco">({{ par.id }})</span>
          <span class="badge" :class="estado === 'ligado' ? 'badge--ativo' : 'badge--arquivado'">
            {{ rotuloEstado[estado] }}
          </span>
          <span v-if="erro" class="fraco" style="color: var(--erro)">{{ erro }}</span>
        </div>
        <dl class="conexao-par__meta">
          <div>
            <dt>{{ t('conexao.browser') }}</dt>
            <dd>{{ par.browser || '—' }}</dd>
          </div>
          <div v-if="impressoes[par.id]">
            <dt>{{ t('conexao.impressaoDigital') }}</dt>
            <dd><code>{{ impressoes[par.id] }}</code></dd>
          </div>
          <div>
            <dt>{{ t('conexao.pais') }}</dt>
            <dd>{{ nomeDoPais(par.pais) }}</dd>
          </div>
        </dl>
        <p v-if="estadosChave[par.id] === 'alterada'" class="fraco" style="color: var(--erro); margin: 0">
          ⚠️ {{ t('conexao.chaveAlterada') }}
        </p>
        <div class="acoes">
          <button
            v-if="estadosChave[par.id] === 'alterada'"
            class="btn"
            type="button"
            @click="emit('confiar', par)"
          >
            {{ t('conexao.confiarChave') }}
          </button>
          <button class="btn btn--perigo" type="button" @click="emit('remover', par)">
            {{ t('conexao.remover') }}
          </button>
        </div>
      </li>
    </ul>

  </section>
</template>

<style scoped>
.conexao-par {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.75rem 0;
}

.conexao-par + .conexao-par {
  border-top: 1px solid var(--borda);
}

.conexao-par__info {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.conexao-par__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.25rem;
  margin: 0;
}

.conexao-par__meta > div {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.conexao-par__meta dt {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--texto-fraco);
}

.conexao-par__meta dd {
  margin: 0;
  color: var(--texto);
}

.presenca {
  width: 0.65rem;
  height: 0.65rem;
  border-radius: 50%;
  flex: none;
}

.presenca--online {
  background: var(--ok);
  box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.22);
}

.presenca--offline {
  background: var(--erro);
}
</style>
