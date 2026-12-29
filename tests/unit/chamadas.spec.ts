import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { atender, estaATocar, ligar, ligarCliente, limparChamadas, passarSinal, servidoresIce, terminar, type EventoChamada } from '../../server/lib/chamadas'
import { definirBd, executorPglite, type ExecutorPg } from '../../server/lib/bd'
import { criarSessao, obterSessao, registarUtilizador, type Utilizador } from '../../server/lib/contas'
import { contarNaoLidas, lerConversa } from '../../server/lib/mensagens'
import { ativarNotificacoes, definirEnvioPush, type Aviso } from '../../server/lib/notificacoes'
import { createECDH, randomBytes } from 'node:crypto'

let executor: ExecutorPg
let chefe: Utilizador, ana: Utilizador, eva: Utilizador
let avisos: Aviso[]

const id = (nome: string) => `cliente-de-teste-${nome}`
/** Abre um canal e guarda o que recebe. */
function abrir(u: Utilizador, nome: string) {
  const eventos: EventoChamada[] = []
  const fechar = ligarCliente(u, id(nome), (e) => eventos.push(e))
  return { eventos, fechar, tipos: () => eventos.map((e) => (e.tipo === 'fim' ? `fim:${e.motivo}` : e.tipo)) }
}
const conversa = async (u: Utilizador, com: Utilizador) => (await lerConversa(u, com.id)).mensagens

beforeAll(async () => {
  process.env.PM_ADMIN_EMAILS = 'chefe@x.pt'
  process.env.PM_CHAVE_DADOS = 'a'.repeat(64)
  executor = await executorPglite()
  definirBd(executor)
  chefe = await registarUtilizador('chefe@x.pt', 'Carla Chefe', 'password1')
  ana = await registarUtilizador('ana@x.pt', 'Ana Costa', 'password1')
  eva = await registarUtilizador('eva@x.pt', 'Eva Dias', 'password1')
}, 30_000)
beforeEach(async () => {
  limparChamadas()
  await executor.consulta('DELETE FROM mensagens')
  avisos = []
  definirEnvioPush(async (_, aviso) => void avisos.push(aviso))
})
afterEach(() => vi.useRealTimers())
afterAll(() => {
  definirEnvioPush()
  delete process.env.PM_ADMIN_EMAILS
  delete process.env.PM_CHAVE_DADOS
})

describe('chamadas de voz', { timeout: 30_000 }, () => {
  it('toca em todos os dispositivos, fica com o primeiro que atende e regista a duração', async () => {
    const a = abrir(ana, 'ana')
    const c1 = abrir(chefe, 'chefe-1')
    const c2 = abrir(chefe, 'chefe-2')
    const { id: chamada, toca } = await ligar(ana, chefe.id, id('ana'))
    expect(toca).toBe(true)
    expect(c1.eventos.at(-1)).toEqual({ tipo: 'chamada', id: chamada, de: { id: ana.id, nome: 'Ana Costa', admin: false } })

    atender(chefe, chamada, id('chefe-2'))
    expect(a.tipos()).toEqual(['estado', 'atendida'])
    expect(c1.tipos()).toEqual(['estado', 'chamada', 'fim:outro-dispositivo'])
    expect(() => atender(chefe, chamada, id('chefe-1'))).toThrow('A chamada já terminou.')

    passarSinal(ana, chamada, id('ana'), { oferta: 1 })
    passarSinal(chefe, chamada, id('chefe-2'), { resposta: 1 })
    expect(c2.eventos.at(-1)).toEqual({ tipo: 'sinal', id: chamada, dados: { oferta: 1 } })
    expect(a.eventos.at(-1)).toEqual({ tipo: 'sinal', id: chamada, dados: { resposta: 1 } })
    // O dispositivo que não atendeu não pode desligar nem mandar sinais.
    expect(() => passarSinal(chefe, chamada, id('chefe-1'), {})).toThrow()
    await terminar(chefe, chamada, id('chefe-1'))
    expect(a.tipos().at(-1)).toBe('sinal')

    await terminar(ana, chamada, id('ana'))
    expect(c2.tipos().at(-1)).toBe('fim:terminada')
    const [m] = await conversa(chefe, ana)
    expect(m).toMatchObject({ minha: false, texto: '', apagada: false })
    expect(m!.chamada!.duracaoMs).toBeGreaterThan(0)
    expect(await contarNaoLidas(chefe)).toBe(0)
  })

  it('um user só liga a admins; ninguém mexe nas chamadas dos outros', async () => {
    abrir(ana, 'ana')
    abrir(eva, 'eva')
    const c = abrir(chefe, 'chefe')
    await expect(ligar(ana, eva.id, id('ana'))).rejects.toThrow('Só podes ligar ao administrador e a quem partilha os dados contigo.')
    await expect(ligar(ana, 99_999, id('ana'))).rejects.toThrow('Só podes ligar ao administrador e a quem partilha os dados contigo.')
    await expect(ligar(ana, ana.id, id('ana'))).rejects.toThrow('Escolhe a quem ligar.')
    // Com o cliente de outra pessoa.
    await expect(ligar(ana, chefe.id, id('eva'))).rejects.toMatchObject({ statusCode: 409 })
    expect(() => ligarCliente(eva, id('ana'), () => {})).toThrow()

    const { id: chamada } = await ligar(ana, chefe.id, id('ana'))
    expect(() => atender(eva, chamada, id('eva'))).toThrow('A chamada já terminou.')
    // Quem liga não atende a própria chamada, nem há sinais antes de atender.
    expect(() => atender(ana, chamada, id('ana'))).toThrow()
    expect(() => passarSinal(ana, chamada, id('ana'), {})).toThrow()
    await terminar(eva, chamada, id('eva'))
    expect(c.tipos()).toEqual(['estado', 'chamada'])
  })

  it('um user liga a quem partilha os dados com ele', async () => {
    abrir(ana, 'ana')
    const e = abrir(eva, 'eva')
    const espaco = `(SELECT id_espaco FROM membros WHERE id_utilizador = ${ana.id} AND papel = 'dono')`
    await executor.consulta(`INSERT INTO membros (id_espaco, id_utilizador, papel) VALUES (${espaco}, $1, 'membro')`, [eva.id])
    const { id: chamada } = await ligar(ana, eva.id, id('ana'))
    expect(e.tipos()).toEqual(['estado', 'chamada'])
    await terminar(ana, chamada, id('ana'))
    await executor.consulta(`DELETE FROM membros WHERE id_utilizador = $1 AND papel = 'membro'`, [eva.id])
    await expect(ligar(ana, eva.id, id('ana'))).rejects.toMatchObject({ statusCode: 403 })
  })

  it('ocupado, recusada e cancelada', async () => {
    const a = abrir(ana, 'ana')
    abrir(eva, 'eva')
    const c = abrir(chefe, 'chefe')
    const um = await ligar(ana, chefe.id, id('ana'))
    await expect(ligar(eva, chefe.id, id('eva'))).rejects.toThrow('A pessoa está noutra chamada. Tenta mais tarde.')
    await expect(ligar(ana, chefe.id, id('ana'))).rejects.toThrow('Já estás numa chamada.')
    await terminar(chefe, um.id, id('chefe'))
    expect(a.tipos().at(-1)).toBe('fim:recusada')
    // Quem recusou viu-a: não fica por ler.
    expect(await contarNaoLidas(chefe)).toBe(0)

    const dois = await ligar(ana, chefe.id, id('ana'))
    await terminar(ana, dois.id, id('ana'))
    expect(c.tipos().at(-1)).toBe('fim:cancelada')
    expect(await contarNaoLidas(chefe)).toBe(1)
    expect((await conversa(chefe, ana)).map((m) => m.chamada)).toEqual([{ duracaoMs: 0 }, { duracaoMs: 0 }])
  })

  it('desiste ao fim de 45 s ou se quem liga fecha a app', async () => {
    const a = abrir(ana, 'ana')
    const c = abrir(chefe, 'chefe')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await ligar(ana, chefe.id, id('ana'))
    vi.advanceTimersByTime(44_000)
    expect(c.tipos().at(-1)).toBe('chamada')
    vi.advanceTimersByTime(2000)
    expect(c.tipos().at(-1)).toBe('fim:sem-resposta')
    expect(a.tipos().at(-1)).toBe('fim:sem-resposta')

    await ligar(ana, chefe.id, id('ana'))
    a.fechar()
    vi.advanceTimersByTime(11_000)
    expect(c.tipos().at(-1)).toBe('fim:cancelada')
  })

  it('quem perde o canal por momentos recebe os sinais ao voltar', async () => {
    const a = abrir(ana, 'ana')
    abrir(chefe, 'chefe')
    const { id: chamada } = await ligar(ana, chefe.id, id('ana'))
    atender(chefe, chamada, id('chefe'))
    a.fechar()
    passarSinal(chefe, chamada, id('chefe'), { n: 1 })
    const outra = abrir(ana, 'ana')
    expect(outra.eventos).toEqual([
      { tipo: 'estado', ids: [chamada] },
      { tipo: 'sinal', id: chamada, dados: { n: 1 } },
    ])
    // Fechar o canal antigo depois de haver um novo não o desliga.
    a.fechar()
    passarSinal(chefe, chamada, id('chefe'), { n: 2 })
    expect(outra.eventos).toHaveLength(3)
  })

  it('com a app fechada avisa por push; ao abri-la ainda toca; perdida substitui o aviso', async () => {
    const token = String(await criarSessao(chefe.id, 'Teste', ''))
    const ecdh = createECDH('prime256v1')
    ecdh.generateKeys()
    await ativarNotificacoes(
      (await obterSessao(token))!.idSessao,
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/x',
        keys: { p256dh: ecdh.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') },
      },
      'pt',
    )
    abrir(ana, 'ana')
    const { id: chamada, toca } = await ligar(ana, chefe.id, id('ana'))
    expect(toca).toBe(false)
    await vi.waitFor(() => expect(avisos).toHaveLength(1))
    expect(avisos[0]).toEqual({
      titulo: 'Ana Costa',
      corpo: 'Está a ligar-te. Toca para atender.',
      url: `/mensagens?com=${ana.id}`,
      etiqueta: `chamada-${ana.id}`,
      chamada,
      acoes: [
        { action: 'recusar', title: 'Recusar' },
        { action: 'atender', title: 'Atender' },
      ],
    })
    expect(abrir(chefe, 'chefe').tipos()).toEqual(['estado', 'chamada'])
    // O service worker de quem recebe vê se ainda toca; os outros não ficam a saber.
    expect([chefe, ana, eva].map((u) => estaATocar(u, chamada))).toEqual([true, false, false])
    await terminar(ana, chamada, id('ana'))
    expect(estaATocar(chefe, chamada)).toBe(false)
    await vi.waitFor(() => expect(avisos).toHaveLength(2))
    expect(avisos[1]).toMatchObject({ corpo: 'Chamada não atendida.', etiqueta: `chamada-${ana.id}` })
    expect(avisos[1]!.chamada).toBeUndefined()
  })

  it('limita as chamadas por minuto e usa o TURN se estiver configurado', async () => {
    abrir(ana, 'ana')
    for (let i = 0; i < 6; i++) await terminar(ana, (await ligar(ana, chefe.id, id('ana'))).id, id('ana'))
    await expect(ligar(ana, chefe.id, id('ana'))).rejects.toMatchObject({ statusCode: 429 })

    expect(servidoresIce()).toHaveLength(1)
    Object.assign(process.env, { PM_TURN_URLS: 'turn:a.pt:3478, turns:a.pt:443', PM_TURN_UTILIZADOR: 'u', PM_TURN_PASSWORD: 'p' })
    expect(servidoresIce()[1]).toEqual({ urls: ['turn:a.pt:3478', 'turns:a.pt:443'], username: 'u', credential: 'p' })
    for (const v of ['PM_TURN_URLS', 'PM_TURN_UTILIZADOR', 'PM_TURN_PASSWORD']) delete process.env[v]
  })
})
