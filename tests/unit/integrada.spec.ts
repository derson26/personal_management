import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { atualizarRecurso, configRecurso, criarRecurso, type ContextoBD } from '../../app/db/repositorio'
import { converter, integrar, totaisPorMoeda, type ContaIntegrada } from '../../app/utils/integrada'

const conta = (p: Partial<ContaIntegrada>): ContaIntegrada => ({
  moeda: 'Euro',
  sigla_da_moeda: 'EUR',
  tipo_de_conta: 'Ordem',
  subtipo_de_conta: null,
  valor: 0,
  valor_atual: 0,
  ...p,
})

describe('análise integrada', () => {
  const contas = [
    conta({ valor: 100_000 }),
    conta({ tipo_de_conta: 'Investimento', valor: 10_000, valor_atual: 40_000 }),
    conta({ tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', valor: 5_000, valor_atual: 99_999 }),
    conta({ moeda: 'Dobra', sigla_da_moeda: 'STN', valor: 2_450_000 }),
  ]

  it('soma cada moeda (com a carteira só nas contas de investimento)', () => {
    expect(totaisPorMoeda(contas)).toEqual([
      { sigla: 'EUR', moeda: 'Euro', total: 155_000, contas: 3 },
      { sigla: 'STN', moeda: 'Dobra', total: 2_450_000, contas: 1 },
    ])
  })

  it('converte com 1 destino = taxa e soma o património', () => {
    expect(converter(115_000, 1.15)).toBe(100_000)
    const r = integrar(totaisPorMoeda(contas), 'GBP', { EUR: 1.25, STN: 30.625 })
    expect(r.linhas.map((l) => l.convertido)).toEqual([124_000, 80_000])
    expect(r.total).toBe(204_000)
    expect(r.semTaxa).toEqual([])
  })

  it('a própria moeda de destino não precisa de taxa; sem taxa fica de fora e é indicada', () => {
    const r = integrar(totaisPorMoeda(contas), 'EUR', {})
    expect(r.linhas[0]).toMatchObject({ sigla: 'EUR', taxa: 1, convertido: 155_000 })
    expect(r.linhas[1]).toMatchObject({ sigla: 'STN', taxa: null, convertido: null })
    expect(r.total).toBe(155_000)
    expect(r.semTaxa).toEqual(['STN'])
  })
})

describe('taxas de câmbio na BD', () => {
  let ctx: ContextoBD
  beforeEach(async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    db.run(SCHEMA_SQL)
    ctx = criarContextoSqlJs(db)
  })

  it('guarda, atualiza e recusa duplicados ou valores inválidos', () => {
    const cfg = configRecurso('taxas-cambio')
    const taxa = criarRecurso(ctx, cfg, { sigla_destino: 'GBP', sigla_moeda: 'EUR', valor: 1.15 })
    expect(taxa).toMatchObject({ sigla_destino: 'GBP', sigla_moeda: 'EUR', valor: 1.15 })
    expect(atualizarRecurso(ctx, cfg, taxa.id_taxa, { valor: 1.17 })).toMatchObject({ valor: 1.17 })
    expect(() => criarRecurso(ctx, cfg, { sigla_destino: 'GBP', sigla_moeda: 'EUR', valor: 2 })).toThrow(
      'Já existe uma taxa de câmbio para estas moedas.',
    )
    expect(() => criarRecurso(ctx, cfg, { sigla_destino: 'GBP', sigla_moeda: 'STN', valor: 0 })).toThrow()
    expect(() => criarRecurso(ctx, cfg, { sigla_destino: 'EUR', sigla_moeda: 'EUR', valor: 1 })).toThrow()
  })
})
