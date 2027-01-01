import initSqlJs from 'sql.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { bd, definirBd, executorPglite } from '../../server/lib/bd'
import { listarEspacos, registarUtilizador } from '../../server/lib/contas'
import { aplicarOperacao, lerOperacao, limparCacheEspacos, obterSnapshot, obterVersao, type Operacao } from '../../server/lib/espaco'
import { SCHEMA_SQL } from '../../app/db/schema'
import { garantirSchemaSync } from '../../app/db/migracoes'
import { ERRO_LEMBRETE_EXISTE } from '../../app/db/lembretes'

/** «Adicionar aos Lembretes» de um gasto ou rendimento, pelo motor do servidor. */
describe('adicionar aos lembretes', { timeout: 30_000 }, () => {
  let correr: (op: Operacao) => Promise<unknown>
  let ler: (sql: string) => Promise<unknown[][]>
  let idConta: number
  let idEspaco: number

  const criar = async (recurso: string, corpo: Record<string, unknown>, extra = {}) =>
    ((await correr(lerOperacao({ tipo: 'criar', recurso, corpo, ...extra }))) as { linha: Record<string, unknown> }).linha
  const adicionar = (recurso: string, chave: unknown) => correr(lerOperacao({ tipo: 'adicionar-lembrete', recurso, chave }))
  const moeda = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
  const plano = (mes: string) => criar('planos', { mes_ano: mes, ...moeda })
  const rendimento = (extra = {}) => ({
    mes_ano: '10-2026', id_conta: idConta, ...moeda, tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Ordenado', data: '2026-10-20', ...extra,
  })
  const gasto = (extra = {}) => ({
    mes_ano: '10-2026', id_conta: idConta, ...moeda, tipo_de_gasto: 'Necessidade', subtipo: 'Habitação', valor: 5000, descricao: 'Renda', data: '2026-10-05', ...extra,
  })

  beforeEach(async () => {
    limparCacheEspacos()
    definirBd(await executorPglite())
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const id = (await listarEspacos(u.id))[0]!.id
    idEspaco = id
    correr = async (op) => (await aplicarOperacao(id, u.id, op, 'Ana')).resultado
    ler = async (sql) => {
      const SQL = await initSqlJs()
      const db = new SQL.Database((await obterSnapshot(id)).bytes)
      const linhas = db.exec(sql)[0]?.values ?? []
      db.close()
      return linhas
    }
    idConta = Number((await criar('contas', { ...moeda, tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 0, nome: 'A' })).id_conta)
    await plano('10-2026')
    await criar('percentagens-plano', {
      mes_ano: '10-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
  }, 30_000)

  it('ao inserir com «Sim» cria o lembrete ligado; sem ele, não', async () => {
    const r = await criar('rendimentos', rendimento({ tipo_de_rendimento: 'Por Categoria', categoria: 'Lazer' }), { lembrete: true })
    await criar('rendimentos', rendimento({ descricao: 'Outro' }))
    expect(
      await ler('SELECT mes_ano, tipo_de_rendimento, categoria, valor, descricao, data, estado, id_rendimento, inserido_por FROM Lembrete_Rendimento'),
    ).toEqual([['10-2026', 'Por Categoria', 'Lazer', 100000, 'Ordenado', '2026-10-20', 'Recebido', r.id_rendimento, 'Ana']])
  })

  it('pelo card: só um por registo, e excluir o lembrete permite adicionar de novo', async () => {
    await criar('rendimentos', rendimento())
    const g = await criar('gastos', gasto({ data: null }))
    await adicionar('gastos', g.id_gasto)
    expect(await ler('SELECT subtipo, valor, data, estado, id_gasto FROM Lembrete_Gasto')).toEqual([
      ['Habitação', 5000, '2026-10-01', 'Pago', g.id_gasto],
    ])
    await expect(adicionar('gastos', g.id_gasto)).rejects.toThrow(ERRO_LEMBRETE_EXISTE)
    const [[idLembrete]] = (await ler('SELECT id_lembrete FROM Lembrete_Gasto')) as [[number]]
    await correr({ tipo: 'remover', recurso: 'lembretes-gasto', chave: idLembrete })
    await adicionar('gastos', g.id_gasto)
    expect(await ler('SELECT COUNT(*) FROM Lembrete_Gasto')).toEqual([[1]])

    await expect(adicionar('gastos', 999)).rejects.toThrow('não encontrado')
    await expect(adicionar('contas', idConta)).rejects.toThrow('Operação inválida')
  })

  it('gasto pendente fica «Não Pago»; apagar o gasto mantém o lembrete, sem a ligação', async () => {
    await criar('rendimentos', rendimento())
    const g = await criar('gastos', gasto({ estado: 'Pendente' }), { lembrete: true })
    expect(await ler('SELECT estado FROM Lembrete_Gasto')).toEqual([['Não Pago']])
    await correr({ tipo: 'remover', recurso: 'gastos', chave: Number(g.id_gasto) })
    expect(await ler('SELECT descricao, id_gasto FROM Lembrete_Gasto')).toEqual([['Renda', null]])
  })

  it('a cópia para o plano novo não fica ligada e o cliente não escreve a ligação', async () => {
    const r = await criar('rendimentos', rendimento(), { lembrete: true })
    await plano('11-2026')
    expect(await ler('SELECT mes_ano, data, estado, id_rendimento FROM Lembrete_Rendimento ORDER BY data')).toEqual([
      ['10-2026', '2026-10-20', 'Recebido', r.id_rendimento],
      ['11-2026', '2026-11-20', 'Não Recebido', null],
    ])
    await expect(
      criar('lembretes-gasto', {
        mes_ano: '10-2026', ...moeda, tipo_de_gasto: 'Lazer', subtipo: 'Outros', valor: 1, descricao: 'x', data: '2026-10-01', id_gasto: 1,
      }),
    ).rejects.toThrow('id_gasto')
  })

  it('no plano novo aproveita a cópia do mês anterior em vez de duplicar', async () => {
    await criar('rendimentos', rendimento(), { lembrete: true })
    await criar('gastos', gasto(), { lembrete: true })
    await plano('11-2026')
    await criar('percentagens-plano', {
      mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
    const r = await criar('rendimentos', rendimento({ mes_ano: '11-2026', data: '2026-11-22', valor: 110000, descricao: ' ordenado' }), { lembrete: true })
    const g = await criar('gastos', gasto({ mes_ano: '11-2026', data: '2026-11-04' }))
    await adicionar('gastos', g.id_gasto)
    expect(await ler("SELECT valor, data, estado, id_rendimento FROM Lembrete_Rendimento WHERE mes_ano = '11-2026'")).toEqual([
      [110000, '2026-11-22', 'Recebido', r.id_rendimento],
    ])
    expect(await ler("SELECT data, estado, id_gasto FROM Lembrete_Gasto WHERE mes_ano = '11-2026'")).toEqual([
      ['2026-11-04', 'Pago', g.id_gasto],
    ])
    // Outro gasto igual no mesmo mês, ou com outro subtipo, é um lembrete novo.
    await criar('gastos', gasto({ mes_ano: '11-2026', data: '2026-11-05' }), { lembrete: true })
    await criar('gastos', gasto({ mes_ano: '11-2026', data: '2026-11-06', subtipo: 'Outros' }), { lembrete: true })
    expect(await ler("SELECT COUNT(*) FROM Lembrete_Gasto WHERE mes_ano = '11-2026'")).toEqual([[3]])
  })

  it('adicionado depois de o plano novo existir, passa também para o plano Ativo', async () => {
    await criar('rendimentos', rendimento({ data: '2026-10-31' }))
    const r = await criar('rendimentos', rendimento({ descricao: 'Extra', tipo_de_rendimento: 'Por Categoria', categoria: 'Lazer' }))
    const g = await criar('gastos', gasto())
    await plano('11-2026')
    await plano('02-2027')
    await plano('03-2027')
    await correr({ tipo: 'remover', recurso: 'planos', chave: '03-2027|EUR' })

    await adicionar('rendimentos', 1)
    await adicionar('rendimentos', r.id_rendimento)
    await adicionar('gastos', g.id_gasto)
    const rendimentos = 'SELECT mes_ano, descricao, categoria, data, estado, id_rendimento FROM Lembrete_Rendimento ORDER BY id_lembrete'
    const esperado = [
      ['10-2026', 'Ordenado', null, '2026-10-31', 'Recebido', 1],
      ['02-2027', 'Ordenado', null, '2027-02-28', 'Não Recebido', null],
      ['10-2026', 'Extra', 'Lazer', '2026-10-20', 'Recebido', r.id_rendimento],
      ['02-2027', 'Extra', 'Lazer', '2027-02-20', 'Não Recebido', null],
    ]
    expect(await ler(rendimentos)).toEqual(esperado)
    expect(await ler('SELECT mes_ano, data, estado, id_gasto FROM Lembrete_Gasto ORDER BY id_lembrete')).toEqual([
      ['10-2026', '2026-10-05', 'Pago', g.id_gasto],
      ['02-2027', '2027-02-05', 'Não Pago', null],
    ])

    // Excluir e adicionar de novo não duplica o que o plano Ativo já tem.
    await correr({ tipo: 'remover', recurso: 'lembretes-rendimento', chave: 1 })
    await adicionar('rendimentos', 1)
    expect(await ler("SELECT COUNT(*) FROM Lembrete_Rendimento WHERE mes_ano = '02-2027'")).toEqual([[2]])

    // Inserido à mão num plano anterior: também passa; no Ativo ou noutra moeda, não.
    const aMao = { ...moeda, tipo_de_gasto: 'Lazer', subtipo: 'Outros', valor: 100 }
    await criar('planos', { mes_ano: '12-2026', moeda: 'Dólar', sigla_da_moeda: 'USD' })
    await criar('lembretes-gasto', { ...aMao, mes_ano: '11-2026', descricao: 'Ginásio', data: '2026-11-09' })
    await criar('lembretes-gasto', { ...aMao, mes_ano: '02-2027', descricao: 'Cinema', data: '2027-02-10' })
    await criar('lembretes-gasto', { ...aMao, mes_ano: '12-2026', sigla_da_moeda: 'USD', descricao: 'Netflix', data: '2026-12-10' })
    expect(await ler("SELECT mes_ano, sigla_da_moeda, descricao, data FROM Lembrete_Gasto WHERE subtipo = 'Outros' ORDER BY id_lembrete")).toEqual([
      ['11-2026', 'EUR', 'Ginásio', '2026-11-09'],
      ['02-2027', 'EUR', 'Ginásio', '2027-02-09'],
      ['02-2027', 'EUR', 'Cinema', '2027-02-10'],
      ['12-2026', 'USD', 'Netflix', '2026-12-10'],
    ])
  })

  it('os que já tinham ficado num plano anterior passam uma só vez para o Ativo, ao verificar a versão', async () => {
    await criar('rendimentos', rendimento({ descricao: 'Antigo' }), { lembrete: true })
    await criar('rendimentos', rendimento({ descricao: 'Preso' }), { lembrete: true })
    await plano('11-2026')
    // Como estava antes da correção: os lembretes do plano novo não existem. O «Antigo» é de
    // antes de o plano ser criado (foi copiado e excluído de propósito); o «Preso», de depois.
    const SQL = await initSqlJs()
    const db = new SQL.Database((await obterSnapshot(idEspaco)).bytes)
    db.run("DELETE FROM Lembrete_Rendimento WHERE mes_ano = '11-2026'")
    db.run("UPDATE Lembrete_Rendimento SET inserido_em = datetime('now', '-1 day') WHERE descricao = 'Antigo'")
    db.run("UPDATE Lembrete_Rendimento SET inserido_em = datetime('now', '+1 minute') WHERE descricao = 'Preso'")
    db.run('PRAGMA user_version = 0')
    await (await bd()).consulta('UPDATE espacos SET dados = $1 WHERE id = $2', [db.export(), idEspaco])
    const { rows } = await (await bd()).consulta('SELECT versao FROM espacos WHERE id = $1', [idEspaco])
    db.close()
    limparCacheEspacos()

    // O browser só pergunta a versão: tem de subir para ele descarregar a fotografia nova.
    expect(await obterVersao(idEspaco)).toBe(Number(rows[0]!.versao) + 1)
    const doAtivo = "SELECT id_lembrete, descricao, data, estado FROM Lembrete_Rendimento WHERE mes_ano = '11-2026'"
    const [copia, ...resto] = await ler(doAtivo)
    expect(copia!.slice(1)).toEqual(['Preso', '2026-11-20', 'Não Recebido'])
    expect(resto).toEqual([])

    // Excluído depois, não volta ao reabrir a base.
    await correr({ tipo: 'remover', recurso: 'lembretes-rendimento', chave: Number(copia![0]) })
    const versao = await obterVersao(idEspaco)
    limparCacheEspacos()
    expect(await obterVersao(idEspaco)).toBe(versao)
    expect(await ler(doAtivo)).toEqual([])
  })

  it('a migração acrescenta a ligação às bases antigas (idempotente)', async () => {
    const SQL = await initSqlJs()
    const db = new SQL.Database()
    // Só muda as duas tabelas dos lembretes: o resto do schema fica igual.
    db.run(SCHEMA_SQL.replace(/,(\s*-- (?:Gasto|Rendimento) que lhe deu origem.*)\n\s*id_(?:gasto|rendimento) INTEGER REFERENCES .*/g, '$1'))
    const colunas = (tabela: string) => db.exec(`PRAGMA table_info(${tabela})`)[0]!.values.map((l) => l[1])
    expect(colunas('Lembrete_Gasto')).not.toContain('id_gasto')
    garantirSchemaSync(db, SCHEMA_SQL)
    garantirSchemaSync(db, SCHEMA_SQL)
    expect(colunas('Lembrete_Gasto')).toContain('id_gasto')
    expect(colunas('Lembrete_Rendimento')).toContain('id_rendimento')
    db.close()
  })
})
