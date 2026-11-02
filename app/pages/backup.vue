<script setup lang="ts">
import type { Conta } from '~/types/dominio'
import {
  exportar,
  listar,
  apagar,
  apagarMantendoContas,
  restaurar as restaurarBackup,
  listarHistorico,
  reconstruirHistorico,
} from '~/db/cliente'
import { gerarRelatorio, nomeRelatorio } from '~/utils/relatorio'
import { descarregar } from '~/utils/download'

const { t, lingua } = useI18n()

useHead({ title: computed(() => `${t('backup.titulo')} — Personal Management`) })

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const ficheiro = ref<File | null>(null)
const historico = ref<{ tipo: string; data: string }[]>([])
const mostrarOpcoesContas = ref(false)

async function carregarHistorico() {
  try {
    historico.value = await listarHistorico()
  } catch {
    // silencioso
  }
}

onMounted(carregarHistorico)

// Mostra apenas o último backup automático (não é preciso a lista completa).
const ultimoBackup = computed(() => {
  const backups = historico.value.filter((evento) => evento.tipo === 'backup')
  return backups[backups.length - 1] ?? null
})

function aoEscolherFicheiro(evento: Event) {
  const alvo = evento.target as HTMLInputElement
  ficheiro.value = alvo.files?.[0] ?? null
}

async function descarregarBackup() {
  erro.value = ''
  sucesso.value = ''
  aProcessar.value = true
  try {
    const bytes = await exportar()
    descarregar(bytes, `backup-${new Date().toISOString().slice(0, 10)}.db`, 'application/vnd.sqlite3')
    sucesso.value = t('backup.sucessoDescarregado')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function descarregarRelatorio() {
  erro.value = ''
  sucesso.value = ''
  aProcessar.value = true
  try {
    const contas = (await listar('contas')) as Conta[]
    const bytes = await gerarRelatorio(contas)
    descarregar(bytes, nomeRelatorio(), 'application/pdf')
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function restaurar() {
  erro.value = ''
  sucesso.value = ''

  if (!ficheiro.value) {
    erro.value = t('backup.erroEscolher')
    return
  }

  if (!(await confirmar(t('backup.confirmarRestaurar')))) {
    return
  }

  aProcessar.value = true
  try {
    const buffer = await ficheiro.value.arrayBuffer()
    const resultado = await restaurarBackup(new Uint8Array(buffer))

    sucesso.value = t('backup.sucessoRestaurado', { contas: resultado.contas })
    ficheiro.value = null
    const input = document.querySelector<HTMLInputElement>('#backup-ficheiro')
    if (input) input.value = ''

    // Recarrega para limpar caches e refletir a base de dados restaurada.
    setTimeout(() => window.location.reload(), 1200)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function apagarBase() {
  erro.value = ''
  sucesso.value = ''

  if (!(await confirmar(t('backup.confirmarApagar')))) {
    return
  }

  aProcessar.value = true
  try {
    await apagar()
    sucesso.value = t('backup.sucessoApagado')
    setTimeout(() => window.location.reload(), 1200)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function apagarMantendo(zerar: boolean) {
  erro.value = ''
  sucesso.value = ''

  const acao = zerar ? t('backup.confirmarZerar') : t('backup.confirmarManter')
  if (!(await confirmar(acao))) return

  aProcessar.value = true
  try {
    await apagarMantendoContas(zerar)
    sucesso.value = t('backup.sucessoManter')
    setTimeout(() => window.location.reload(), 1200)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

async function recuperarHistorico() {
  erro.value = ''
  sucesso.value = ''

  if (!(await confirmar(t('backup.confirmarRecuperar')))) return

  aProcessar.value = true
  try {
    const aplicados = await reconstruirHistorico([
      'planos',
      'percentagens-plano',
      'gastos',
      'rendimentos',
    ])
    sucesso.value = t('backup.sucessoRecuperar', { aplicados })
    setTimeout(() => window.location.reload(), 1200)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

function dataHistorico(data: string): string {
  return new Date(data).toLocaleString(lingua.value)
}
</script>

<template>
  <section>
    <h1>{{ t('backup.titulo') }}</h1>
    <p class="fraco">{{ t('backup.descricao') }}</p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>{{ t('backup.fazerBackup') }}</h2>
    </div>
    <p class="fraco" v-html="t('backup.descricaoFazer')"></p>
    <div class="acoes">
      <button class="btn btn--primario" type="button" :disabled="aProcessar" @click="descarregarBackup">
        {{ aProcessar ? t('backup.aDescarregar') : t('backup.descarregarBackup') }}
      </button>
      <button class="btn" type="button" :disabled="aProcessar" @click="descarregarRelatorio">
        {{ t('backup.relatorioPdf') }}
      </button>
    </div>
  </section>

  <section class="cartao">
    <h2>{{ t('backup.backupAutomatico') }}</h2>
    <p class="fraco">{{ t('backup.descricaoAutomatico') }}</p>
    <p v-if="!ultimoBackup" class="fraco">{{ t('backup.semBackups') }}</p>
    <p v-else>
      <strong>{{ t('backup.ultimoBackup') }}</strong>
      <span class="fraco"> — {{ dataHistorico(ultimoBackup.data) }}</span>
    </p>
  </section>

  <section class="cartao">
    <h2>{{ t('backup.restaurarBackup') }}</h2>
    <p class="fraco" v-html="t('backup.descricaoRestaurar')"></p>
    <div class="campo">
      <label for="backup-ficheiro">{{ t('backup.ficheiro') }}</label>
      <input
        id="backup-ficheiro"
        type="file"
        accept=".db,.sqlite,.sqlite3"
        @change="aoEscolherFicheiro"
      />
    </div>
    <div class="acoes">
      <button
        class="btn btn--perigo"
        type="button"
        :disabled="aProcessar || !ficheiro"
        @click="restaurar"
      >
        {{ aProcessar ? t('backup.aRestaurar') : t('backup.restaurarBackup') }}
      </button>
    </div>
  </section>

  <section class="cartao">
    <h2>{{ t('backup.recuperarHistorico') }}</h2>
    <p class="fraco" v-html="t('backup.descricaoRecuperar')"></p>
    <div class="acoes">
      <button
        class="btn"
        type="button"
        :disabled="aProcessar"
        @click="recuperarHistorico"
      >
        {{ aProcessar ? t('backup.aRestaurar') : t('backup.recuperarHistorico') }}
      </button>
    </div>
  </section>

  <section class="cartao">
    <h2>{{ t('backup.apagarBase') }}</h2>
    <p class="fraco" v-html="t('backup.descricaoApagar')"></p>
    <div class="acoes">
      <button class="btn btn--perigo" type="button" :disabled="aProcessar" @click="apagarBase">
        {{ aProcessar ? t('backup.aApagar') : t('backup.apagarCriar') }}
      </button>
      <button
        class="btn btn--perigo"
        type="button"
        :disabled="aProcessar"
        @click="mostrarOpcoesContas = !mostrarOpcoesContas"
      >
        {{ t('backup.apagarManterContas') }}
      </button>
    </div>

    <div v-if="mostrarOpcoesContas" class="campo" style="margin-top: 0.75rem">
      <p class="fraco" style="margin-bottom: 0.5rem" v-html="t('backup.descricaoManter')"></p>
      <div class="acoes">
        <button class="btn" type="button" :disabled="aProcessar" @click="apagarMantendo(false)">
          {{ t('backup.manterSaldo') }}
        </button>
        <button class="btn btn--perigo" type="button" :disabled="aProcessar" @click="apagarMantendo(true)">
          {{ t('backup.zerarContas') }}
        </button>
      </div>
    </div>
  </section>
</template>
