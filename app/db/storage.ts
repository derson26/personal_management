/**
 * Armazenamento local da base de dados: OPFS do browser (PWA).
 */
export interface Storage {
  /** Lê um ficheiro (ou null se não existir). */
  ler(nome: string): Promise<Uint8Array | null>
  /** Grava um ficheiro. */
  gravar(nome: string, bytes: Uint8Array): Promise<void>
  /** Apaga um ficheiro (ignora se não existir). */
  apagar(nome: string): Promise<void>
  /** Lista os nomes dos ficheiros que começam pelo prefixo (ordem estável). */
  listar(prefixo: string): Promise<string[]>
}

/**
 * Implementação sobre o OPFS do browser (PWA).
 *
 * As operações correm **uma de cada vez** (fila): um `createSyncAccessHandle`
 * falha se já houver outro aberto para o mesmo ficheiro, e a persistência
 * debounced e os backups em segundo plano correm fora da fila de mensagens do
 * worker. Sem esta fila, uma leitura que colidisse com uma escrita devolvia
 * `null` ("ficheiro inexistente") — o que podia levar a tratar a BD como vazia.
 */
export class OpfsStorage implements Storage {
  private fila: Promise<unknown> = Promise.resolve()

  /** Corre `operacao` depois de todas as anteriores terminarem (com ou sem erro). */
  private emFila<T>(operacao: () => Promise<T>): Promise<T> {
    const resultado = this.fila.then(operacao, operacao)
    this.fila = resultado.catch(() => {})
    return resultado
  }

  ler(nome: string): Promise<Uint8Array | null> {
    return this.emFila(() => this.lerAgora(nome))
  }

  gravar(nome: string, bytes: Uint8Array): Promise<void> {
    return this.emFila(() => this.gravarAgora(nome, bytes))
  }

  apagar(nome: string): Promise<void> {
    return this.emFila(() => this.apagarAgora(nome))
  }

  listar(prefixo: string): Promise<string[]> {
    return this.emFila(() => this.listarAgora(prefixo))
  }

  private async lerAgora(nome: string): Promise<Uint8Array | null> {
    try {
      const root = await navigator.storage.getDirectory()
      const handle = await root.getFileHandle(nome)

      // Acesso síncrono (mais rápido) quando disponível em workers modernos;
      // caso contrário cai no `getFile()` assíncrono (cobre Safari mais antigo).
      if (typeof handle.createSyncAccessHandle === 'function') {
        const access = await handle.createSyncAccessHandle()
        try {
          const tamanho = access.getSize()
          if (tamanho === 0) return null
          const buffer = new Uint8Array(tamanho)
          access.read(buffer, { at: 0 })
          return buffer
        } finally {
          access.close()
        }
      }

      const ficheiro = await handle.getFile()
      return new Uint8Array(await ficheiro.arrayBuffer())
    } catch {
      return null
    }
  }

  private async gravarAgora(nome: string, bytes: Uint8Array): Promise<void> {
    const root = await navigator.storage.getDirectory()
    const handle = await root.getFileHandle(nome, { create: true })

    if (typeof handle.createSyncAccessHandle === 'function') {
      const access = await handle.createSyncAccessHandle()
      try {
        access.truncate(0)
        access.write(bytes, { at: 0 })
        access.flush()
      } finally {
        access.close()
      }
      return
    }

    const gravador = await handle.createWritable()
    try {
      await gravador.write(bytes)
    } finally {
      await gravador.close()
    }
  }

  private async apagarAgora(nome: string): Promise<void> {
    try {
      const root = await navigator.storage.getDirectory()
      await root.removeEntry(nome)
    } catch {
      // ficheiro inexistente: ignora
    }
  }

  private async listarAgora(prefixo: string): Promise<string[]> {
    try {
      const root = await navigator.storage.getDirectory()
      const nomes: string[] = []
      for await (const [nome] of root.entries()) {
        if (nome.startsWith(prefixo)) nomes.push(nome)
      }
      return nomes.sort()
    } catch {
      return []
    }
  }
}
