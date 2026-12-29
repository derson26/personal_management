/**
 * Ponte com a app Android (`android/…/MainActivity.java`), que mostra esta mesma app num
 * WebView e acrescenta o que o browser não deixa fazer: tocar como uma chamada com o
 * telemóvel bloqueado. No browser não existe e nada disto se aplica.
 */
type PonteNativa = {
  avisosAutorizados(): boolean
  registar(perguntar: boolean): void
  pedidoAtender(): string | null
  faseChamada(fase: string): void
  fecharAvisos(etiqueta: string): void
  ficheiro(nome: string, tipo: string, base64: string, abrir: boolean): void
}
export type EventoNativo =
  | { tipo: 'registo'; token?: string; erro?: 'bloqueadas' | 'indisponivel' | 'falhou' }
  | { tipo: 'abrir'; caminho: string }
  | { tipo: 'desligar' }

export const nativo = (): PonteNativa | null =>
  (globalThis as { PMNativo?: PonteNativa }).PMNativo ?? null

export function aoEventoNativo(fn: (e: EventoNativo) => void): () => void {
  const ouvir = (e: Event) => fn((e as CustomEvent<EventoNativo>).detail)
  window.addEventListener('pm-nativo', ouvir)
  return () => window.removeEventListener('pm-nativo', ouvir)
}

/** Endereço deste telemóvel para os avisos. `perguntar`: pede antes as autorizações. */
export function registoNativo(ponte: PonteNativa, perguntar: boolean): Promise<{ token?: string; erro?: string }> {
  return new Promise((resolver) => {
    const parar = aoEventoNativo((e) => {
      if (e.tipo !== 'registo') return
      parar()
      resolver(e)
    })
    ponte.registar(perguntar)
  })
}
