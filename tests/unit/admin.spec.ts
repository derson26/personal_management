import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bd, definirBd, executorPglite } from '../../server/lib/bd'
import {
  alterarPassword,
  autenticarUtilizador,
  criarSessao,
  obterSessao,
  registarUtilizador,
} from '../../server/lib/contas'
import {
  definirPapel,
  gerarPasswordTemporaria,
  listarUtilizadoresAdmin,
  reporPassword,
  resumoAdmin,
} from '../../server/lib/admin'

const opcoes = { timeout: 30_000 }

beforeEach(async () => {
  delete process.env.PM_ADMIN_EMAILS
  definirBd(await executorPglite())
}, 30_000)

afterEach(() => {
  delete process.env.PM_ADMIN_EMAILS
})

describe('papéis e administração', opcoes, () => {
  it('as contas novas são user; os emails de PM_ADMIN_EMAILS são admin', async () => {
    process.env.PM_ADMIN_EMAILS = 'Chefe@X.pt, outro@x.pt'
    const chefe = await registarUtilizador('chefe@x.pt', 'Chefe', 'password1')
    const ana = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    expect(chefe.papel).toBe('admin')
    expect(ana.papel).toBe('user')
    expect(ana.passwordTemporaria).toBe(false)
  })

  it('uma conta que já existe passa a admin quando o servidor arranca com o email na variável', async () => {
    const executor = await executorPglite()
    definirBd(executor)
    await registarUtilizador('eu@x.pt', 'Eu', 'password1')
    process.env.PM_ADMIN_EMAILS = 'eu@x.pt'
    definirBd(executor) // novo arranque: volta a preparar o schema
    await bd()
    expect((await autenticarUtilizador('eu@x.pt', 'password1')).papel).toBe('admin')
  })

  it('resumo e lista de contas', async () => {
    process.env.PM_ADMIN_EMAILS = 'chefe@x.pt'
    const chefe = await registarUtilizador('chefe@x.pt', 'Chefe', 'password1')
    await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    await criarSessao(chefe.id, 'PC', 'Chrome')
    const resumo = await resumoAdmin()
    expect(resumo).toMatchObject({ utilizadores: 2, admins: 1, ativos30d: 1, ativos24h: 1, espacos: 2 })
    const lista = await listarUtilizadoresAdmin()
    expect(lista.map((u) => u.email).sort()).toEqual(['ana@x.pt', 'chefe@x.pt'])
    expect(lista.find((u) => u.email === 'chefe@x.pt')).toMatchObject({ papel: 'admin', sessoes: 1 })
    expect(lista.find((u) => u.email === 'ana@x.pt')!.ultimoAcesso).toBeNull()
  })

  it('repor a password: dá uma temporária, termina as sessões e obriga a mudar', async () => {
    const ana = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const token = await criarSessao(ana.id, 'PC', 'Chrome')
    const { email, password } = await reporPassword(ana.id)
    expect(email).toBe('ana@x.pt')
    expect(password).toHaveLength(12)
    expect(await obterSessao(token)).toBeNull()
    await expect(autenticarUtilizador('ana@x.pt', 'password1')).rejects.toMatchObject({ statusCode: 401 })

    const entrou = await autenticarUtilizador('ana@x.pt', password)
    expect(entrou.passwordTemporaria).toBe(true)
    const nova = await criarSessao(ana.id, 'PC', 'Chrome')
    const sessao = (await obterSessao(nova))!
    await alterarPassword(ana.id, password, 'nova-password', sessao.idSessao)
    expect((await autenticarUtilizador('ana@x.pt', 'nova-password')).passwordTemporaria).toBe(false)
    await expect(reporPassword(9999)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('muda papéis, mas tem de ficar sempre um admin', async () => {
    process.env.PM_ADMIN_EMAILS = 'chefe@x.pt'
    const chefe = await registarUtilizador('chefe@x.pt', 'Chefe', 'password1')
    const ana = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    await expect(definirPapel(chefe.id, 'user')).rejects.toThrow('Tem de haver pelo menos um admin.')
    await definirPapel(ana.id, 'admin')
    await definirPapel(chefe.id, 'user')
    expect((await autenticarUtilizador('chefe@x.pt', 'password1')).papel).toBe('user')
    await expect(definirPapel(ana.id, 'dono')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('a password temporária não tem caracteres ambíguos', () => {
    for (let i = 0; i < 50; i++) expect(gerarPasswordTemporaria()).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{12}$/)
  })
})
