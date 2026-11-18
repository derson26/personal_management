import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { configRecurso, criarRecurso } from '../../app/db/repositorio'
import { fotografarPoupanca } from '../../app/db/poupanca-plano'
import { migrarPoupancaPlano } from '../../app/db/migracoes'
import { composicaoPoupanca, resumoPoupancaPlano, setaVariacao, type ContaPoupanca } from '../../app/utils/poupanca-plano'

const conta = (parcial: Partial<ContaPoupanca>): ContaPoupanca => ({
  id_conta: 1,
  nome: 'Conta',
  moeda: 'Euro',
  sigla_da_moeda: 'EUR',
  tipo_de_conta: 'Poupança',
  subtipo_de_conta: 'Poupança Normal',
  valor: 0,
  valor_atual: 0,
  atualizado_em: null,
  ...parcial,
})

describe('poupança do plano: antes, depois e variação', () => {
  it('soma como o desafio (Poupança + investimento com carteira) e calcula a variação', () => {
    const contas = [
      conta({ id_conta: 1, valor: 100_000, atualizado_em: '2026-11-05 10:00:00' }),
      conta({ id_conta: 2, tipo_de_conta: 'Investimento', subtipo_de_conta: null, valor: 10_000, valor_atual: 40_000, atualizado_em: '2026-11-08 09:00:00' }),
      conta({ id_conta: 3, tipo_de_conta: 'Ordem', subtipo_de_conta: null, valor: 999_999, atualizado_em: '2026-11-09 09:00:00' }),
    ]
    const r = resumoPoupancaPlano(
      { sigla_da_moeda: 'EUR', poupanca_inicial: 120_000, poupanca_inicial_em: '2026-11-01 08:00:00' },
      contas,
    )
    // 1000 + (100 + 400) = 1500 €; a conta à Ordem não conta (nem a sua data).
    expect(r).toEqual({
      antes: 120_000,
      antesEm: '2026-11-01 08:00:00',
      depois: 150_000,
      depoisEm: '2026-11-08 09:00:00',
      variacao: 30_000,
    })
  })

  it('sem fotografia (planos antigos) não há variação', () => {
    const r = resumoPoupancaPlano({ sigla_da_moeda: 'EUR' }, [conta({ valor: 5_000 })])
    expect(r).toMatchObject({ antes: null, depois: 5_000, variacao: null })
  })

  it('poupança atual: separa contas Poupança e investimento (com carteira), na moeda pedida', () => {
    const contas = [
      conta({ id_conta: 1, valor: 100_000 }),
      conta({ id_conta: 2, subtipo_de_conta: 'Poupança Seguro', valor: 20_000 }),
      conta({ id_conta: 3, tipo_de_conta: 'Investimento', subtipo_de_conta: null, valor: 10_000, valor_atual: 40_000 }),
      conta({ id_conta: 4, tipo_de_conta: 'Ordem', subtipo_de_conta: null, valor: 999_999 }),
      conta({ id_conta: 5, sigla_da_moeda: 'STN', valor: 777 }),
    ]
    expect(composicaoPoupanca(contas, 'EUR')).toEqual({ poupanca: 120_000, investimento: 50_000, total: 170_000 })
    expect(composicaoPoupanca(contas, 'USD')).toEqual({ poupanca: 0, investimento: 0, total: 0 })
  })

  it('seta: ↑ sobe, ↓ desce, → igual', () => {
    expect([setaVariacao(1), setaVariacao(-1), setaVariacao(0)]).toEqual(['↑', '↓', '→'])
  })
})

describe('fotografia ao criar o plano e migração', () => {
  async function base() {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    migrarPoupancaPlano(db) // cria os triggers de Conta.atualizado_em (como o servidor ao abrir)
    return { db, ctx: criarContextoSqlJs(db) }
  }
  const novaConta = (extra: Record<string, unknown>) => ({
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    iban_id: 'PT',
    nome: 'C',
    ...extra,
  })

  it('guarda o total poupado no plano e não muda depois; a conta regista a última alteração', async () => {
    const { ctx } = await base()
    const ordem = criarRecurso(ctx, configRecurso('contas'), novaConta({ tipo_de_conta: 'Ordem', valor: 0 }))
    criarRecurso(
      ctx,
      configRecurso('contas'),
      novaConta({ tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', id_conta_mae: ordem.id_conta, valor: 50_000 }),
    )
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    fotografarPoupanca(ctx, '11-2026|EUR')
    const plano = ctx.consultar('SELECT * FROM Plano')[0]!
    expect(plano.poupanca_inicial).toBe(50_000)
    expect(String(plano.poupanca_inicial_em)).toMatch(/^\d{4}-\d{2}-\d{2} /)

    ctx.executar('UPDATE Conta SET valor = 70000 WHERE tipo_de_conta = ?', ['Poupança'])
    expect(ctx.consultar('SELECT poupanca_inicial FROM Plano')[0]!.poupanca_inicial).toBe(50_000)
    expect(ctx.consultar("SELECT atualizado_em FROM Conta WHERE tipo_de_conta = 'Poupança'")[0]!.atualizado_em).toBeTruthy()
  })

  it('bases antigas: acrescenta as colunas e só o plano Ativo recebe a fotografia', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(`
      CREATE TABLE Plano (mes_ano TEXT PRIMARY KEY, moeda TEXT, sigla_da_moeda TEXT, estado TEXT);
      CREATE TABLE Conta (id_conta INTEGER PRIMARY KEY, moeda TEXT, sigla_da_moeda TEXT, tipo_de_conta TEXT,
        subtipo_de_conta TEXT, iban_id TEXT, valor INTEGER, valor_investido INTEGER DEFAULT 0,
        valor_atual INTEGER DEFAULT 0, nome TEXT, id_conta_mae INTEGER);
      INSERT INTO Plano VALUES ('10-2026', 'Euro', 'EUR', 'Anterior'), ('11-2026', 'Euro', 'EUR', 'Ativo');
      INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, subtipo_de_conta, iban_id, valor, nome)
        VALUES ('Euro', 'EUR', 'Poupança', 'Poupança Normal', 'PT', 30000, 'P');
    `)
    migrarPoupancaPlano(db)
    migrarPoupancaPlano(db) // idempotente
    const linhas = db.exec('SELECT mes_ano, poupanca_inicial FROM Plano ORDER BY mes_ano')[0]!.values
    expect(linhas).toEqual([
      ['10-2026', null],
      ['11-2026', 30000],
    ])
    db.run('UPDATE Conta SET valor = 40000')
    expect(db.exec('SELECT atualizado_em FROM Conta')[0]!.values[0]![0]).toBeTruthy()
  })
})

describe('migrarPoupancaPlano indica quando há dados a gravar', () => {
  it('true só na primeira vez que fotografa o plano Ativo', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    expect(migrarPoupancaPlano(db)).toBe(false) // sem planos
    db.run("INSERT INTO Plano (mes_ano, moeda, sigla_da_moeda) VALUES ('11-2026', 'Euro', 'EUR')")
    expect(migrarPoupancaPlano(db)).toBe(true)
    expect(migrarPoupancaPlano(db)).toBe(false)
  })
})
