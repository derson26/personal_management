import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { ehSqlite, validarBackup } from '../../app/db/backup'
import { garantirSchemaSync } from '../../app/db/migracoes'

const SQL = await initSqlJs()

describe('validação de backups', () => {
  it('reconhece o cabeçalho SQLite', () => {
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    expect(ehSqlite(db.export())).toBe(true)
    expect(ehSqlite(new TextEncoder().encode('não é sqlite'))).toBe(false)
  })

  it('aceita uma cópia desta app e recusa outras bases SQLite', () => {
    const app = new SQL.Database()
    app.run(SCHEMA_SQL)
    expect(() => validarBackup(app.export(), SQL)).not.toThrow()

    const outra = new SQL.Database()
    outra.run('CREATE TABLE x (a INTEGER)')
    expect(() => validarBackup(outra.export(), SQL)).toThrow('tabelas em falta')
    expect(() => validarBackup(new Uint8Array([1, 2, 3]), SQL)).toThrow('SQLite válida')
  })
})

describe('garantirSchemaSync', () => {
  it('cria a tabela Evento com relógio e é idempotente', () => {
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    garantirSchemaSync(db, SCHEMA_SQL)
    garantirSchemaSync(db, SCHEMA_SQL)
    const colunas = (db.exec("PRAGMA table_info('Evento')")[0]?.values ?? []).map((l) => l[1])
    expect(colunas).toContain('relogio')
    const triggers = db.exec("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_plano_nao_anterior'")
    expect(triggers).toHaveLength(0)
  })
})
