import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { configRecurso, criarRecurso, type ContextoBD, type Linha } from '../../app/db/repositorio'
import { aplicarEventos } from '../../app/db/sincronizacao'
import { ESPACAMENTO, baseParaIds, definirBaseIds } from '../../app/db/ids'
import {
  cifrarTexto,
  decifrarTexto,
  gerarChaveSyncHex,
  importarChaveSync,
} from '../../app/db/chave-sync'

/**
 * Teste de integração do fluxo de sincronização zero-knowledge: dois
 * dispositivos (com offsets diferentes) trocam eventos cifrados através de um
 * "servidor" em memória (que só guarda `id_evento` + payload cifrado).
 */

type EventoServidor = { id_evento: number; seq: number; payload: string }

/** Servidor em memória que dedup por `id_evento` e atribui `seq` monotónico. */
function criarServidor() {
  const eventos = new Map<number, EventoServidor>()
  let seq = 0
  return {
    guardar(novos: { id_evento: number; payload: string }[]): EventoServidor[] {
      for (const e of novos) {
        if (!eventos.has(e.id_evento)) {
          seq += 1
          eventos.set(e.id_evento, { id_evento: e.id_evento, seq, payload: e.payload })
        }
      }
      return [...eventos.values()].sort((a, b) => a.seq - b.seq)
    },
  }
}

function registarEvento(
  ctx: ContextoBD,
  offset: number,
  tipo: string,
  recurso: string,
  chave: string | null,
  dados: Record<string, unknown>,
): void {
  const maxProprio = Number(
    ctx.consultar(
      'SELECT COALESCE(MAX(id_evento), ?) AS m FROM Evento WHERE id_evento > ? AND id_evento <= ?',
      [offset, offset, offset + ESPACAMENTO],
    )[0]?.m ?? offset,
  )
  ctx.executar('INSERT INTO Evento (id_evento, tipo, recurso, chave, dados) VALUES (?, ?, ?, ?, ?)', [
    maxProprio + 1,
    tipo,
    recurso,
    chave,
    JSON.stringify(dados),
  ])
}

/** Cria um registo e regista o evento correspondente (mimica o `criar` do worker). */
function criarERegistar(
  ctx: ContextoBD,
  offset: number,
  recurso: string,
  corpo: Record<string, unknown>,
): Linha {
  const config = configRecurso(recurso)
  const linha = criarRecurso(ctx, config, corpo)
  const dados = { ...linha, ...corpo }
  registarEvento(ctx, offset, 'criar', recurso, String(linha[config.chave]), dados)
  return linha
}

function contaBase(nome: string) {
  return {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    subtipo_de_conta: null,
    iban_id: 'PT50',
    valor: 100000,
    valor_investido: 0,
    valor_atual: 0,
    nome,
    id_conta_mae: null,
  }
}

let SQL: SqlJsStatic

beforeEach(async () => {
  SQL = await initSqlJs()
})

describe('sincronização zero-knowledge (2 dispositivos)', () => {
  it('funde dados e IDs dos dois dispositivos sem colisões nem perda', async () => {
    const servidor = criarServidor()
    const chaveSync = await importarChaveSync(gerarChaveSyncHex())

    // Dispositivo A (offset 100) e B (offset 500).
    const offsetA = baseParaIds(100)
    const offsetB = baseParaIds(500)

    const dbA = new SQL.Database()
    dbA.run(SCHEMA_SQL)
    definirBaseIds(criarContextoSqlJs(dbA), offsetA)
    dbA.run('PRAGMA foreign_keys = ON')
    const ctxA = criarContextoSqlJs(dbA, offsetA)

    const dbB = new SQL.Database()
    dbB.run(SCHEMA_SQL)
    definirBaseIds(criarContextoSqlJs(dbB), offsetB)
    dbB.run('PRAGMA foreign_keys = ON')
    const ctxB = criarContextoSqlJs(dbB, offsetB)

    // A cria um plano, uma conta e um gasto (o gasto dispara um movimento de id negativo).
    criarERegistar(ctxA, offsetA, 'planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    const contaA = criarERegistar(ctxA, offsetA, 'contas', contaBase('Conta A'))
    criarERegistar(ctxA, offsetA, 'gastos', {
      mes_ano: '10-2026',
      id_conta: contaA.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_gasto: 'Necessidade',
      subtipo: 'Alimentação',
      valor: 2500,
      descricao: 'Supermercado',
      data: '2026-10-05',
    })

    // Sync A -> servidor -> B.
    await sincronizar(ctxA, offsetA, 0, servidor, chaveSync)
    await sincronizar(ctxB, offsetB, 0, servidor, chaveSync)

    // B tem os dados de A (com os IDs originais).
    const contasB = ctxB.consultar('SELECT * FROM Conta ORDER BY id_conta')
    expect(contasB).toHaveLength(1)
    expect(Number(contasB[0].id_conta)).toBe(Number(contaA.id_conta))

    const gastosB = ctxB.consultar('SELECT * FROM Gasto')
    expect(gastosB).toHaveLength(1)
    // O movimento derivado do gasto tem id negativo e determinístico (-id_gasto*2).
    const movimentosB = ctxB.consultar('SELECT * FROM Movimento ORDER BY id_movimento')
    expect(movimentosB).toHaveLength(1)
    expect(Number(movimentosB[0].id_movimento)).toBe(-Number(gastosB[0].id_gasto) * 2)

    // B cria uma conta própria (id no intervalo de B, mais alto que o de A).
    const contaB = criarERegistar(ctxB, offsetB, 'contas', contaBase('Conta B'))

    // Sync B -> servidor -> A.
    await sincronizar(ctxB, offsetB, 0, servidor, chaveSync)
    await sincronizar(ctxA, offsetA, 0, servidor, chaveSync)

    // A tem as duas contas (a sua e a de B), sem perder nenhuma.
    const contasA = ctxA.consultar('SELECT * FROM Conta ORDER BY id_conta')
    expect(contasA).toHaveLength(2)
    expect(contasA.map((c) => c.nome).sort()).toEqual(['Conta A', 'Conta B'])

    // A próxima conta criada em A continua no intervalo de A (não foi empurrada
    // para o intervalo de B pelos IDs importados).
    const proximaA = criarERegistar(ctxA, offsetA, 'contas', contaBase('Conta A2'))
    expect(Number(proximaA.id_conta)).toBe(offsetA + 2)
    expect(Number(proximaA.id_conta)).toBeLessThan(offsetB)
    expect(Number(proximaA.id_conta)).not.toBe(Number(contaB.id_conta))

    // E a de B também se mantém no intervalo de B.
    const proximaB = criarERegistar(ctxB, offsetB, 'contas', contaBase('Conta B2'))
    expect(Number(proximaB.id_conta)).toBe(offsetB + 2)
  })

  it('movimentos derivados (negativos) não colidem com movimentos manuais sincronizados', async () => {
    const servidor = criarServidor()
    const chaveSync = await importarChaveSync(gerarChaveSyncHex())

    const offsetA = baseParaIds(100)
    const offsetB = baseParaIds(500)

    const dbA = new SQL.Database()
    dbA.run(SCHEMA_SQL)
    definirBaseIds(criarContextoSqlJs(dbA), offsetA)
    dbA.run('PRAGMA foreign_keys = ON')
    const ctxA = criarContextoSqlJs(dbA, offsetA)

    const dbB = new SQL.Database()
    dbB.run(SCHEMA_SQL)
    definirBaseIds(criarContextoSqlJs(dbB), offsetB)
    dbB.run('PRAGMA foreign_keys = ON')
    const ctxB = criarContextoSqlJs(dbB, offsetB)

    // A cria um plano, uma conta, um gasto (movimento negativo) e um rendimento (ímpar).
    criarERegistar(ctxA, offsetA, 'planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    const contaA = criarERegistar(ctxA, offsetA, 'contas', contaBase('Conta A'))
    criarERegistar(ctxA, offsetA, 'gastos', {
      mes_ano: '10-2026',
      id_conta: contaA.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_gasto: 'Necessidade',
      subtipo: 'Alimentação',
      valor: 2500,
      descricao: 'Supermercado',
      data: '2026-10-05',
    })
    criarERegistar(ctxA, offsetA, 'rendimentos', {
      mes_ano: '10-2026',
      id_conta: contaA.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Salario',
      valor: 200000,
      descricao: 'Salário',
      data: '2026-10-01',
    })

    // Sync A -> B.
    await sincronizar(ctxA, offsetA, 0, servidor, chaveSync)
    await sincronizar(ctxB, offsetB, 0, servidor, chaveSync)

    // B cria um movimento manual (id positivo, no intervalo de B) e sincroniza.
    criarERegistar(ctxB, offsetB, 'movimentos', {
      id_conta: contaA.id_conta,
      tipo_operacao: 'Depósito',
      data: '2026-10-10',
      descricao: 'Depósito manual',
      valor: 5000,
      origem_investimento: 0,
    })
    await sincronizar(ctxB, offsetB, 0, servidor, chaveSync)
    await sincronizar(ctxA, offsetA, 0, servidor, chaveSync)

    // A tem os movimentos derivados (negativos) e o manual (positivo), sem colisão.
    const movimentosA = ctxA.consultar('SELECT * FROM Movimento ORDER BY id_movimento')
    const ids = movimentosA.map((m) => Number(m.id_movimento))
    expect(new Set(ids).size).toBe(ids.length) // todos únicos
    expect(ids.some((id) => id < 0)).toBe(true) // derivados negativos
    expect(ids.some((id) => id > 0)).toBe(true) // manual positivo

    // O saldo da conta A convergiu (gasto -2500 + rendimento +200000 + depósito +5000).
    const contaFinalA = ctxA.consultar('SELECT valor FROM Conta WHERE id_conta = ?', [contaA.id_conta])[0]
    expect(Number(contaFinalA.valor)).toBe(100000 - 2500 + 200000 + 5000)
  })
})

/** Sincroniza um dispositivo: push (próprios) + pull (novos) via servidor. */
async function sincronizar(
  ctx: ContextoBD,
  offset: number,
  cursorPull: number,
  servidor: ReturnType<typeof criarServidor>,
  chave: CryptoKey,
): Promise<void> {
  const proprios = ctx.consultar(
    'SELECT id_evento, tipo, recurso, chave, dados, criado_em FROM Evento WHERE id_evento > ? AND id_evento <= ? ORDER BY id_evento',
    [offset, offset + ESPACAMENTO],
  )
  const eventos = await Promise.all(
    proprios.map(async (e) => ({
      id_evento: Number(e.id_evento),
      payload: await cifrarTexto(chave, JSON.stringify(e)),
    })),
  )

  const todos = servidor.guardar(eventos)
  const novos = todos.filter((e) => e.seq > cursorPull)

  const claros: Linha[] = []
  for (const e of novos) {
    claros.push(JSON.parse(await decifrarTexto(chave, e.payload)) as Linha)
  }
  if (claros.length) aplicarEventos(ctx, claros)
}
