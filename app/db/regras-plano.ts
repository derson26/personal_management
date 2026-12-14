/**
 * Regras dos reforços do plano (aplicadas no servidor a cada atualizar de
 * `percentagens-plano`): os reforços de Necessidade e Lazer podem aumentar
 * sempre; podem também ser **editados para baixo**, mas só se nenhuma categoria
 * ficar com o total negativo (ex.: já houve gastos feitos com o reforço). Se
 * ficar, a edição é recusada e nada é gravado.
 *
 * Como o total de uma categoria depende de todos os planos anteriores (o
 * rendimento transferido), a regra corre depois de gravar, numa transação: se
 * algum total ficar negativo (e pior do que estava), a escrita é desfeita.
 *
 * A Poupança não é reforçada (o ecrã guarda sempre 0), por isso fica de fora.
 */
import { ErroRecurso, type ContextoBD } from './repositorio'
import { resumosDoEspaco } from './regras-gastos'

export const ERRO_REFORCO_NEGATIVO =
  'O reforço não pode ficar abaixo do que já foi gasto: o total da categoria ficaria negativo.'

const CAMPOS = ['reforco_necessidade', 'reforco_lazer'] as const

/** Total (restante) de cada categoria de cada plano, por "mês|tipo". */
function totais(ctx: ContextoBD): Map<string, number> {
  const mapa = new Map<string, number>()
  for (const resumo of Object.values(resumosDoEspaco(ctx))) {
    for (const categoria of resumo.categorias) mapa.set(`${resumo.id_plano}|${categoria.tipo}`, categoria.restante)
  }
  return mapa
}

export function comRegrasDeReforco<T>(
  ctx: ContextoBD,
  chave: unknown,
  corpo: Record<string, unknown>,
  escrever: () => T,
): T {
  if (!CAMPOS.some((campo) => campo in corpo)) return escrever()
  const atual = ctx.consultar(
    'SELECT reforco_necessidade, reforco_lazer FROM Percentagem_Plano WHERE id_percentagem_plano = ?',
    [chave],
  )[0]
  if (!atual) return escrever() // o repositório responde "Registo não encontrado"
  const reduz = CAMPOS.some((campo) => campo in corpo && Number(corpo[campo]) < Number(atual[campo] ?? 0))
  if (!reduz) return escrever() // aumentar um reforço nunca deixa nada negativo

  const antes = totais(ctx)
  return ctx.transacao(() => {
    const resultado = escrever()
    for (const [chaveCategoria, total] of totais(ctx)) {
      if (total < 0 && total < (antes.get(chaveCategoria) ?? 0)) throw new ErroRecurso(ERRO_REFORCO_NEGATIVO)
    }
    return resultado
  })
}

/** Reforços de Necessidade e Lazer de uma linha de percentagens (em cêntimos). */
function reforcosDe(ctx: ContextoBD, chave: unknown) {
  return ctx.consultar(
    'SELECT mes_ano, sigla_da_moeda, reforco_necessidade, reforco_lazer FROM Percentagem_Plano WHERE id_percentagem_plano = ?',
    [chave],
  )[0]
}

/**
 * Atualiza as percentagens/reforços (com `comRegrasDeReforco`) e grava no
 * histórico (`Reforco_Plano`) cada categoria cujo reforço mudou: a diferença,
 * o reforço depois da alteração e quem a fez. Tudo numa transação.
 */
export function atualizarComHistoricoDeReforco<T>(
  ctx: ContextoBD,
  chave: unknown,
  corpo: Record<string, unknown>,
  escrever: () => T,
  autor: string,
): T {
  if (!CAMPOS.some((campo) => campo in corpo)) return comRegrasDeReforco(ctx, chave, corpo, escrever)
  return ctx.transacao(() => {
    const antes = reforcosDe(ctx, chave)
    const resultado = comRegrasDeReforco(ctx, chave, corpo, escrever)
    const depois = reforcosDe(ctx, chave)
    if (!antes || !depois) return resultado
    for (const [campo, categoria] of [
      ['reforco_necessidade', 'Necessidade'],
      ['reforco_lazer', 'Lazer'],
    ] as const) {
      const diferenca = Number(depois[campo] ?? 0) - Number(antes[campo] ?? 0)
      if (!diferenca) continue
      ctx.executar(
        `INSERT INTO Reforco_Plano (mes_ano, sigla_da_moeda, categoria, valor, reforco_apos, inserido_por)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [depois.mes_ano, depois.sigla_da_moeda, categoria, diferenca, Number(depois[campo] ?? 0), autor || null],
      )
    }
    return resultado
  })
}

/**
 * Soma `valor` (cêntimos, > 0) ao reforço de Necessidade ou Lazer do plano
 * (`mesAno`, `sigla`) e grava-o no histórico. Usado pelo reforço adicional de um
 * gasto (app/db/regras-gastos.ts), dentro da transação do gasto.
 */
export function reforcarCategoria(
  ctx: ContextoBD,
  mesAno: string,
  sigla: string,
  categoria: 'Necessidade' | 'Lazer',
  valor: number,
  autor: string,
): void {
  if (!(valor > 0)) return
  const campo = categoria === 'Necessidade' ? 'reforco_necessidade' : 'reforco_lazer'
  const linha = ctx.consultar(
    `SELECT id_percentagem_plano, ${campo} AS reforco FROM Percentagem_Plano
      WHERE mes_ano = ? AND sigla_da_moeda = ? ORDER BY id_percentagem_plano DESC LIMIT 1`,
    [mesAno, sigla],
  )[0]
  if (!linha) return
  const apos = Number(linha.reforco ?? 0) + valor
  ctx.executar(`UPDATE Percentagem_Plano SET ${campo} = ? WHERE id_percentagem_plano = ?`, [apos, linha.id_percentagem_plano])
  ctx.executar(
    `INSERT INTO Reforco_Plano (mes_ano, sigla_da_moeda, categoria, valor, reforco_apos, inserido_por)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [mesAno, sigla, categoria, valor, apos, autor || null],
  )
}
