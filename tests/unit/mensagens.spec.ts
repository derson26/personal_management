import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { bd, definirBd, executorPglite, type ExecutorPg } from '../../server/lib/bd'
import { registarUtilizador, type Utilizador } from '../../server/lib/contas'
import { aceitarConvite, criarConvite, removerMembro } from '../../server/lib/partilha'
import {
  apagarMensagem,
  contarNaoLidas,
  enviarMensagem,
  lerConversa,
  listarContactos,
  listarConversas,
  marcarLidas,
  MAX_TEXTO_MENSAGEM,
} from '../../server/lib/mensagens'

let executor: ExecutorPg
let chefe: Utilizador, rui: Utilizador, ana: Utilizador, eva: Utilizador

// Uma só base para todos os testes (criar uma por teste é lento); as mensagens limpam-se.
beforeAll(async () => {
  process.env.PM_ADMIN_EMAILS = 'chefe@x.pt, rui@x.pt'
  process.env.PM_CHAVE_DADOS = 'a'.repeat(64)
  executor = await executorPglite()
  definirBd(executor)
  chefe = await registarUtilizador('chefe@x.pt', 'Carla Chefe', 'password1')
  rui = await registarUtilizador('rui@x.pt', 'Rui Admin', 'password1')
  ana = await registarUtilizador('ana@x.pt', 'Ana Costa', 'password1')
  eva = await registarUtilizador('eva@x.pt', 'Eva Dias', 'password1')
}, 30_000)

beforeEach(async () => {
  await executor.consulta('DELETE FROM mensagens')
})

afterAll(() => {
  delete process.env.PM_ADMIN_EMAILS
  delete process.env.PM_CHAVE_DADOS
  delete process.env.PM_CHAVES_DADOS_ANTERIORES
})

const textos = async (eu: Utilizador, outro: Utilizador) =>
  (await lerConversa(eu, outro.id)).mensagens.map((m) => (m.apagada ? '(apagada)' : m.texto))

describe('mensagens', { timeout: 30_000 }, () => {
  it('um user só escreve a admins; um admin escreve a qualquer conta', async () => {
    await enviarMensagem(ana, [chefe.id], '  Olá!  ')
    await enviarMensagem(chefe, [ana.id], 'Olá, Ana')
    expect(await textos(ana, chefe)).toEqual(['Olá!', 'Olá, Ana'])
    await expect(enviarMensagem(ana, [eva.id], 'x')).rejects.toMatchObject({ statusCode: 403 })
    await expect(enviarMensagem(ana, [chefe.id, eva.id], 'x')).rejects.toMatchObject({ statusCode: 403 })
    await expect(enviarMensagem(ana, 'todos', 'x')).rejects.toMatchObject({ statusCode: 403 })
    await expect(listarContactos(ana)).rejects.toMatchObject({ statusCode: 403 })
    // Também não descobre que contas existem.
    await expect(lerConversa(ana, eva.id)).rejects.toMatchObject({ statusCode: 404 })
    await expect(lerConversa(ana, 9999)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('quem partilha os mesmos dados fala entre si, enquanto a partilha existir', async () => {
    const leo = await registarUtilizador('leo@x.pt', 'Leo Pinto', 'password1')
    const { rows } = await executor.consulta(`SELECT id_espaco FROM membros WHERE id_utilizador = $1 AND papel = 'dono'`, [ana.id])
    const espaco = Number(rows[0]!.id_espaco)
    const convidar = async (u: Utilizador) =>
      aceitarConvite((await criarConvite(espaco, ana.id, u.email)).id, u.id, u.email)
    // Um convite por aceitar ainda não dá contacto.
    const { id: convite } = await criarConvite(espaco, ana.id, eva.email)
    await expect(enviarMensagem(ana, [eva.id], 'x')).rejects.toMatchObject({ statusCode: 403 })
    await aceitarConvite(convite, eva.id, eva.email)
    await convidar(leo)
    await convidar(chefe)

    const nomes = async (u: Utilizador) => (await listarConversas(u)).map((c) => c.contacto)
    const partilha = true
    expect(await nomes(ana)).toEqual([
      { id: chefe.id, nome: 'Carla Chefe', admin: true, partilha, email: 'chefe@x.pt' },
      { id: eva.id, nome: 'Eva Dias', admin: false, partilha, email: 'eva@x.pt' },
      { id: leo.id, nome: 'Leo Pinto', admin: false, partilha, email: 'leo@x.pt' },
      { id: rui.id, nome: 'Rui Admin', admin: true },
    ])
    expect((await nomes(chefe)).map((c) => c.nome)).toEqual(['Ana Costa', 'Eva Dias', 'Leo Pinto'])

    // Dono com convidado e dois convidados entre si.
    await enviarMensagem(ana, [eva.id], 'Olá, Eva')
    await enviarMensagem(eva, [leo.id], 'Olá, Leo')
    expect(await textos(eva, ana)).toEqual(['Olá, Eva'])
    expect(await textos(leo, eva)).toEqual(['Olá, Leo'])
    await expect(enviarMensagem(ana, 'todos', 'x')).rejects.toMatchObject({ statusCode: 403 })

    // Acabada a partilha, só se lê o que já havia.
    for (const u of [eva, leo, chefe]) await removerMembro(espaco, u.id)
    const conversa = await lerConversa(ana, eva.id)
    expect(conversa.podeEnviar).toBe(false)
    expect(conversa.contacto).toEqual({ id: eva.id, nome: 'Eva Dias', admin: false })
    await expect(enviarMensagem(ana, [eva.id], 'x')).rejects.toMatchObject({ statusCode: 403 })
    await expect(lerConversa(ana, leo.id)).rejects.toMatchObject({ statusCode: 404 })
    await executor.consulta('DELETE FROM utilizadores WHERE id = $1', [leo.id])
  })

  it('recusa textos vazios ou compridos e destinatários inválidos', async () => {
    await expect(enviarMensagem(ana, [chefe.id], '   ')).rejects.toMatchObject({ statusCode: 400 })
    await expect(enviarMensagem(ana, [chefe.id], 'x'.repeat(MAX_TEXTO_MENSAGEM + 1))).rejects.toMatchObject({ statusCode: 400 })
    for (const para of [[], undefined, ['abc'], [chefe.id], [9999]]) {
      await expect(enviarMensagem(chefe, para, 'x')).rejects.toMatchObject({ statusCode: 400 })
    }
  })

  it('o user vê todos os admins (sem email) e o admin só as conversas que tem', async () => {
    const lista = await listarConversas(ana)
    expect(lista.map((c) => c.contacto)).toEqual([
      { id: chefe.id, nome: 'Carla Chefe', admin: true },
      { id: rui.id, nome: 'Rui Admin', admin: true },
    ])
    expect(await listarConversas(chefe)).toEqual([])
    expect((await listarContactos(chefe)).map((c) => c.email)).toEqual(['ana@x.pt', 'eva@x.pt', 'rui@x.pt'])
  })

  it('por ler, lidas e a conversa mais recente primeiro', async () => {
    await enviarMensagem(ana, [chefe.id], 'um')
    await enviarMensagem(ana, [chefe.id], 'dois')
    await enviarMensagem(eva, [chefe.id], 'três')
    expect(await contarNaoLidas(chefe)).toBe(3)
    expect((await listarConversas(chefe)).map((c) => [c.contacto.nome, c.ultima!.texto, c.naoLidas])).toEqual([
      ['Eva Dias', 'três', 1],
      ['Ana Costa', 'dois', 2],
    ])
    const [primeira] = (await lerConversa(chefe, ana.id)).mensagens
    await marcarLidas(chefe, ana.id, primeira!.id)
    expect(await contarNaoLidas(chefe)).toBe(2)
    expect((await lerConversa(ana, chefe.id)).mensagens.map((m) => m.lida)).toEqual([true, false])
  })

  it('envio a todos e a algumas pessoas: cada uma vê só a sua conversa', async () => {
    expect(await enviarMensagem(chefe, 'todos', 'Aviso')).toEqual({ enviadas: 3 })
    expect(await enviarMensagem(chefe, [ana.id, eva.id, ana.id], 'Só vós')).toEqual({ enviadas: 2 })
    expect(await textos(ana, chefe)).toEqual(['Aviso', 'Só vós'])
    expect(await textos(rui, chefe)).toEqual(['Aviso'])
    expect((await lerConversa(chefe, ana.id)).mensagens.map((m) => m.destinatarios)).toEqual([3, 2])
    // Quem recebe não fica a saber a quantas pessoas foi.
    expect((await lerConversa(ana, chefe.id)).mensagens.map((m) => m.destinatarios)).toEqual([1, 1])
  })

  it('apagar para mim só esconde a mensagem a quem a apaga; pelos dois, sai da BD', async () => {
    await enviarMensagem(ana, [chefe.id], 'segredo')
    const id = (await lerConversa(ana, chefe.id)).mensagens[0]!.id
    await apagarMensagem(chefe, id, 'mim')
    expect(await textos(chefe, ana)).toEqual([])
    expect(await contarNaoLidas(chefe)).toBe(0)
    expect(await listarConversas(chefe)).toEqual([])
    expect(await textos(ana, chefe)).toEqual(['segredo'])
    await expect(apagarMensagem(chefe, id, 'mim')).rejects.toMatchObject({ statusCode: 404 })
    await apagarMensagem(ana, id, 'mim')
    expect((await executor.consulta('SELECT id FROM mensagens')).rows).toEqual([])
  })

  it('apagar para todos: só quem enviou, e o texto sai da BD', async () => {
    await enviarMensagem(ana, [chefe.id], 'engano')
    const id = (await lerConversa(ana, chefe.id)).mensagens[0]!.id
    await expect(apagarMensagem(chefe, id, 'todos')).rejects.toMatchObject({ statusCode: 403 })
    await expect(apagarMensagem(eva, id, 'mim')).rejects.toMatchObject({ statusCode: 404 })
    await expect(apagarMensagem(ana, id, 'x')).rejects.toMatchObject({ statusCode: 400 })
    await apagarMensagem(ana, id, 'todos')
    expect(await textos(chefe, ana)).toEqual(['(apagada)'])
    expect(await contarNaoLidas(chefe)).toBe(0)
    expect((await executor.consulta('SELECT texto FROM mensagens')).rows).toEqual([{ texto: null }])
  })

  it('um envio a várias pessoas apaga-se numa conversa ou em todas', async () => {
    await enviarMensagem(chefe, 'todos', 'Aviso errado')
    const id = (await lerConversa(chefe, ana.id)).mensagens[0]!.id
    await apagarMensagem(chefe, id, 'todos')
    expect(await textos(ana, chefe)).toEqual(['(apagada)'])
    expect(await textos(eva, chefe)).toEqual(['Aviso errado'])
    await apagarMensagem(chefe, id, 'difusao')
    expect(await textos(eva, chefe)).toEqual(['(apagada)'])
    expect(await textos(rui, chefe)).toEqual(['(apagada)'])
  })

  it('se o admin deixar de o ser, a conversa lê-se mas já não se escreve', async () => {
    await enviarMensagem(ana, [rui.id], 'Olá Rui')
    await executor.consulta(`UPDATE utilizadores SET papel = 'user' WHERE id = $1`, [rui.id])
    const conversa = await lerConversa(ana, rui.id)
    expect(conversa.podeEnviar).toBe(false)
    expect(conversa.contacto.admin).toBe(false)
    expect(conversa.mensagens).toHaveLength(1)
    await expect(enviarMensagem(ana, [rui.id], 'x')).rejects.toMatchObject({ statusCode: 403 })
    await executor.consulta(`UPDATE utilizadores SET papel = 'admin' WHERE id = $1`, [rui.id])
  })

  it('limita as mensagens por minuto de um user e pagina as mais recentes', async () => {
    for (let i = 1; i <= 20; i++) await enviarMensagem(ana, [chefe.id], `m${i}`)
    await expect(enviarMensagem(ana, [chefe.id], 'm21')).rejects.toMatchObject({ statusCode: 429 })
    const pagina = await lerConversa(chefe, ana.id, 5)
    expect(pagina.mensagens.map((m) => m.texto)).toEqual(['m16', 'm17', 'm18', 'm19', 'm20'])
    expect(pagina.haMais).toBe(true)
    expect((await lerConversa(chefe, ana.id, 20)).haMais).toBe(false)
  })

  it('o texto fica cifrado e volta a ser cifrado ao trocar de chave', async () => {
    await enviarMensagem(ana, [chefe.id], 'segredo')
    const bruto = async () => Buffer.from((await executor.consulta('SELECT texto FROM mensagens')).rows[0]!.texto as Uint8Array)
    const antes = await bruto()
    expect(antes.includes('segredo')).toBe(false)
    process.env.PM_CHAVES_DADOS_ANTERIORES = 'a'.repeat(64)
    process.env.PM_CHAVE_DADOS = 'b'.repeat(64)
    definirBd(executor)
    await bd()
    expect((await bruto()).equals(antes)).toBe(false)
    delete process.env.PM_CHAVES_DADOS_ANTERIORES
    expect(await textos(chefe, ana)).toEqual(['segredo'])
  })
})
