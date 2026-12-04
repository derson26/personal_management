/**
 * Câmbios do utilizador no servidor (tabela `Taxa_Cambio`: «1 `sigla_destino` =
 * `valor` `sigla_moeda`»). Quando uma operação usa uma taxa de câmbio que ainda
 * não existe nos câmbios (transferência entre moedas, ação noutra moeda), fica
 * registada para a próxima vez (`registarCambioSeNaoExistir`).
 */
import type { ContextoBD } from './repositorio'

/** Há um câmbio guardado entre as duas moedas (num sentido ou no outro)? */
export function existeCambio(ctx: ContextoBD, de: string, para: string): boolean {
  return (
    ctx.consultar(
      `SELECT 1 FROM Taxa_Cambio
        WHERE (sigla_destino = ? AND sigla_moeda = ?) OR (sigla_destino = ? AND sigla_moeda = ?)
        LIMIT 1`,
      [de, para, para, de],
    ).length > 0
  )
}

/** Regista «1 `de` = `taxa` `para`» nos câmbios se o par ainda não existir. */
export function registarCambioSeNaoExistir(ctx: ContextoBD, de: string, para: string, taxa: number): void {
  if (!/^[A-Z]{3}$/.test(de) || !/^[A-Z]{3}$/.test(para) || de === para) return
  if (!Number.isFinite(taxa) || taxa <= 0) return
  // Bases antigas sem a tabela (a migração cria-a ao abrir no servidor).
  if (!ctx.consultar("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'Taxa_Cambio'").length) return
  if (existeCambio(ctx, de, para)) return
  ctx.executar('INSERT INTO Taxa_Cambio (sigla_destino, sigla_moeda, valor) VALUES (?, ?, ?)', [
    de,
    para,
    Number(taxa.toFixed(6)),
  ])
}
