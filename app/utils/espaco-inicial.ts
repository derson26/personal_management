type EspacoEscolha = { id: number; papel: 'dono' | 'membro'; versao: number }

/**
 * Espaço a abrir, por ordem:
 *
 * 1. o escolhido neste dispositivo;
 * 2. o último escolhido pela conta noutro dispositivo (guardado no servidor);
 * 3. um espaço partilhado, se os próprios nunca foram usados (versão 0);
 * 4. o primeiro (o espaço pessoal).
 */
export function espacoInicial<T extends EspacoEscolha>(
  espacos: T[],
  doDispositivo: number | null | undefined,
  daConta: number | null | undefined,
): T | null {
  const porId = (id: number | null | undefined) => espacos.find((e) => e.id === id)
  const propriosVazios = espacos.every((e) => e.papel !== 'dono' || e.versao === 0)
  const partilhado = propriosVazios ? espacos.find((e) => e.papel === 'membro') : undefined
  return porId(doDispositivo) ?? porId(daConta) ?? partilhado ?? espacos[0] ?? null
}
