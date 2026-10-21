<script setup lang="ts">
useHead({ title: 'Backup — Personal Management' })

const erro = ref('')
const sucesso = ref('')
const aProcessar = ref(false)
const ficheiro = ref<File | null>(null)

function aoEscolherFicheiro(evento: Event) {
  const alvo = evento.target as HTMLInputElement
  ficheiro.value = alvo.files?.[0] ?? null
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
    const form = new FormData()
    form.append('ficheiro', ficheiro.value)

    const resultado = await $fetch<{ ok: boolean; contas: number }>('/api/backup', {
      method: 'POST',
      body: form,
    })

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
    <a class="btn btn--primario" href="/api/backup" download>Descarregar backup</a>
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
</template>
