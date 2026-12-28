import { readFileSync } from 'node:fs'
import initSqlJs from 'sql.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { definirBd, executorPglite } from '../../server/lib/bd'
import { listarEspacos, registarUtilizador } from '../../server/lib/contas'
import { aplicarOperacao, lerOperacao, limparCacheEspacos, obterSnapshot, type Operacao } from '../../server/lib/espaco'
import { SCHEMA_SQL } from '../../app/db/schema'
import { garantirSchemaSync } from '../../app/db/migracoes'

/** Gastos e transferências com o estado Pendente/Efetuado, pelo motor do servidor. */
describe('estado Pendente / Efetuado', { timeout: 30_000 }, () => {
  let correr: (op: Operacao) => Promise<unknown>
  let ler: (sql: string) => Promise<unknown[][]>
  let contas: number[]

  const criar = async (recurso: string, corpo: Record<string, unknown>) =>
    ((await correr({ tipo: 'criar', recurso, corpo })) as { linha: Record<string, unknown> }).linha
  const saldos = async () => (await ler('SELECT valor FROM Conta ORDER BY id_conta')).flat()
  const movimentos = async () => Number((await ler('SELECT COUNT(*) FROM Movimento'))[0]![0])
  const conta = (nome: string, valor: number, extra = {}) =>
    criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor, nome, ...extra })
  const plano = async (mes: string) => {
    await criar('planos', { mes_ano: mes, moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await criar('percentagens-plano', {
      mes_ano: mes, sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
      reforco_necessidade: 20000,
    })
  }
  const gasto = (extra = {}) => ({
    mes_ano: '10-2026', id_conta: contas[0], moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_gasto: 'Necessidade',
    subtipo: 'Outros', valor: 5000, descricao: 'Luz', data: '2026-10-05', ...extra,
  })
  const transf = (extra = {}) => ({
    id_conta_origem: contas[0], id_conta_destino: contas[1], valor: 3000, taxa: 0, data: '2026-10-06', descricao: 'Renda', ...extra,
  })

  beforeEach(async () => {
    limparCacheEspacos()
    definirBd(await executorPglite())
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const id = (await listarEspacos(u.id))[0]!.id
    correr = async (op) => (await aplicarOperacao(id, u.id, op, 'Ana')).resultado
    ler = async (sql) => {
      const SQL = await initSqlJs()
      const db = new SQL.Database((await obterSnapshot(id)).bytes)
      const linhas = db.exec(sql)[0]?.values ?? []
      db.close()
      return linhas
    }
    contas = [Number((await conta('A', 10000)).id_conta), Number((await conta('B', 0)).id_conta)]
    await plano('10-2026')
  }, 30_000)

  it('gasto pendente não debita a conta; efetuado debita; voltar a pendente devolve', async () => {
    const { id_gasto } = await criar('gastos', gasto({ estado: 'Pendente' }))
    expect(await saldos()).toEqual([10000, 0])
    expect(await movimentos()).toBe(0)

    const mudar = (estado: string) =>
      correr({ tipo: 'atualizar', recurso: 'gastos', chave: Number(id_gasto), corpo: { estado } })
    await mudar('Efetuado')
    expect(await saldos()).toEqual([5000, 0])
    expect(await ler('SELECT valor, saldo_apos, origem_id FROM Movimento')).toEqual([[-5000, 5000, id_gasto]])
    await mudar('Pendente')
    expect(await saldos()).toEqual([10000, 0])
    expect(await movimentos()).toBe(0)
    await expect(mudar('Outro')).rejects.toThrow('O estado do gasto')
  })

  it('gasto: sem estado fica Efetuado; apagar um pendente não mexe no saldo', async () => {
    expect((await criar('gastos', gasto())).estado).toBe('Efetuado')
    expect(await saldos()).toEqual([5000, 0])
    const { id_gasto } = await criar('gastos', gasto({ estado: 'Pendente' }))
    await correr({ tipo: 'remover', recurso: 'gastos', chave: Number(id_gasto) })
    expect(await saldos()).toEqual([5000, 0])
  })

  it('gasto pendente: conta para o plano e só exige saldo ao efetuar', async () => {
    // 200 € disponíveis no plano e 100 € na conta.
    const { id_gasto } = await criar('gastos', gasto({ valor: 15000, estado: 'Pendente' }))
    await expect(criar('gastos', gasto({ valor: 6000 }))).rejects.toThrow('excede o valor disponível')
    await expect(
      correr({ tipo: 'atualizar', recurso: 'gastos', chave: Number(id_gasto), corpo: { estado: 'Efetuado' } }),
    ).rejects.toThrow('Saldo insuficiente')
    expect(await ler('SELECT estado FROM Gasto')).toEqual([['Pendente']])
  })

  it('gasto pendente de um plano que já não é o Ativo ainda se efetua, mas não se altera', async () => {
    const { id_gasto } = await criar('gastos', gasto({ estado: 'Pendente' }))
    await plano('11-2026')
    const mudar = (corpo: Record<string, unknown>) =>
      correr({ tipo: 'atualizar', recurso: 'gastos', chave: Number(id_gasto), corpo })
    await expect(mudar(gasto({ valor: 1, estado: 'Efetuado' }))).rejects.toThrow('plano ativo')
    await mudar(gasto({ estado: 'Efetuado', data: '2026-11-02' }))
    expect(await saldos()).toEqual([5000, 0])
    expect(await ler('SELECT data FROM Movimento')).toEqual([['2026-11-02']])
  })

  it('transferência pendente: não mexe no saldo até ser efetuada', async () => {
    const p = await criar('transferencias-pendentes', transf({ data: '2999-01-01' }))
    expect(p).toMatchObject({ valor: 3000, inserido_por: 'Ana', cambio: null })
    expect(await saldos()).toEqual([10000, 0])
    expect(await movimentos()).toBe(0)
    await expect(correr({ tipo: 'remover', recurso: 'contas', chave: contas[1]! })).rejects.toThrow('não pode ser apagada')

    const idPendente = Number(p.id_pendente)
    // Data futura: só com uma data que já chegou.
    await expect(correr({ tipo: 'efetuar-transferencia', idPendente, corpo: {} })).rejects.toThrow('futura')
    await correr(lerOperacao({ tipo: 'efetuar-transferencia', idPendente, corpo: { data: '2026-10-06', valor: 4000 } }))
    expect(await saldos()).toEqual([6000, 4000])
    expect(await movimentos()).toBe(2)
    expect(await ler('SELECT * FROM Transferencia_Pendente')).toEqual([])
    // Não se efetua duas vezes.
    await expect(correr({ tipo: 'efetuar-transferencia', idPendente, corpo: {} })).rejects.toThrow('não encontrado')
  })

  it('transferência pendente sem saldo ao efetuar: recusa e continua pendente; edita e elimina', async () => {
    const chave = Number((await criar('transferencias-pendentes', transf({ valor: 5000 }))).id_pendente)
    // Só uma correção manual (acerto) pode baixar o saldo para menos do que o reservado.
    await criar('movimentos', { id_conta: contas[0], tipo_operacao: 'Acerto', data: '2026-10-06', descricao: 'Acerto', valor: -8000 })
    await expect(correr({ tipo: 'efetuar-transferencia', idPendente: chave, corpo: {} })).rejects.toThrow('Saldo insuficiente')
    expect(await ler('SELECT valor FROM Transferencia_Pendente')).toEqual([[5000]])
    await correr({ tipo: 'atualizar', recurso: 'transferencias-pendentes', chave, corpo: { valor: 100 } })
    expect(await ler('SELECT valor FROM Transferencia_Pendente')).toEqual([[100]])
    await correr({ tipo: 'remover', recurso: 'transferencias-pendentes', chave })
    expect(await saldos()).toEqual([2000, 0])
  })

  it('transferência pendente: o valor + taxa ficam reservados e nenhuma operação os gasta', async () => {
    const RESERVADO = 'reservada em transferências pendentes'
    await expect(criar('transferencias-pendentes', transf({ valor: 10001 }))).rejects.toThrow('saldo disponível da conta de origem')
    const chave = Number((await criar('transferencias-pendentes', transf({ valor: 6900, taxa: 100 }))).id_pendente)
    // Disponível: 10000 − 7000 = 3000.
    await expect(criar('transferencias-pendentes', transf({ valor: 3001 }))).rejects.toThrow('saldo disponível da conta de origem')
    await expect(correr({ tipo: 'transferencia', corpo: transf({ valor: 3001 }) })).rejects.toThrow(RESERVADO)
    await expect(criar('gastos', gasto({ valor: 3001 }))).rejects.toThrow(RESERVADO)
    const carteira = Number((await conta('Bolso', 0, { tipo_de_conta: 'Carteira' })).id_conta)
    const levantar = (valor: number) =>
      correr({ tipo: 'levantamento', corpo: { id_conta: contas[0], id_conta_destino: carteira, valor, taxa: 0, data: '2026-10-06' } })
    await expect(levantar(3001)).rejects.toThrow(RESERVADO)
    expect(await saldos()).toEqual([10000, 0, 0])
    expect(await movimentos()).toBe(0)

    // Até ao disponível passa; editar a pendente não conta a sua própria reserva.
    await levantar(1000)
    await correr({ tipo: 'transferencia', corpo: transf({ valor: 1000 }) })
    await correr({ tipo: 'atualizar', recurso: 'transferencias-pendentes', chave, corpo: { valor: 7900 } })
    await expect(
      correr({ tipo: 'atualizar', recurso: 'transferencias-pendentes', chave, corpo: { valor: 7901 } }),
    ).rejects.toThrow('saldo disponível da conta de origem')
    // Efetuar gasta a própria reserva (valor + taxa).
    await correr({ tipo: 'efetuar-transferencia', idPendente: chave, corpo: {} })
    expect(await saldos()).toEqual([0, 8900, 1000])
  })

  it('eliminar a pendente liberta o valor', async () => {
    const chave = Number((await criar('transferencias-pendentes', transf({ valor: 10000 }))).id_pendente)
    await expect(correr({ tipo: 'transferencia', corpo: transf({ valor: 1 }) })).rejects.toThrow('reservada')
    await correr({ tipo: 'remover', recurso: 'transferencias-pendentes', chave })
    await correr({ tipo: 'transferencia', corpo: transf({ valor: 10000 }) })
    expect(await saldos()).toEqual([0, 10000])
  })

  it('transferência pendente: aplica as regras das contas e do câmbio', async () => {
    await expect(criar('transferencias-pendentes', transf({ id_conta_destino: contas[0] }))).rejects.toThrow('diferentes')
    const usd = Number((await conta('U', 0, { moeda: 'Dólar', sigla_da_moeda: 'USD' })).id_conta)
    await expect(criar('transferencias-pendentes', transf({ id_conta_destino: usd }))).rejects.toThrow('câmbio')
    const p = await criar('transferencias-pendentes', transf({ id_conta_destino: usd, cambio: 1.5 }))
    await correr({ tipo: 'efetuar-transferencia', idPendente: Number(p.id_pendente), corpo: {} })
    expect(await saldos()).toEqual([7000, 0, 4500])
  })
})

describe('migração do estado', () => {
  it('base antiga: os gastos ficam Efetuado, o saldo não muda e os pendentes funcionam', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(readFileSync(new URL('./fixtures/schema-v0.23.sql', import.meta.url), 'utf8'))
    db.run(`
      INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome) VALUES ('Euro', 'EUR', 'Ordem', 'PT50', 100000, 'Ordem');
      INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('11-2026', 'Euro', 'EUR');
      INSERT INTO Gasto (mes_ano, id_conta, moeda, sigla_da_moeda, tipo_de_gasto, subtipo, valor, descricao)
        VALUES ('11-2026', 1, 'Euro', 'EUR', 'Lazer', 'Outros', 1000, 'Jantar');
    `)
    garantirSchemaSync(db, SCHEMA_SQL)
    garantirSchemaSync(db, SCHEMA_SQL)
    const valores = (sql: string) => db.exec(sql)[0]?.values ?? []
    expect(valores('SELECT estado FROM Gasto')).toEqual([['Efetuado']])
    expect(valores('SELECT valor FROM Conta')).toEqual([[99000]])
    expect(valores('SELECT COUNT(*) FROM Transferencia_Pendente')).toEqual([[0]])
    db.run("UPDATE Gasto SET estado = 'Pendente'")
    expect(valores('SELECT valor FROM Conta')).toEqual([[100000]])
    db.run("UPDATE Gasto SET estado = 'Efetuado'")
    expect(valores('SELECT valor FROM Conta')).toEqual([[99000]])
  })
})
