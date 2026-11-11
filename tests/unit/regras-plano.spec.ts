import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { atualizarRecurso, configRecurso, criarRecurso, obterRecurso, type ContextoBD } from '../../app/db/repositorio'
import { comRegrasDeReforco, ERRO_REFORCO_NEGATIVO } from '../../app/db/regras-plano'

let ctx: ContextoBD
let id: number
let idConta: number

beforeEach(async () => {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
  const conta = criarRecurso(ctx, configRecurso('contas'), {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    iban_id: 'PT50',
    valor: 100000,
    nome: 'Ordem',
  })
  idConta = Number(conta.id_conta)
  criarRecurso(ctx, configRecurso('planos'), { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  const perc = criarRecurso(ctx, configRecurso('percentagens-plano'), {
    mes_ano: '11-2026',
    sigla_da_moeda: 'EUR',
    percentagem_necessidade: 50,
    percentagem_lazer: 30,
    percentagem_poupanca: 20,
  })
  id = Number(perc.id_percentagem_plano)
})

const config = () => configRecurso('percentagens-plano')

function reforcar(corpo: Record<string, unknown>) {
  return comRegrasDeReforco(ctx, id, corpo, () => atualizarRecurso(ctx, config(), id, corpo))
}

function gastarNecessidade(valor: number) {
  criarRecurso(ctx, configRecurso('gastos'), {
    mes_ano: '11-2026',
    id_conta: idConta,
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_gasto: 'Necessidade',
    subtipo: 'Outros',
    valor,
    descricao: 'Gasto',
  })
}

describe('reforços do plano', () => {
  it('aumentar é sempre possível', () => {
    reforcar({ reforco_necessidade: 5000, reforco_lazer: 1000 })
    expect(reforcar({ reforco_necessidade: 8000 })).toMatchObject({ reforco_necessidade: 8000, reforco_lazer: 1000 })
  })

  it('editar para baixo é possível sem gastos', () => {
    reforcar({ reforco_necessidade: 5000 })
    expect(reforcar({ reforco_necessidade: 0 })).toMatchObject({ reforco_necessidade: 0 })
  })

  it('editar para baixo só até ao que já foi gasto; abaixo disso é recusado', () => {
    reforcar({ reforco_necessidade: 5000 }) // Necessidade: 50 € de reforço, sem rendimentos
    gastarNecessidade(3000) // total da categoria: 20 €
    reforcar({ reforco_necessidade: 3000 }) // total fica 0 €: aceite
    expect(() => reforcar({ reforco_necessidade: 2999 })).toThrow(ERRO_REFORCO_NEGATIVO)
    // A edição recusada não fica gravada.
    expect(obterRecurso(ctx, config(), id).reforco_necessidade).toBe(3000)
  })

  it('não interfere com as outras alterações do plano (percentagens, Poupança)', () => {
    reforcar({ reforco_necessidade: 5000 })
    const corpo = { percentagem_necessidade: 40, percentagem_lazer: 40, percentagem_poupanca: 20 }
    expect(() => comRegrasDeReforco(ctx, id, corpo, () => atualizarRecurso(ctx, config(), id, corpo))).not.toThrow()
    expect(() => reforcar({ reforco_poupanca: 0 })).not.toThrow()
  })
})
