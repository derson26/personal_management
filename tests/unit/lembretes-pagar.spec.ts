import initSqlJs from 'sql.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { definirBd, executorPglite } from '../../server/lib/bd'
import { listarEspacos, registarUtilizador } from '../../server/lib/contas'
import { aplicarOperacao, lerOperacao, limparCacheEspacos, obterSnapshot } from '../../server/lib/espaco'
import { ERRO_LEMBRETE_CONTA, ERRO_LEMBRETE_PAGO } from '../../app/db/lembretes'
import { ERRO_SEM_DISPONIVEL, ERRO_SEM_PLANO_ATIVO } from '../../app/db/regras-gastos'

/** Lembrete de gasto manual: ao passar a «Pago» regista o gasto na conta e ficam ligados. */
describe('pagar um lembrete de gasto', { timeout: 30_000 }, () => {
  let correr: (op: unknown) => Promise<unknown>
  let ler: (sql: string) => Promise<unknown[][]>
  let idConta: number
  let idLembrete: number

  const moeda = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
  const criar = async (recurso: string, corpo: Record<string, unknown>) =>
    ((await correr({ tipo: 'criar', recurso, corpo })) as { linha: Record<string, unknown> }).linha
  const lembrete = (extra = {}) => ({
    mes_ano: '10-2026', ...moeda, tipo_de_gasto: 'Necessidade', subtipo: 'Habitação', valor: 5000, descricao: 'NOS', data: '2026-10-19', ...extra,
  })
  const pagar = (corpo: Record<string, unknown> = {}, pagamento: unknown = { id_conta: idConta, data: '2026-10-20' }) =>
    correr({ tipo: 'atualizar', recurso: 'lembretes-gasto', chave: idLembrete, corpo: { estado: 'Pago', ...corpo }, pagamento })
  const estado = () => ler('SELECT estado, id_gasto, data FROM Lembrete_Gasto')
  const saldo = async () => (await ler(`SELECT valor FROM Conta WHERE id_conta = ${idConta}`))[0]![0]

  beforeEach(async () => {
    limparCacheEspacos()
    definirBd(await executorPglite())
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const id = (await listarEspacos(u.id))[0]!.id
    correr = async (op) => (await aplicarOperacao(id, u.id, lerOperacao(op), 'Ana')).resultado
    ler = async (sql) => {
      const SQL = await initSqlJs()
      const db = new SQL.Database((await obterSnapshot(id)).bytes)
      const linhas = db.exec(sql)[0]?.values ?? []
      db.close()
      return linhas
    }
    idConta = Number((await criar('contas', { ...moeda, tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 0, nome: 'A' })).id_conta)
    await criar('planos', { mes_ano: '10-2026', ...moeda })
    await criar('percentagens-plano', {
      mes_ano: '10-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
    await criar('rendimentos', {
      mes_ano: '10-2026', id_conta: idConta, ...moeda, tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Ordenado', data: '2026-10-01',
    })
    idLembrete = Number((await criar('lembretes-gasto', lembrete())).id_lembrete)
  }, 30_000)

  it('regista o gasto com os dados do lembrete, debita a conta e liga-os', async () => {
    expect(await saldo()).toBe(100000)
    await pagar({ valor: 5699 })
    const [[idGasto]] = (await ler('SELECT id_gasto FROM Gasto')) as [[number]]
    expect(await ler('SELECT descricao, subtipo, valor, data, estado, id_conta, inserido_por FROM Gasto')).toEqual([
      ['NOS', 'Habitação', 5699, '2026-10-20', 'Efetuado', idConta, 'Ana'],
    ])
    expect(await estado()).toEqual([['Pago', idGasto, '2026-10-19']])
    expect(await saldo()).toBe(94301)

    // Já ligado: não se paga outra vez nem se muda o estado à mão.
    await expect(pagar()).rejects.toThrow(ERRO_LEMBRETE_PAGO)
    await correr({ tipo: 'atualizar', recurso: 'lembretes-gasto', chave: idLembrete, corpo: { estado: 'Não Pago' } })
    expect(await estado()).toEqual([['Pago', idGasto, '2026-10-19']])
  })

  it('o estado segue o gasto; apagado o gasto, volta a «Não Pago» e pode pagar-se de novo', async () => {
    await pagar()
    const [[idGasto]] = (await ler('SELECT id_gasto FROM Gasto')) as [[number]]
    const mudar = (valor: string) => correr({ tipo: 'atualizar', recurso: 'gastos', chave: idGasto, corpo: { estado: valor } })
    await mudar('Pendente')
    expect((await estado())[0]![0]).toBe('Não Pago')
    await mudar('Efetuado')
    expect((await estado())[0]![0]).toBe('Pago')
    await correr({ tipo: 'remover', recurso: 'gastos', chave: idGasto })
    expect(await estado()).toEqual([['Não Pago', null, '2026-10-19']])
    expect(await saldo()).toBe(100000)
    await pagar()
    expect(await ler('SELECT COUNT(*) FROM Gasto')).toEqual([[1]])
  })

  it('se o gasto for recusado, nada muda', async () => {
    await expect(pagar({ valor: 60000 })).rejects.toThrow(ERRO_SEM_DISPONIVEL)
    await expect(pagar({}, { id_conta: 999 })).rejects.toThrow(ERRO_LEMBRETE_CONTA)
    await expect(pagar({}, {})).rejects.toThrow(ERRO_LEMBRETE_CONTA)
    await criar('planos', { mes_ano: '11-2026', ...moeda })
    await expect(pagar()).rejects.toThrow(ERRO_SEM_PLANO_ATIVO)
    expect(await ler("SELECT estado, valor, id_gasto FROM Lembrete_Gasto WHERE mes_ano = '10-2026'")).toEqual([['Não Pago', 5000, null]])
    expect(await ler('SELECT COUNT(*) FROM Gasto')).toEqual([[0]])
    expect(await saldo()).toBe(100000)
  })
})
