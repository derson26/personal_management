/**
 * Lembretes de gastos (`Lembrete_Gasto`, recurso `lembretes-gasto`): avisos de
 * gastos fixos (débitos, pagamentos) com a data, por plano (mês + moeda). Não
 * mexem em saldos nem no disponível do plano.
 *
 * - Ao criar/editar, o plano (mes_ano + sigla_da_moeda) tem de existir; a moeda
 *   é sempre a do plano.
 * - Ao criar um plano novo, os lembretes do plano anterior da mesma moeda são
 *   copiados para ele, com a data no mês novo (o dia mantém-se; se o mês for
 *   mais curto, fica o último dia) e o estado «Não Pago» (o do mês novo ainda
 *   está por pagar). Os que já não servem excluem-se.
 */
import { ErroRecurso, type ContextoBD, type Linha } from './repositorio'

export const ERRO_LEMBRETE_PLANO = 'Escolhe o plano do lembrete.'
export const ERRO_LEMBRETE_DATA = 'Indica a data do lembrete.'

const DATA = /^\d{4}-\d{2}-\d{2}$/

/** Valida o plano e a data e acerta a moeda pela do plano. */
export function normalizarLembrete(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null): void {
  const mesAno = corpo.mes_ano ?? atual?.mes_ano
  const sigla = corpo.sigla_da_moeda ?? atual?.sigla_da_moeda
  const plano = ctx.consultar('SELECT moeda FROM Plano WHERE mes_ano = ? AND sigla_da_moeda = ?', [mesAno, sigla])[0]
  if (!plano) throw new ErroRecurso(ERRO_LEMBRETE_PLANO)
  if (corpo.mes_ano !== undefined || corpo.sigla_da_moeda !== undefined || corpo.moeda !== undefined) {
    corpo.moeda = plano.moeda
  }
  const data = corpo.data ?? atual?.data
  if (typeof data !== 'string' || !DATA.test(data) || Number.isNaN(Date.parse(data))) {
    throw new ErroRecurso(ERRO_LEMBRETE_DATA)
  }
}

/** «MM-AAAA» -> número de meses (para comparar e somar meses). */
function meses(mesAno: string): number {
  return Number(mesAno.slice(3, 7)) * 12 + Number(mesAno.slice(0, 2)) - 1
}

/** Passa a data `AAAA-MM-DD` `n` meses para a frente (dia limitado ao fim do mês). */
export function somarMeses(data: string, n: number): string {
  const ano = Number(data.slice(0, 4))
  const mes = Number(data.slice(5, 7)) - 1 + n
  const dia = Number(data.slice(8, 10))
  const anoNovo = ano + Math.floor(mes / 12)
  const mesNovo = ((mes % 12) + 12) % 12
  const ultimo = new Date(Date.UTC(anoNovo, mesNovo + 1, 0)).getUTCDate()
  const dd = String(Math.min(dia, ultimo)).padStart(2, '0')
  return `${anoNovo}-${String(mesNovo + 1).padStart(2, '0')}-${dd}`
}

/**
 * Copia para o plano `idPlano` («MM-AAAA|SIGLA», acabado de criar) os lembretes do
 * plano anterior (por mês) da mesma moeda. Devolve quantos copiou.
 */
export function transferirLembretes(ctx: ContextoBD, idPlano: string, autor = ''): number {
  const [mesAno, sigla] = idPlano.split('|') as [string, string]
  const novo = meses(mesAno)
  const anteriores = (
    ctx.consultar('SELECT mes_ano FROM Plano WHERE sigla_da_moeda = ? AND mes_ano != ?', [sigla, mesAno]) as {
      mes_ano: string
    }[]
  )
    .map((p) => p.mes_ano)
    .filter((m) => meses(m) < novo)
    .sort((a, b) => meses(b) - meses(a))
  const anterior = anteriores[0]
  if (!anterior) return 0
  const plano = ctx.consultar('SELECT moeda FROM Plano WHERE mes_ano = ? AND sigla_da_moeda = ?', [mesAno, sigla])[0]
  const lembretes = ctx.consultar(
    'SELECT * FROM Lembrete_Gasto WHERE mes_ano = ? AND sigla_da_moeda = ? ORDER BY data, id_lembrete',
    [anterior, sigla],
  )
  const diferenca = novo - meses(anterior)
  for (const l of lembretes) {
    ctx.executar(
      `INSERT INTO Lembrete_Gasto (mes_ano, moeda, sigla_da_moeda, tipo_de_gasto, subtipo, valor, descricao, data, inserido_por, inserido_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [
        mesAno,
        plano?.moeda ?? l.moeda,
        sigla,
        l.tipo_de_gasto,
        l.subtipo,
        l.valor,
        l.descricao,
        somarMeses(String(l.data), diferenca),
        autor || l.inserido_por || null,
      ],
    )
  }
  return lembretes.length
}
