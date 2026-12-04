import type { PosicaoInvestimento } from '~/types/dominio'

/** Nome mostrado de uma ação (posição): o nome do ativo ou, nas antigas, o ticker. */
export function nomeDaAcao(posicao: Pick<PosicaoInvestimento, 'nome' | 'ticker'>): string {
  return (posicao.nome || posicao.ticker || '').trim()
}

/** Ações por ordem alfabética do nome (sem distinguir maiúsculas nem acentos). */
export function ordenarAcoes<T extends Pick<PosicaoInvestimento, 'nome' | 'ticker' | 'id_posicao'>>(
  posicoes: readonly T[],
): T[] {
  return [...posicoes].sort(
    (a, b) =>
      nomeDaAcao(a).localeCompare(nomeDaAcao(b), 'pt', { sensitivity: 'base', numeric: true })
      || a.id_posicao - b.id_posicao,
  )
}

/** Texto normalizado para pesquisa: minúsculas, sem acentos nem espaços nas pontas. */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/**
 * Filtra as ações pelo texto pesquisado (parte ou todo) no **nome do ativo** (ou
 * ticker, nas antigas), no **ISIN**, na **estratégia** (também no texto
 * traduzido da estratégia, `textoEstrategia`) ou na **capitalização**. Sem texto devolve todas.
 */
export function filtrarAcoes<
  T extends Pick<PosicaoInvestimento, 'nome' | 'ticker' | 'isin' | 'estrategia'> &
    Partial<Pick<PosicaoInvestimento, 'capitalizacao'>>,
>(
  posicoes: readonly T[],
  pesquisa: string,
  textoEstrategia: (estrategia: string | null) => string = (e) => e ?? '',
): T[] {
  const termo = normalizar(pesquisa)
  if (!termo) return [...posicoes]
  return posicoes.filter((p) => {
    const campos = [nomeDaAcao(p), p.isin ?? '', p.estrategia ?? '', p.estrategia ? textoEstrategia(p.estrategia) : '', p.capitalizacao ?? '']
    return campos.some((campo) => normalizar(campo).includes(termo))
  })
}

/** Moeda do ativo de uma ação: a gravada ou, nas antigas, a da conta. */
export function moedaDaAcao(posicao: Pick<PosicaoInvestimento, 'sigla_da_moeda'>, siglaConta: string): string {
  return posicao.sigla_da_moeda || siglaConta
}

/**
 * Converte um valor (cêntimos) da moeda do ativo para a moeda da conta com a
 * taxa manual (1 unidade do ativo = `taxa` da conta). `null` sem valor ou sem
 * taxa válida.
 */
export function converterParaConta(centimos: number | null, taxa: number | null | undefined): number | null {
  if (centimos === null || !taxa || !Number.isFinite(taxa) || taxa <= 0) return null
  return Math.round(centimos * taxa)
}
