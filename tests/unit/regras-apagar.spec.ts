import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { configRecurso, criarRecurso, removerRecurso, type ContextoBD } from '../../app/db/repositorio'
import {
  ERRO_CONTA_COM_ACOES,
  ERRO_CONTA_COM_MOVIMENTOS,
  ERRO_PLANO_COM_MOVIMENTOS,
  exigirContaSemMovimentos,
  exigirPlanoSemMovimentos,
} from '../../app/db/regras-apagar'
import { transferencia } from '../../app/db/operacoes'
import { bloqueioApagarConta, planoTemMovimentos } from '../../app/utils/apagar'
import { formatarHoraUtc } from '../../app/utils/formato'

let ctx: ContextoBD

beforeEach(async () => {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  ctx = criarContextoSqlJs(db)
})

const conta = (nome: string, tipo = 'Ordem', valor = 0) =>
  Number(
    criarRecurso(ctx, configRecurso('contas'), {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: tipo,
      iban_id: `PT-${nome}`,
      valor,
      nome,
    }).id_conta,
  )

const plano = () => {
  criarRecurso(ctx, configRecurso('planos'), { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  criarRecurso(ctx, configRecurso('percentagens-plano'), {
    mes_ano: '12-2026',
    sigla_da_moeda: 'EUR',
    percentagem_necessidade: 50,
    percentagem_lazer: 30,
    percentagem_poupanca: 20,
  })
  return '12-2026|EUR'
}

describe('contas com movimentos não se apagam', () => {
  it('uma conta sem movimentos pode ser apagada', () => {
    const id = conta('Nova')
    expect(() => exigirContaSemMovimentos(ctx, id)).not.toThrow()
    removerRecurso(ctx, configRecurso('contas'), id)
  })

  it('recusa com movimentos no extrato (também como contraparte de uma transferência)', () => {
    const origem = conta('Origem')
    const destino = conta('Destino')
    criarRecurso(ctx, configRecurso('movimentos'), {
      id_conta: origem,
      tipo_operacao: 'Depósito',
      data: '2026-12-01',
      valor: 10000,
    })
    expect(() => exigirContaSemMovimentos(ctx, origem)).toThrow(ERRO_CONTA_COM_MOVIMENTOS)
    expect(() => exigirContaSemMovimentos(ctx, destino)).not.toThrow()
    plano()
    transferencia(ctx, { id_conta_origem: origem, id_conta_destino: destino, valor: 1000, data: '2026-12-02' })
    expect(() => exigirContaSemMovimentos(ctx, destino)).toThrow(ERRO_CONTA_COM_MOVIMENTOS)
  })

  it('recusa uma conta de investimento com ações', () => {
    const corretora = conta('Corretora', 'Investimento')
    criarRecurso(ctx, configRecurso('posicoes-investimento'), {
      id_conta: corretora,
      tipo: 'Ação',
      ticker: 'Apple',
      nome: 'Apple',
      industria: 'Tecnologia',
      quantidade: 1,
    })
    expect(() => exigirContaSemMovimentos(ctx, corretora)).toThrow(ERRO_CONTA_COM_ACOES)
  })
})

describe('planos com movimentos não se apagam', () => {
  it('um plano sem gastos, rendimentos nem reforços pode ser apagado', () => {
    const id = plano()
    expect(() => exigirPlanoSemMovimentos(ctx, id)).not.toThrow()
  })

  it('recusa com rendimentos', () => {
    const id = plano()
    const ordem = conta('Ordem')
    criarRecurso(ctx, configRecurso('rendimentos'), {
      mes_ano: '12-2026',
      id_conta: ordem,
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_rendimento: 'Salario',
      valor: 100000,
      descricao: 'Salário',
    })
    expect(() => exigirPlanoSemMovimentos(ctx, id)).toThrow(ERRO_PLANO_COM_MOVIMENTOS)
  })

  it('recusa com reforços', () => {
    const id = plano()
    ctx.executar("UPDATE Percentagem_Plano SET reforco_lazer = 5000 WHERE mes_ano = '12-2026'")
    expect(() => exigirPlanoSemMovimentos(ctx, id)).toThrow(ERRO_PLANO_COM_MOVIMENTOS)
  })
})

describe('no cliente', () => {
  it('bloqueioApagarConta: movimentos (conta ou contraparte) e ações', () => {
    const movimentos = [{ id_conta: 1, id_conta_contraparte: 2 }]
    expect(bloqueioApagarConta(1, movimentos, [])).toBe('movimentos')
    expect(bloqueioApagarConta(2, movimentos, [])).toBe('movimentos')
    expect(bloqueioApagarConta(3, movimentos, [{ id_conta: 3 }])).toBe('acoes')
    expect(bloqueioApagarConta(4, movimentos, [{ id_conta: 3 }])).toBeNull()
  })

  it('planoTemMovimentos: gastos, rendimentos e reforços do mesmo plano', () => {
    const p = { mes_ano: '12-2026', sigla_da_moeda: 'EUR' }
    const outro = { mes_ano: '12-2026', sigla_da_moeda: 'USD' }
    const semReforco = { ...p, reforco_necessidade: 0, reforco_lazer: 0, reforco_poupanca: 0 }
    expect(planoTemMovimentos(p, [outro], [outro], [semReforco], [outro])).toBe(false)
    expect(planoTemMovimentos(p, [p], [], [], [])).toBe(true)
    expect(planoTemMovimentos(p, [], [p], [], [])).toBe(true)
    expect(planoTemMovimentos(p, [], [], [{ ...semReforco, reforco_lazer: 100 }], [])).toBe(true)
    expect(planoTemMovimentos(p, [], [], [semReforco], [p])).toBe(true)
  })

  it('formatarHoraUtc mostra hora:minutos:segundos (hora local)', () => {
    expect(formatarHoraUtc('2026-12-04 10:05:09')).toMatch(/^\d{2}:05:09$/)
    expect(formatarHoraUtc(null)).toBe('')
    expect(formatarHoraUtc('x')).toBe('')
  })
})
