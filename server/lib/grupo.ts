/**
 * Cálculo do código de partilha do grupo (a chave da BD central).
 *
 * O código é o dispositivo **mais antigo** do componente conexo de
 * emparelhamentos que contém um dado dispositivo. Usa `criado_em` (com desempate
 * pelo id) para ser **estável**: um dispositivo que entra no grupo é sempre mais
 * recente do que os já existentes, por isso a chave não muda ao emparelhar mais
 * um dispositivo.
 *
 * Função pura (recebe os dados, devolve o id) — testável sem BD.
 */

export type DispositivoGrupo = { id: string; criado_em: string }
export type Aresta = { a: string; b: string }

/**
 * Componente conexo que contém `id`: todos os IDs ligados a `id`, direta ou
 * indiretamente (o "grupo" de emparelhamentos de um dispositivo).
 */
export function obterComponenteDe(id: string, arestas: Aresta[]): Set<string> {
  // Grafo de emparelhamentos (não orientado).
  const adj = new Map<string, Set<string>>()
  const ligar = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set())
    if (!adj.has(b)) adj.set(b, new Set())
    adj.get(a)!.add(b)
    adj.get(b)!.add(a)
  }
  for (const e of arestas) ligar(e.a, e.b)

  const visitados = new Set<string>([id])
  const fila = [id]
  while (fila.length) {
    const atual = fila.pop()!
    for (const vizinho of adj.get(atual) ?? []) {
      if (!visitados.has(vizinho)) {
        visitados.add(vizinho)
        fila.push(vizinho)
      }
    }
  }
  return visitados
}

export function obterCodigoGrupoDe(
  id: string,
  dispositivos: DispositivoGrupo[],
  arestas: Aresta[],
): string {
  const doGrupo = dispositivos.filter((d) => obterComponenteDe(id, arestas).has(d.id))
  if (!doGrupo.length) return id
  doGrupo.sort((a, b) => {
    const ca = a.criado_em ?? ''
    const cb = b.criado_em ?? ''
    if (ca !== cb) return ca < cb ? -1 : 1
    return a.id < b.id ? -1 : 1
  })
  return doGrupo[0]!.id
}
