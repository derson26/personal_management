/**
 * Progresso dos carregamentos longos (arranque, entrar, mudar de espaço).
 *
 * Um só estado global (fora do Vue, para o splash do arranque — que é HTML
 * puro — também o poder ler). O valor vai de 0 a 100 e nunca anda para trás
 * enquanto o carregamento está ativo.
 *
 * As etapas com duração desconhecida (um pedido à rede) usam `fase(de, ate)`:
 * enquanto se espera, o valor avança devagar de `de` até perto de `ate` (nunca
 * lá chega), para a percentagem não ficar parada; quando há dados reais (ex.:
 * bytes descarregados da fotografia) a fase usa-os (`fracao`).
 */

export type EstadoProgresso = { ativo: boolean; valor: number; rotulo: string | null }
type Ouvinte = (estado: EstadoProgresso) => void

const estado: EstadoProgresso = { ativo: false, valor: 0, rotulo: null }
const ouvintes = new Set<Ouvinte>()
let temporizador: ReturnType<typeof setInterval> | null = null
/** Fase em curso: o valor avança sozinho até `teto` (o fim da fase, menos uma margem). */
let fase: { de: number; ate: number; teto: number } | null = null

/** Intervalo do avanço automático (ms) e fração do que falta percorrida em cada passo. */
const PASSO_MS = 100
const FRACAO_POR_PASSO = 0.06

function emitir(): void {
  const copia = { ...estado }
  for (const fn of ouvintes) fn(copia)
}

function parar(): void {
  if (temporizador) clearInterval(temporizador)
  temporizador = null
}

function avancar(): void {
  if (!estado.ativo || !fase) return
  const falta = fase.teto - estado.valor
  if (falta <= 0.05) return
  estado.valor = Math.min(fase.teto, estado.valor + Math.max(falta * FRACAO_POR_PASSO, 0.05))
  emitir()
}

/** Regista uma função chamada sempre que o progresso muda; devolve a função para deixar de ouvir. */
export function aoMudarProgresso(fn: Ouvinte): () => void {
  ouvintes.add(fn)
  fn({ ...estado })
  return () => ouvintes.delete(fn)
}

export function obterProgresso(): EstadoProgresso {
  return { ...estado }
}

/** Começa um carregamento (o valor volta a 0, ou ao valor dado). */
export function iniciarProgresso(rotulo: string | null = null, valor = 0): void {
  estado.ativo = true
  estado.valor = Math.max(0, Math.min(100, valor))
  estado.rotulo = rotulo
  fase = null
  parar()
  if (typeof setInterval !== 'undefined') temporizador = setInterval(avancar, PASSO_MS)
  emitir()
}

/** Define o valor (0–100); enquanto ativo nunca desce. */
export function definirProgresso(valor: number): void {
  if (!estado.ativo) return
  const novo = Math.max(0, Math.min(100, valor))
  if (novo <= estado.valor) return
  estado.valor = novo
  emitir()
}

/**
 * Entra numa etapa que vai de `de` a `ate` (%). Devolve uma função que recebe
 * a fração real concluída (0–1), quando se conhece (ex.: bytes descarregados).
 */
export function faseProgresso(de: number, ate: number): (fracao: number) => void {
  definirProgresso(de)
  // O avanço automático fica a ~85% da fase: o resto só com dados reais ou ao acabar.
  fase = { de, ate, teto: de + (ate - de) * 0.85 }
  return (fracao: number) => {
    const f = Math.max(0, Math.min(1, fracao))
    definirProgresso(de + (ate - de) * f)
  }
}

/** Termina o carregamento: mostra 100% e desativa. */
export function concluirProgresso(): void {
  if (!estado.ativo) return
  parar()
  fase = null
  estado.valor = 100
  emitir()
  estado.ativo = false
  estado.rotulo = null
  emitir()
}

/**
 * Corre `tarefa` com o progresso global ativo (ex.: entrar, mudar de espaço).
 * Se já houver um carregamento ativo (ex.: o arranque), junta-se a ele.
 */
export async function comProgresso<T>(rotulo: string | null, tarefa: () => Promise<T>): Promise<T> {
  if (estado.ativo) return tarefa()
  iniciarProgresso(rotulo, 5)
  try {
    return await tarefa()
  } finally {
    concluirProgresso()
  }
}
