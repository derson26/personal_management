<script setup lang="ts">
import type { Conta } from '~/types/dominio'
import {
  exportar,
  listar,
  apagar,
  apagarMantendoContas,
  restaurar as restaurarBackup,
  listarHistorico,
} from '~/db/cliente'
import { gerarRelatorio, nomeRelatorio } from '~/utils/relatorio'
import { descarregar } from '~/utils/download'

useHead({ title: 'Backup — Personal Management' })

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
    sucesso.value = 'Backup descarregado.'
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
    erro.value = 'Escolhe primeiro o ficheiro de backup.'
    return
  }

  if (
    !(await confirmar(
      'Restaurar este backup? Os dados atuais serão substituídos pelos dados do ficheiro.',
    ))
  ) {
    return
  }

  aProcessar.value = true
  try {
    const buffer = await ficheiro.value.arrayBuffer()
    const resultado = await restaurarBackup(new Uint8Array(buffer))

    sucesso.value = `Backup restaurado (${resultado.contas} conta(s)). A recarregar…`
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

  if (
    !(await confirmar(
      'Apagar TODOS os dados e criar uma base de dados nova e vazia? Esta operação é irreversível.',
    ))
  ) {
    return
  }

  aProcessar.value = true
  try {
    await apagar()
    sucesso.value = 'Base de dados apagada e recriada. A recarregar…'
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

  const acao = zerar
    ? 'Apagar tudo e ZERAR as contas bancárias (mantendo apenas nome/IBAN)?'
    : 'Apagar tudo, mantendo as contas bancárias com saldo e extrato?'
  if (!(await confirmar(`${acao} Esta operação é irreversível.`))) return

  aProcessar.value = true
  try {
    await apagarMantendoContas(zerar)
    sucesso.value = 'Dados apagados mantendo as contas bancárias. A recarregar…'
    setTimeout(() => window.location.reload(), 1200)
  } catch (e) {
    erro.value = mensagemDeErro(e)
  } finally {
    aProcessar.value = false
  }
}

function rotuloHistorico(tipo: string): string {
  return tipo === 'restauro' ? 'Restauro automático' : 'Backup automático'
}

function dataHistorico(data: string): string {
  return new Date(data).toLocaleString('pt-PT')
}
</script>

<template>
  <section>
    <h1>Backup</h1>
    <p class="fraco">
      Descarrega uma cópia da base de dados ou restaura uma cópia anterior.
    </p>
  </section>

  <Avisos :erro="erro" :sucesso="sucesso" />

  <section class="cartao">
    <div class="cartao__topo">
      <h2>Fazer backup</h2>
    </div>
    <p class="fraco">
      Descarrega um ficheiro <code>.db</code> com todos os dados: planos, contas, gastos,
      rendimentos, desafios, posições e movimentos.
    </p>
    <div class="acoes">
      <button class="btn btn--primario" type="button" :disabled="aProcessar" @click="descarregarBackup">
        {{ aProcessar ? 'A descarregar…' : 'Descarregar backup' }}
      </button>
      <button class="btn" type="button" :disabled="aProcessar" @click="descarregarRelatorio">
        Relatório de saldos bancários (PDF)
      </button>
    </div>
  </section>

  <section class="cartao">
    <h2>Histórico de backups automáticos</h2>
    <p class="fraco">
      A app faz um snapshot automático em segundo plano. Aqui fica o registo das últimas
      operações.
    </p>
    <p v-if="!historico.length" class="fraco">Ainda não há backups automáticos registados.</p>
    <ul v-else class="lista-base">
      <li v-for="(evento, indice) in historico" :key="indice">
        <strong>{{ rotuloHistorico(evento.tipo) }}</strong>
        <span class="fraco"> — {{ dataHistorico(evento.data) }}</span>
      </li>
    </ul>
  </section>

  <section class="cartao">
    <h2>Restaurar backup</h2>
    <p class="fraco">
      Substitui a base de dados atual pelo conteúdo de um ficheiro <code>.db</code> de backup.
      Esta operação é <strong>irreversível</strong> para os dados atuais.
    </p>
    <div class="campo">
      <label for="backup-ficheiro">Ficheiro de backup</label>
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
        {{ aProcessar ? 'A restaurar…' : 'Restaurar backup' }}
      </button>
    </div>
  </section>

  <section class="cartao">
    <h2>Apagar base de dados</h2>
    <p class="fraco">
      Apaga todos os dados e cria uma base de dados nova e vazia (aplicando o esquema base).
      Esta operação é <strong>irreversível</strong>.
    </p>
    <div class="acoes">
      <button class="btn btn--perigo" type="button" :disabled="aProcessar" @click="apagarBase">
        {{ aProcessar ? 'A apagar…' : 'Apagar e criar nova base de dados' }}
      </button>
      <button
        class="btn btn--perigo"
        type="button"
        :disabled="aProcessar"
        @click="mostrarOpcoesContas = !mostrarOpcoesContas"
      >
        Apagar mas manter dados da conta bancária…
      </button>
    </div>

    <div v-if="mostrarOpcoesContas" class="campo" style="margin-top: 0.75rem">
      <p class="fraco" style="margin-bottom: 0.5rem">
        Mantém o <strong>nome, IBAN e tipo</strong> das contas. Escolhe o que fazer com o saldo
        e o extrato:
      </p>
      <div class="acoes">
        <button class="btn" type="button" :disabled="aProcessar" @click="apagarMantendo(false)">
          Manter saldo e extrato
        </button>
        <button class="btn btn--perigo" type="button" :disabled="aProcessar" @click="apagarMantendo(true)">
          Zerar as contas (só nome/IBAN)
        </button>
      </div>
    </div>
  </section>
</template>
