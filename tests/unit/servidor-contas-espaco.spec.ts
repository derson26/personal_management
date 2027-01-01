import initSqlJs from 'sql.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { bd, definirBd, executorPglite } from '../../server/lib/bd'
import {
  alterarPassword,
  autenticarUtilizador,
  criarSessao,
  espacoAtualDaConta,
  exigirMembro,
  guardarEspacoAtual,
  listarEspacos,
  listarSessoes,
  obterSessao,
  registarUtilizador,
  terminarSessao,
  verificarPassword,
  hashPassword,
} from '../../server/lib/contas'
import {
  aplicarOperacao,
  limparCacheEspacos,
  limparCacheParada,
  espacosEmCache,
  lerOperacao,
  listarBackups,
  obterSnapshot,
  obterVersao,
  substituirDados,
  temDados,
} from '../../server/lib/espaco'
import { aceitarConvite, criarConvite, removerMembro } from '../../server/lib/partilha'
import { SCHEMA_SQL } from '../../app/db/schema'

// Cada teste arranca um Postgres em WASM (PGlite).
const opcoes = { timeout: 30_000 }

beforeEach(async () => {
  limparCacheEspacos()
  definirBd(await executorPglite())
}, 30_000)

describe('contas e sessões', opcoes, () => {
  it('guarda a password com scrypt e verifica-a', async () => {
    const hash = await hashPassword('segredo-forte')
    expect(hash.startsWith('scrypt$')).toBe(true)
    expect(hash).not.toContain('segredo-forte')
    expect(await verificarPassword('segredo-forte', hash)).toBe(true)
    expect(await verificarPassword('outra', hash)).toBe(false)
  })

  it('regista, recusa email repetido e cria o espaço pessoal', async () => {
    const u = await registarUtilizador(' Ana@Exemplo.PT ', 'Ana', 'password1')
    expect(u.email).toBe('ana@exemplo.pt')
    await expect(registarUtilizador('ana@exemplo.pt', 'X', 'password1')).rejects.toMatchObject({ statusCode: 409 })
    await expect(registarUtilizador('mau', 'X', 'password1')).rejects.toMatchObject({ statusCode: 400 })
    await expect(registarUtilizador('b@x.pt', 'X', 'curta')).rejects.toMatchObject({ statusCode: 400 })
    const espacos = await listarEspacos(u.id)
    expect(espacos).toHaveLength(1)
    expect(espacos[0]).toMatchObject({ nome: 'Espaço de Ana', papel: 'dono' })
  })

  it('autentica com a password certa e dá a mesma mensagem para email ou password errados', async () => {
    await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    expect((await autenticarUtilizador('ANA@x.pt', 'password1')).email).toBe('ana@x.pt')
    const a = await autenticarUtilizador('ana@x.pt', 'errada').catch((e) => e.message)
    const b = await autenticarUtilizador('ninguem@x.pt', 'password1').catch((e) => e.message)
    expect(a).toBe(b)
  })

  it('sessões: criar, ler, listar e terminar; mudar a password termina as outras', async () => {
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const t1 = await criarSessao(u.id, 'Portátil', 'Chrome')
    const t2 = await criarSessao(u.id, 'Telemóvel', 'Safari')
    const s1 = await obterSessao(t1)
    expect(s1?.utilizador.email).toBe('ana@x.pt')
    expect(await obterSessao('0'.repeat(64))).toBeNull()
    expect((await listarSessoes(u.id)).map((s) => s.dispositivo).sort()).toEqual(['Portátil', 'Telemóvel'])

    await expect(alterarPassword(u.id, 'errada', 'nova-password', s1!.idSessao)).rejects.toMatchObject({ statusCode: 400 })
    await alterarPassword(u.id, 'password1', 'nova-password', s1!.idSessao)
    expect(await obterSessao(t1)).not.toBeNull()
    expect(await obterSessao(t2)).toBeNull()
    await expect(autenticarUtilizador('ana@x.pt', 'nova-password')).resolves.toBeTruthy()

    await terminarSessao(t1)
    expect(await obterSessao(t1)).toBeNull()
  })

  it('só os membros acedem a um espaço (404 para não revelar espaços alheios)', async () => {
    const ana = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const rui = await registarUtilizador('rui@x.pt', 'Rui', 'password1')
    const [espacoAna] = await listarEspacos(ana.id)
    await expect(exigirMembro(espacoAna!.id, ana.id, true)).resolves.toBe('dono')
    await expect(exigirMembro(espacoAna!.id, rui.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('guarda o último espaço escolhido na conta (só se for membro)', async () => {
    const ana = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const rui = await registarUtilizador('rui@x.pt', 'Rui', 'password1')
    const id = (await listarEspacos(ana.id))[0]!.id
    expect(await espacoAtualDaConta(rui.id)).toBeNull()
    await expect(guardarEspacoAtual(rui.id, id)).rejects.toMatchObject({ statusCode: 404 })

    const convite = await criarConvite(id, ana.id, 'rui@x.pt')
    await aceitarConvite(convite.id, rui.id, 'rui@x.pt')
    await guardarEspacoAtual(rui.id, id)
    expect(await espacoAtualDaConta(rui.id)).toBe(id)

    await removerMembro(id, rui.id)
    expect(await espacoAtualDaConta(rui.id)).toBeNull()
  })
})

describe('motor do espaço (SQLite por espaço no servidor)', opcoes, () => {
  async function espacoNovo() {
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const [e] = await listarEspacos(u.id)
    return { u, id: e!.id }
  }

  const conta = { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 100000, nome: 'Conta' }

  it('aplica operações com as regras da BD (triggers) e incrementa a versão', async () => {
    const { u, id } = await espacoNovo()
    expect(await obterVersao(id)).toBe(0)
    const { resultado, versao } = await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: conta })
    expect(versao).toBe(1)
    const idConta = (resultado as { linha: { id_conta: number } }).linha.id_conta
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'planos', corpo: { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' } })
    // Lazer 30 % de nada + 50 € de reforço: o gasto de 25 € cabe no plano.
    await aplicarOperacao(id, u.id, {
      tipo: 'criar',
      recurso: 'percentagens-plano',
      corpo: { mes_ano: '10-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20, reforco_lazer: 5000 },
    })
    const gasto = await aplicarOperacao(
      id,
      u.id,
      {
        tipo: 'criar',
        recurso: 'gastos',
        corpo: { mes_ano: '10-2026', id_conta: idConta, moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_gasto: 'Lazer', subtipo: 'Outros', valor: 2500, descricao: 'Jantar' },
      },
      'Ana',
    )
    // Quem inseriu fica gravado (vem da sessão, não do corpo).
    const linhaGasto = (gasto.resultado as { linha: { inserido_por: string; inserido_em: string } }).linha
    expect(linhaGasto.inserido_por).toBe('Ana')
    // E quando (UTC, «AAAA-MM-DD HH:MM:SS»).
    expect(linhaGasto.inserido_em).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    // As regras de negócio (triggers) continuam a funcionar no servidor.
    await expect(
      aplicarOperacao(id, u.id, {
        tipo: 'criar',
        recurso: 'gastos',
        corpo: { mes_ano: '10-2026', id_conta: idConta, moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_gasto: 'Lazer', subtipo: 'Outros', valor: 99999999, descricao: 'Demasiado' },
      }),
    ).rejects.toThrow('Saldo insuficiente')
    expect(await obterVersao(id)).toBe(4)

    // A fotografia tem os dados (e o gasto debitou a conta).
    const foto = await obterSnapshot(id)
    expect(foto.versao).toBe(4)
    const SQL = await initSqlJs()
    const db = new SQL.Database(foto.bytes)
    expect(db.exec('SELECT valor FROM Conta')[0]!.values[0]![0]).toBe(97500)
    expect(db.exec('SELECT COUNT(*) FROM Gasto')[0]!.values[0]![0]).toBe(1)
    expect(db.exec('SELECT inserido_por FROM Gasto')[0]!.values[0]![0]).toBe('Ana')
    expect(db.exec('SELECT inserido_em FROM Gasto')[0]!.values[0]![0]).toBe(linhaGasto.inserido_em)
    expect(await temDados(id)).toBe(true)
  })

  it('a fotografia «Antes» do plano tirada pela migração fica gravada (nova versão, fixa)', async () => {
    const { u, id } = await espacoNovo()
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: conta })
    await aplicarOperacao(id, u.id, {
      tipo: 'criar',
      recurso: 'planos',
      corpo: { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' },
    })
    // Simula uma base de antes desta versão: o plano Ativo sem fotografia.
    const SQL = await initSqlJs()
    const antiga = new SQL.Database((await obterSnapshot(id)).bytes)
    antiga.run('UPDATE Plano SET poupanca_inicial = NULL, poupanca_inicial_em = NULL')
    await (await bd()).consulta('UPDATE espacos SET dados = $1 WHERE id = $2', [antiga.export(), id])
    // Lida antes do «reinício»: depois dele, a própria verificação da versão já migra a base.
    const versaoAntes = await obterVersao(id)
    limparCacheEspacos()

    // Ao abrir, a migração fotografa o plano Ativo e grava logo (o browser vê a versão nova).
    const foto = await obterSnapshot(id)
    expect(foto.versao).toBe(versaoAntes + 1)
    expect(await obterVersao(id)).toBe(versaoAntes + 1)
    const plano = () => new SQL.Database(foto.bytes).exec('SELECT poupanca_inicial, poupanca_inicial_em FROM Plano')[0]!.values[0]!
    const [valor, em] = plano()
    expect(valor).toBe(0)
    expect(em).toBeTruthy()

    // Num reinício do servidor não volta a fotografar: a data e a versão ficam iguais.
    limparCacheEspacos()
    const outra = await obterSnapshot(id)
    expect(outra.versao).toBe(versaoAntes + 1)
    expect(new SQL.Database(outra.bytes).exec('SELECT poupanca_inicial_em FROM Plano')[0]!.values[0]![0]).toBe(em)
  })

  it('a fotografia vem do Postgres (sobrevive a um reinício do servidor)', async () => {
    const { u, id } = await espacoNovo()
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: conta })
    limparCacheEspacos()
    const SQL = await initSqlJs()
    const db = new SQL.Database((await obterSnapshot(id)).bytes)
    expect(db.exec('SELECT nome FROM Conta')[0]!.values[0]![0]).toBe('Conta')
  })

  it('a última atualização de uma ação é gravada pelo servidor ao registar e ao editar', async () => {
    const { u, id } = await espacoNovo()
    const c = await aplicarOperacao(id, u.id, {
      tipo: 'criar',
      recurso: 'contas',
      corpo: { ...conta, tipo_de_conta: 'Investimento' },
    })
    const idConta = (c.resultado as { linha: { id_conta: number } }).linha.id_conta
    const formato = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
    const criada = await aplicarOperacao(id, u.id, {
      tipo: 'criar',
      recurso: 'posicoes-investimento',
      corpo: { id_conta: idConta, tipo: 'Ação', ticker: 'Apple', nome: 'Apple', industria: 'Tec', quantidade: 1 },
    })
    const linha = (criada.resultado as { linha: { id_posicao: number; atualizado_em: string } }).linha
    expect(linha.atualizado_em).toMatch(formato)
    // A data é só do servidor: enviada pelo cliente é recusada.
    await expect(
      aplicarOperacao(id, u.id, {
        tipo: 'atualizar',
        recurso: 'posicoes-investimento',
        chave: linha.id_posicao,
        corpo: { atualizado_em: '2001-01-01 00:00:00' },
      }),
    ).rejects.toThrow('Campo desconhecido')

    // Simula uma ação antiga, sem data: a edição seguinte grava-a.
    const SQL = await initSqlJs()
    const antiga = new SQL.Database((await obterSnapshot(id)).bytes)
    antiga.run('UPDATE Posicao_Investimento SET atualizado_em = NULL')
    await (await bd()).consulta('UPDATE espacos SET dados = $1 WHERE id = $2', [antiga.export(), id])
    limparCacheEspacos()
    await aplicarOperacao(id, u.id, {
      tipo: 'atualizar',
      recurso: 'posicoes-investimento',
      chave: linha.id_posicao,
      corpo: { preco_ultimo: 12345 },
    })
    const db = new SQL.Database((await obterSnapshot(id)).bytes)
    const [preco, em] = db.exec('SELECT preco_ultimo, atualizado_em FROM Posicao_Investimento')[0]!.values[0]!
    expect(preco).toBe(12345)
    expect(em).toMatch(formato)
  })

  it('zerar as contas e apagar tudo', async () => {
    const { u, id } = await espacoNovo()
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: conta })
    await aplicarOperacao(id, u.id, { tipo: 'apagar-mantendo-contas', zerar: true })
    const SQL = await initSqlJs()
    let db = new SQL.Database((await obterSnapshot(id)).bytes)
    expect(db.exec('SELECT nome, valor FROM Conta')[0]!.values).toEqual([['Conta', 0]])
    await aplicarOperacao(id, u.id, { tipo: 'apagar' })
    db = new SQL.Database((await obterSnapshot(id)).bytes)
    expect(db.exec('SELECT COUNT(*) FROM Conta')[0]!.values[0]![0]).toBe(0)
    expect(await temDados(id)).toBe(false)
  })

  it('importa uma base deste formato (validada e migrada) e recusa outras', async () => {
    const { u, id } = await espacoNovo()
    const SQL = await initSqlJs()
    const local = new SQL.Database()
    local.run(SCHEMA_SQL)
    local.run("INSERT INTO Conta (moeda, sigla_da_moeda, tipo_de_conta, iban_id, valor, nome) VALUES ('Euro', 'EUR', 'Ordem', 'PT50', 5000, 'Importada')")
    const r = await substituirDados(id, u.id, local.export())
    expect(r.contas).toBe(1)
    const db = new SQL.Database((await obterSnapshot(id)).bytes)
    expect(db.exec('SELECT nome FROM Conta')[0]!.values[0]![0]).toBe('Importada')

    const outra = new SQL.Database()
    outra.run('CREATE TABLE x (a INT)')
    await expect(substituirDados(id, u.id, outra.export())).rejects.toThrow('tabelas em falta')
  })

  it('guarda backups automáticos', async () => {
    const { u, id } = await espacoNovo()
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: conta })
    const backups = await listarBackups(id)
    expect(backups).toHaveLength(1)
    expect(backups[0]!.versao).toBe(1)
  })

  it('serializa escritas concorrentes no mesmo espaço sem perder nenhuma', async () => {
    const { u, id } = await espacoNovo()
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: { ...conta, nome: `C${i}` } }),
      ),
    )
    expect(await obterVersao(id)).toBe(10)
    const SQL = await initSqlJs()
    const db = new SQL.Database((await obterSnapshot(id)).bytes)
    expect(db.exec('SELECT COUNT(*) FROM Conta')[0]!.values[0]![0]).toBe(10)
  })

  it('o backup automático tem os mesmos dados da versão gravada', async () => {
    const { u, id } = await espacoNovo()
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: conta })
    const [backup] = await listarBackups(id)
    const { rows } = await (await bd()).consulta('SELECT dados FROM espacos_backups WHERE id = $1', [backup!.id])
    const { rows: atual } = await (await bd()).consulta('SELECT dados FROM espacos WHERE id = $1', [id])
    expect(Buffer.from(rows[0]!.dados as Uint8Array).equals(Buffer.from(atual[0]!.dados as Uint8Array))).toBe(true)
  })

  it('memória: depois de um erro das regras o espaço volta a abrir e continua a funcionar', async () => {
    const { u, id } = await espacoNovo()
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: { ...conta, valor: 0 } })
    await expect(
      aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'movimentos', corpo: { id_conta: 1, data: '2026-12-01', tipo_operacao: 'Depósito', valor: -500, descricao: 'x' } }),
    ).rejects.toBeTruthy()
    expect(espacosEmCache()).toBe(0) // a base com a escrita a meio foi fechada
    await aplicarOperacao(id, u.id, { tipo: 'criar', recurso: 'contas', corpo: { ...conta, nome: 'Outra' } })
    expect(await obterVersao(id)).toBe(2)
  })

  it('memória: a cache guarda poucos espaços e fecha os parados', async () => {
    const ids: Array<{ u: number; id: number }> = []
    for (let i = 0; i < 6; i++) {
      const u = await registarUtilizador(`p${i}@x.pt`, `P${i}`, 'password1')
      const [e] = await listarEspacos(u.id)
      await aplicarOperacao(e!.id, u.id, { tipo: 'criar', recurso: 'contas', corpo: conta })
      ids.push({ u: u.id, id: e!.id })
    }
    expect(espacosEmCache()).toBeLessThanOrEqual(4)
    // Um espaço que saiu da cache volta a abrir do Postgres, com os dados certos.
    await aplicarOperacao(ids[0]!.id, ids[0]!.u, { tipo: 'criar', recurso: 'contas', corpo: { ...conta, nome: 'Mais' } })
    expect(await obterVersao(ids[0]!.id)).toBe(2)
    // Parados há mais de 10 minutos: fechados.
    expect(limparCacheParada(Date.now() + 11 * 60 * 1000)).toBeGreaterThan(0)
    expect(espacosEmCache()).toBe(0)
    const db = new (await initSqlJs()).Database((await obterSnapshot(ids[5]!.id)).bytes)
    expect(db.exec('SELECT COUNT(*) FROM Conta')[0]!.values[0]![0]).toBe(1)
  })
})

describe('lerOperacao: reforço adicional dos gastos', () => {
  it('aceita só cêntimos inteiros positivos', () => {
    const op = (reforcoAdicional: unknown) =>
      lerOperacao({ tipo: 'criar', recurso: 'gastos', corpo: {}, reforcoAdicional })
    expect(op(1000)).toMatchObject({ reforcoAdicional: 1000 })
    expect(op(0)).not.toHaveProperty('reforcoAdicional')
    expect(op(-5)).not.toHaveProperty('reforcoAdicional')
    expect(op(1.5)).not.toHaveProperty('reforcoAdicional')
    expect(op('1000')).not.toHaveProperty('reforcoAdicional')
    expect(
      lerOperacao({ tipo: 'atualizar', recurso: 'gastos', chave: 1, corpo: {}, reforcoAdicional: 200 }),
    ).toMatchObject({ reforcoAdicional: 200 })
  })
})

describe('partilha de espaços (convites e membros)', opcoes, () => {
  it('o dono convida por email; só esse email aceita; o convidado passa a membro', async () => {
    const { aceitarConvite, convitesPendentes, criarConvite, listarMembros, removerMembro, sairDoEspaco, recusarConvite } =
      await import('../../server/lib/partilha')
    const ana = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const rui = await registarUtilizador('rui@x.pt', 'Rui', 'password1')
    const eva = await registarUtilizador('eva@x.pt', 'Eva', 'password1')
    const [espaco] = await listarEspacos(ana.id)

    const convite = await criarConvite(espaco!.id, ana.id, 'RUI@x.pt')
    expect(convite.email).toBe('rui@x.pt')
    await expect(criarConvite(espaco!.id, ana.id, 'ana@x.pt')).rejects.toMatchObject({ statusCode: 409 })

    // A Eva não consegue usar o convite do Rui.
    expect(await convitesPendentes('eva@x.pt')).toEqual([])
    await expect(aceitarConvite(convite.id, eva.id, 'eva@x.pt')).rejects.toMatchObject({ statusCode: 404 })

    const [pendente] = await convitesPendentes('rui@x.pt')
    expect(pendente).toMatchObject({ espaco: 'Espaço de Ana', convidado_por: 'Ana' })
    expect(await aceitarConvite(convite.id, rui.id, 'rui@x.pt')).toBe(espaco!.id)
    expect(await convitesPendentes('rui@x.pt')).toEqual([])

    // O Rui é membro: lê e escreve no espaço da Ana.
    await expect(exigirMembro(espaco!.id, rui.id)).resolves.toBe('membro')
    expect((await listarEspacos(rui.id)).map((e) => e.nome)).toContain('Espaço de Ana')
    await aplicarOperacao(espaco!.id, rui.id, {
      tipo: 'criar',
      recurso: 'contas',
      corpo: { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Do Rui' },
    })
    expect((await listarMembros(espaco!.id)).map((m) => [m.nome, m.papel])).toEqual([
      ['Ana', 'dono'],
      ['Rui', 'membro'],
    ])

    // Regras: o dono não sai nem é removido; o membro pode sair ou ser removido.
    await expect(sairDoEspaco(espaco!.id, ana.id, 'dono')).rejects.toMatchObject({ statusCode: 400 })
    await expect(removerMembro(espaco!.id, ana.id)).rejects.toMatchObject({ statusCode: 400 })
    await removerMembro(espaco!.id, rui.id)
    await expect(exigirMembro(espaco!.id, rui.id)).rejects.toMatchObject({ statusCode: 404 })

    // Recusar um convite apaga-o.
    const outro = await criarConvite(espaco!.id, ana.id, 'eva@x.pt')
    await recusarConvite(outro.id, 'eva@x.pt')
    expect(await convitesPendentes('eva@x.pt')).toEqual([])
  })
})
