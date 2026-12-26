type EspacoPartilha = { id: number; nome: string; papel: 'dono' | 'membro'; versao: number; dono?: string }

/**
 * Espaços a oferecer na escolha dos dados: os próprios nunca usados (versão 0)
 * ficam escondidos quando há dados partilhados, exceto o que está aberto.
 */
export function espacosVisiveis<T extends EspacoPartilha>(espacos: T[], idAtual: number | null): T[] {
  const temPartilhado = espacos.some((e) => e.papel === 'membro')
  if (!temPartilhado) return espacos
  return espacos.filter((e) => e.papel === 'membro' || e.versao > 0 || e.id === idAtual)
}

/**
 * «Os meus dados» ou «Dados de Ana». Com mais do que um espaço do mesmo dono
 * (criados quando a app o permitia), os seguintes levam também o nome do espaço.
 */
export function rotuloEspaco(
  espaco: EspacoPartilha,
  espacos: EspacoPartilha[],
  t: (chave: 'partilha.meusDados' | 'partilha.dadosDe', params?: Record<string, string>) => string,
): string {
  const dono = espaco.dono || espaco.nome
  const base = espaco.papel === 'dono' ? t('partilha.meusDados') : t('partilha.dadosDe', { nome: dono })
  const doMesmoDono = espacos.filter((e) => e.papel === espaco.papel && (e.papel === 'dono' || (e.dono || e.nome) === dono))
  const primeiro = Math.min(...doMesmoDono.map((e) => e.id))
  return espaco.id === primeiro ? base : `${base} · ${espaco.nome}`
}
