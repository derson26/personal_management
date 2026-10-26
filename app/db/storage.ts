/**
 * Abstração do armazenamento local da base de dados.
 *
 * A PWA usa o OPFS do browser (`OpfsStorage`); a app nativa (Tauri) usa o
 * sistema de ficheiros nativo (`NativeStorage`). A seleção é feita por
 * `criarStorage()` no main thread, e o worker delega-lhe o armazenamento via
 * mensagens (o `invoke` do Tauri não está disponível dentro do Web Worker).
 */
import { invoke } from '@tauri-apps/api/core'

export interface Storage {
  /** Lê um ficheiro (ou null se não existir). */
  ler(nome: string): Promise<Uint8Array | null>
  /** Grava um ficheiro. */
  gravar(nome: string, bytes: Uint8Array): Promise<void>
}

/** Implementação sobre o OPFS do browser (PWA). */
export class OpfsStorage implements Storage {
  async ler(nome: string): Promise<Uint8Array | null> {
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

  async gravar(nome: string, bytes: Uint8Array): Promise<void> {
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
}

/** Implementação sobre o sistema de ficheiros nativo (Tauri). */
export class NativeStorage implements Storage {
  async ler(nome: string): Promise<Uint8Array | null> {
    const bytes = await invoke<number[] | null>('ler_ficheiro', { nome })
    return bytes ? new Uint8Array(bytes) : null
  }

  async gravar(nome: string, bytes: Uint8Array): Promise<void> {
    await invoke('gravar_ficheiro', { nome, bytes: Array.from(bytes) })
  }
}

/** Seleciona o armazenamento: nativo (Tauri) ou OPFS (browser/PWA). */
export function criarStorage(): Storage {
  const global = globalThis as { __TAURI_INTERNALS__?: unknown }
  return global.__TAURI_INTERNALS__ ? new NativeStorage() : new OpfsStorage()
}

/** Pedido de armazenamento enviado pelo worker ao main thread. */
export type PedidoStorage =
  | { tipo: 'storage-ler'; nome: string; id: number }
  | { tipo: 'storage-gravar'; nome: string; bytes: Uint8Array; id: number }

/** Resposta de armazenamento enviada pelo main thread ao worker. */
export type RespostaStorage = {
  tipo: 'storage-resposta'
  id: number
  bytes: Uint8Array | null
  erro?: string
}
