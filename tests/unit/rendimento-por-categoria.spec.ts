import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { configRecurso, criarRecurso } from '../../app/db/repositorio'
import { garantirSchemaSync } from '../../app/db/migracoes'
import { ERRO_CATEGORIA_RENDIMENTO, exigirPlanoAtivoRendimento } from '../../app/db/regras-operacoes'
import { resumosDoEspaco } from '../../app/db/regras-gastos'
import { calcularPlanos } from '../../app/utils/plano'
import type { PercentagensPlano, Plano, Rendimento } from '../../app/types/dominio'

const plano: Plano = { id_plano: '11-2026|EUR', mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR', estado: 'Ativo' }
const perc: PercentagensPlano = {
  id_percentagem_plano: 1,
  mes_ano: '11-2026',
  sigla_da_moeda: 'EUR',
  percentagem_necessidade: 0.5,
  percentagem_lazer: 0.3,
  percentagem_poupanca: 0.2,
  reforco_necessidade: 1000,
  reforco_lazer: 0,
  reforco_poupanca: 0,
}
const rend = (valor: number, categoria: Rendimento['categoria'] = null): Rendimento => ({
  id_rendimento: 1,
  mes_ano: '11-2026',
  id_conta: 1,
  moeda: 'Euro',
  sigla_da_moeda: 'EUR',
  tipo_de_rendimento: categoria ? 'Por Categoria' : 'Salario',
  valor,
  descricao: 'x',
  data: null,
  categoria,
})

describe('rendimento «Por Categoria»', () => {
  it('não é repartido: entra todo como reforço da categoria escolhida', () => {
    const r = calcularPlanos([plano], [perc], [rend(100000), rend(20000, 'Lazer'), rend(5000, 'Necessidade')], [])['11-2026|EUR']!
    expect(r.rendimentoRegistado).toBe(100000)
    expect(r.rendimentoPorCategoria).toEqual({ Necessidade: 5000, Lazer: 20000, Poupanca: 0 })
    const [n, l, p] = r.categorias
    expect([n!.base, l!.base, p!.base]).toEqual([50000, 30000, 20000])
    expect([n!.reforco, l!.reforco, p!.reforco]).toEqual([6000, 20000, 0])
    expect([n!.orcado, l!.orcado, p!.orcado]).toEqual([56000, 50000, 20000])
  })

  it('na Poupança soma ao valor da Poupança do plano', () => {
    const r = calcularPlanos([plano], [perc], [rend(10000, 'Poupanca')], [])['11-2026|EUR']!
    expect(r.categorias.map((c) => c.orcado)).toEqual([1000, 0, 10000])
  })

  it('a migração alarga a CHECK e acrescenta a coluna; o servidor exige a categoria', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    // Base de antes: sem «Por Categoria», a coluna `categoria` nem os lembretes de rendimentos.
    const semLembretes = SCHEMA_SQL.replace(/CREATE TABLE IF NOT EXISTS Lembrete_Rendimento \([\s\S]*?\n\);\n/, '').replace(
      /CREATE INDEX[^\n]*Lembrete_Rendimento[^\n]*\n/,
      '',
    )
    const antigo = semLembretes.replace(", 'Por Categoria'", '').replace(
      /,\n\s*-- Só no tipo «Por Categoria»[^\n]*\n[^\n]*\n\s*categoria TEXT CHECK[^\n]*/,
      '',
    )
    expect(antigo).not.toContain('Por Categoria')
    db.run(antigo)
    garantirSchemaSync(db, SCHEMA_SQL)
    garantirSchemaSync(db, SCHEMA_SQL) // idempotente
    db.run('PRAGMA foreign_keys = ON')
    const ctx = criarContextoSqlJs(db)

    const conta = criarRecurso(ctx, configRecurso('contas'), {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 0,
      nome: 'Ordem',
    })
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    criarRecurso(ctx, configRecurso('percentagens-plano'), {
      mes_ano: '11-2026',
      sigla_da_moeda: 'EUR',
      percentagem_necessidade: 50,
      percentagem_lazer: 30,
      percentagem_poupanca: 20,
    })
    const corpo: Record<string, unknown> = {
      mes_ano: '11-2026',
      id_conta: conta.id_conta,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Por Categoria',
      valor: 15000,
      descricao: 'Prémio',
    }
    expect(() => exigirPlanoAtivoRendimento(ctx, corpo, null)).toThrow(ERRO_CATEGORIA_RENDIMENTO)
    expect(() => exigirPlanoAtivoRendimento(ctx, { ...corpo, categoria: 'Outra' }, null)).toThrow(ERRO_CATEGORIA_RENDIMENTO)
    corpo.categoria = 'Lazer'
    exigirPlanoAtivoRendimento(ctx, corpo, null)
    criarRecurso(ctx, configRecurso('rendimentos'), corpo)

    // A conta é creditada e o Lazer do plano recebe o valor inteiro.
    expect(ctx.consultar('SELECT valor FROM Conta')).toEqual([{ valor: 15000 }])
    const lazer = resumosDoEspaco(ctx)['11-2026|EUR']!.categorias.find((c) => c.tipo === 'Lazer')!
    expect(lazer.base).toBe(0)
    expect(lazer.reforco).toBe(15000)

    // Noutro tipo, a categoria fica a NULL.
    const salario: Record<string, unknown> = { ...corpo, tipo_de_rendimento: 'Salario', categoria: 'Lazer' }
    exigirPlanoAtivoRendimento(ctx, salario, null)
    expect(salario.categoria).toBeNull()
  })
})
