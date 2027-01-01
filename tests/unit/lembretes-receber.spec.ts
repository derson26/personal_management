import initSqlJs from 'sql.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { definirBd, executorPglite } from '../../server/lib/bd'
import { listarEspacos, registarUtilizador } from '../../server/lib/contas'
import { aplicarOperacao, lerOperacao, limparCacheEspacos, obterSnapshot } from '../../server/lib/espaco'
import { ERRO_LEMBRETE_CONTA_DESTINO, ERRO_LEMBRETE_RECEBIDO } from '../../app/db/lembretes'
import { ERRO_RENDIMENTO_SEM_PLANO } from '../../app/db/regras-operacoes'

/** Lembrete de rendimento: ao passar a «Recebido» regista o rendimento na conta e ficam ligados. */
describe('receber um lembrete de rendimento', { timeout: 30_000 }, () => {
  let correr: (op: unknown) => Promise<unknown>
  let ler: (sql: string) => Promise<unknown[][]>
  let idConta: number
  let idLembrete: number

  const moeda = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
  const criar = async (recurso: string, corpo: Record<string, unknown>) =>
    ((await correr({ tipo: 'criar', recurso, corpo })) as { linha: Record<string, unknown> }).linha
  const lembrete = (extra = {}) => ({
    mes_ano: '10-2026', ...moeda, tipo_de_rendimento: 'Por Categoria', categoria: 'Lazer', valor: 5000, descricao: 'Prenda', data: '2026-10-19', ...extra,
  })
  const receber = (corpo: Record<string, unknown> = {}, pagamento: unknown = { id_conta: idConta, data: '2026-10-20' }) =>
    correr({ tipo: 'atualizar', recurso: 'lembretes-rendimento', chave: idLembrete, corpo: { estado: 'Recebido', ...corpo }, pagamento })
  const estado = () => ler('SELECT estado, id_rendimento, data FROM Lembrete_Rendimento')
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
    idLembrete = Number((await criar('lembretes-rendimento', lembrete())).id_lembrete)
  }, 30_000)

  it('regista o rendimento com os dados do lembrete, credita a conta e liga-os', async () => {
    await receber({ valor: 5699 })
    const [[idRendimento]] = (await ler('SELECT id_rendimento FROM Rendimento')) as [[number]]
    expect(
      await ler('SELECT descricao, tipo_de_rendimento, categoria, valor, data, id_conta, inserido_por FROM Rendimento'),
    ).toEqual([['Prenda', 'Por Categoria', 'Lazer', 5699, '2026-10-20', idConta, 'Ana']])
    expect(await estado()).toEqual([['Recebido', idRendimento, '2026-10-19']])
    expect(await saldo()).toBe(5699)

    // Já ligado: não se recebe outra vez nem se muda o estado à mão.
    await expect(receber()).rejects.toThrow(ERRO_LEMBRETE_RECEBIDO)
    await correr({ tipo: 'atualizar', recurso: 'lembretes-rendimento', chave: idLembrete, corpo: { estado: 'Não Recebido' } })
    expect(await estado()).toEqual([['Recebido', idRendimento, '2026-10-19']])
  })

  it('apagado o rendimento, volta a «Não Recebido» e pode receber-se de novo', async () => {
    await receber()
    const [[idRendimento]] = (await ler('SELECT id_rendimento FROM Rendimento')) as [[number]]
    await correr({ tipo: 'remover', recurso: 'rendimentos', chave: idRendimento })
    expect(await estado()).toEqual([['Não Recebido', null, '2026-10-19']])
    expect(await saldo()).toBe(0)
    await receber()
    expect(await ler('SELECT COUNT(*) FROM Rendimento')).toEqual([[1]])
  })

  it('se o rendimento for recusado, nada muda', async () => {
    await expect(receber({}, { id_conta: 999 })).rejects.toThrow(ERRO_LEMBRETE_CONTA_DESTINO)
    await expect(receber({}, {})).rejects.toThrow(ERRO_LEMBRETE_CONTA_DESTINO)
    await criar('planos', { mes_ano: '11-2026', ...moeda })
    await expect(receber({ valor: 9000 })).rejects.toThrow(ERRO_RENDIMENTO_SEM_PLANO)
    expect(await ler("SELECT estado, valor, id_rendimento FROM Lembrete_Rendimento WHERE mes_ano = '10-2026'")).toEqual([
      ['Não Recebido', 5000, null],
    ])
    expect(await ler('SELECT COUNT(*) FROM Rendimento')).toEqual([[0]])
    expect(await saldo()).toBe(0)
  })
})
