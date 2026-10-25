import DbWorker from './db.worker?worker'

type Resposta = {
  tipo: 'resultado'
  id: number
  linhas?: unknown[]
  mudancas?: number
  erro?: string
}

let worker: Worker | null = null
let proximoId = 0
const pendentes = new Map<number, (resposta: Resposta) => void>()

function obterWorker(): Worker {
  if (!worker) {
    worker = new DbWorker()
    worker.onmessage = (evento: MessageEvent<Resposta>) => {
      const resposta = evento.data
      if (resposta.tipo === 'resultado') {
        const resolver = pendentes.get(resposta.id)
        if (resolver) {
          pendentes.delete(resposta.id)
          resolver(resposta)
        }
      }
    }
  }
  return worker
}

function enviar(mensagem: { tipo: string; sql?: string; params?: unknown[] }): Promise<Resposta> {
  const id = ++proximoId
  return new Promise((resolver) => {
    pendentes.set(id, resolver)
    obterWorker().postMessage({ ...mensagem, id })
  })
}

/** Executa uma query (SELECT) e devolve as linhas. */
export async function consultar(sql: string, params: unknown[] = []): Promise<unknown[]> {
  const resposta = await enviar({ tipo: 'query', sql, params })
  if (resposta.erro) throw new Error(resposta.erro)
  return resposta.linhas ?? []
}

/** Executa um statement (INSERT/UPDATE/DELETE) e devolve o nº de linhas afetadas. */
export async function executar(sql: string, params: unknown[] = []): Promise<number> {
  const resposta = await enviar({ tipo: 'exec', sql, params })
  if (resposta.erro) throw new Error(resposta.erro)
  return resposta.mudancas ?? 0
}

/** Persiste a base de dados no OPFS. */
export async function salvar(): Promise<void> {
  await enviar({ tipo: 'salvar' })
}
