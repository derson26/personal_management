/** Itens da página `pagina` (a começar em 1); `porPagina` 0 devolve todos. */
export function paginar<T>(itens: readonly T[], pagina: number, porPagina: number): T[] {
  if (porPagina <= 0) return [...itens]
  const inicio = (Math.max(1, pagina) - 1) * porPagina
  return itens.slice(inicio, inicio + porPagina)
}
