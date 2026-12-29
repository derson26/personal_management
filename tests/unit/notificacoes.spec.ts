import { createECDH, randomBytes } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { lerIntervalo, MAX_BYTES_AUDIO, tipoDeAudio } from '../../server/lib/audio'
import { bd, definirBd, executorPglite, type ExecutorPg } from '../../server/lib/bd'
import { criarSessao, obterSessao, registarUtilizador, terminarSessao, type Utilizador } from '../../server/lib/contas'
import { apagarMensagem, enviarMensagem, enviarVoz, lerAudio, lerConversa, listarConversas } from '../../server/lib/mensagens'
import { atender, ligar, ligarCliente, limparChamadas, terminar } from '../../server/lib/chamadas'
import { definirEnvioNativo, type DadosNativos } from '../../server/lib/avisos-nativos'
import { ativarNativo, ativarNotificacoes, chavesVapid, definirEnvioPush, desativarNotificacoes, testarNotificacoes, type Aviso } from '../../server/lib/notificacoes'

let executor: ExecutorPg
let chefe: Utilizador, ana: Utilizador, eva: Utilizador
let enviados: { endpoint: string; aviso: Aviso }[]

const subscricao = (nome: string, base = 'https://fcm.googleapis.com/fcm/send/') => {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return {
    endpoint: base + nome,
    keys: { p256dh: ecdh.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') },
  }
}
async function sessao(u: Utilizador): Promise<{ token: string; id: number }> {
  const token = await criarSessao(u.id, 'Teste', '')
  return { token: String(token), id: (await obterSessao(String(token)))!.idSessao }
}
const webm = (n = 100) => new Uint8Array(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), randomBytes(n)]))
const contar = async (tabela: string) => Number((await executor.consulta(`SELECT COUNT(*) AS n FROM ${tabela}`)).rows[0]!.n)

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
  for (const t of ['mensagens', 'mensagens_audio', 'subscricoes_push', 'sessoes']) await executor.consulta(`DELETE FROM ${t}`)
  enviados = []
  definirEnvioPush(async (s, aviso) => {
    enviados.push({ endpoint: s.endpoint, aviso })
  })
})

afterAll(() => {
  definirEnvioPush()
  delete process.env.PM_ADMIN_EMAILS
  delete process.env.PM_CHAVE_DADOS
  delete process.env.PM_CHAVES_DADOS_ANTERIORES
})

describe('notificações push', { timeout: 30_000 }, () => {
  it('avisa só quem recebe, sem o texto da mensagem, na língua do dispositivo', async () => {
    const sAna = await sessao(ana)
    const sEva = await sessao(eva)
    await ativarNotificacoes(sAna.id, subscricao('ana'), 'en')
    await ativarNotificacoes(sEva.id, subscricao('eva'), 'xx')
    await enviarMensagem(chefe, [ana.id], 'o meu segredo')
    await vi.waitFor(() => expect(enviados).toHaveLength(1))
    expect(enviados[0]!.endpoint).toMatch(/ana$/)
    expect(enviados[0]!.aviso).toEqual({
      titulo: 'Admin - Carla Chefe',
      corpo: 'Sent you a message.',
      url: `/mensagens?com=${chefe.id}`,
      etiqueta: `mensagens-${chefe.id}`,
    })
    await enviarVoz(chefe, 'todos', webm(), 1500)
    await vi.waitFor(() => expect(enviados).toHaveLength(3))
    expect(enviados.slice(1).map((e) => e.aviso.corpo).sort()).toEqual([
      'Enviou-te uma mensagem de voz.',
      'Sent you a voice message.',
    ])
  })

  it('terminar a sessão ou desativar deixa de avisar; o mesmo dispositivo passa para a sessão nova', async () => {
    const s1 = await sessao(ana)
    const s2 = await sessao(eva)
    const dispositivo = subscricao('partilhado')
    await ativarNotificacoes(s1.id, dispositivo, 'pt')
    await ativarNotificacoes(s1.id, subscricao('novo-endereco'), 'pt')
    expect(await contar('subscricoes_push')).toBe(1)
    await ativarNotificacoes(s1.id, dispositivo, 'pt')
    await ativarNotificacoes(s2.id, dispositivo, 'pt')
    expect((await executor.consulta('SELECT id_sessao FROM subscricoes_push')).rows).toEqual([{ id_sessao: s2.id }])
    await desativarNotificacoes(s2.id)
    expect(await contar('subscricoes_push')).toBe(0)
    await ativarNotificacoes(s1.id, dispositivo, 'pt')
    await terminarSessao(s1.token)
    expect(await contar('subscricoes_push')).toBe(0)
  })

  it('só aceita endereços dos serviços de push', async () => {
    const s = await sessao(ana)
    for (const base of [
      'https://localhost/',
      'http://fcm.googleapis.com/',
      'https://fcm.googleapis.com.mau.pt/',
      'https://169.254.169.254/',
      'https://fcm.googleapis.com:8443/',
      'https://x@fcm.googleapis.com/',
      'https://maupush.apple.com/',
    ]) {
      await expect(ativarNotificacoes(s.id, subscricao('x', base), 'pt'), base).rejects.toMatchObject({ statusCode: 400 })
    }
    await expect(ativarNotificacoes(s.id, { endpoint: 'https://fcm.googleapis.com/x' }, 'pt')).rejects.toMatchObject({ statusCode: 400 })
    await ativarNotificacoes(s.id, subscricao('x', 'https://web.push.apple.com/'), 'pt')
    await ativarNotificacoes(s.id, subscricao('x', 'https://updates.push.services.mozilla.com/wpush/v2/'), 'pt')
  })

  it('um dispositivo que já não existe sai da lista; outros erros não o apagam nem falham o envio', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = await sessao(ana)
    await ativarNotificacoes(s.id, subscricao('ana'), 'pt')
    let codigo = 500
    let chamadas = 0
    definirEnvioPush(async () => {
      chamadas++
      throw Object.assign(new Error('x'), { statusCode: codigo })
    })
    expect(await enviarMensagem(chefe, [ana.id], 'olá')).toEqual({ enviadas: 1 })
    await vi.waitFor(() => expect(chamadas).toBe(1))
    expect(await contar('subscricoes_push')).toBe(1)
    codigo = 410
    await enviarMensagem(chefe, [ana.id], 'olá')
    await vi.waitFor(async () => expect(await contar('subscricoes_push')).toBe(0))
    vi.restoreAllMocks()
  })

  it('uma chamada repete o aviso enquanto toca e para ao ser atendida ou cancelada', async () => {
    const s = await sessao(ana)
    await ativarNotificacoes(s.id, subscricao('ana'), 'pt')
    await chavesVapid()
    const [cChefe, cAna] = ['chefe', 'ana'].map((n) => `${n}-${'0'.repeat(16)}`)
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      ligarCliente(chefe, cChefe, () => {})
      const { id } = await ligar(chefe, ana.id, cChefe)
      await vi.waitFor(() => expect(enviados).toHaveLength(1))
      expect(enviados[0]!.aviso).toMatchObject({ corpo: 'Está a ligar-te. Toca para atender.', chamada: id })
      vi.advanceTimersByTime(5000)
      await vi.waitFor(() => expect(enviados).toHaveLength(2))
      expect(enviados[1]).toEqual(enviados[0])
      ligarCliente(ana, cAna, () => {})
      atender(ana, id, cAna)
      expect(vi.getTimerCount()).toBe(0)
      await terminar(ana, id, cAna)
      const outra = await ligar(chefe, ana.id, cChefe)
      await terminar(chefe, outra.id, cChefe)
      expect(vi.getTimerCount()).toBe(0)
      await vi.waitFor(() => expect(enviados.at(-1)!.aviso.corpo).toBe('Chamada não atendida.'))
    } finally {
      vi.useRealTimers()
      limparChamadas()
    }
  })

  it('app Android: um só aviso por chamada, que se cala ao atender; registo inválido é apagado', async () => {
    const nativos: DadosNativos[] = []
    let resultado: 'enviado' | 'invalido' = 'enviado'
    const s = await sessao(ana)
    const token = `registo:${'x'.repeat(40)}`
    await expect(ativarNativo(s.id, token, 'en')).rejects.toMatchObject({ statusCode: 503 })
    definirEnvioNativo(async (_, dados) => {
      nativos.push(dados)
      return resultado
    })
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      await expect(ativarNativo(s.id, 'curto', 'en')).rejects.toMatchObject({ statusCode: 400 })
      await ativarNativo(s.id, token, 'en')
      const [cChefe, cAna] = ['chefe', 'ana'].map((n) => `${n}-${'0'.repeat(16)}`)
      ligarCliente(chefe, cChefe, () => {})
      ligarCliente(ana, cAna, () => {})
      const { id } = await ligar(chefe, ana.id, cChefe)
      await vi.waitFor(() => expect(nativos).toHaveLength(1))
      expect(nativos[0]).toMatchObject({ tipo: 'chamada', chamada: id, corpo: 'Is calling you. Tap to answer.', url: `/mensagens?com=${chefe.id}` })
      vi.advanceTimersByTime(20_000)
      atender(ana, id, cAna)
      await vi.waitFor(() => expect(nativos).toHaveLength(2))
      expect(nativos[1]).toEqual({ tipo: 'fim', chamada: id })
      await terminar(ana, id, cAna)

      const outra = await ligar(chefe, ana.id, cChefe)
      await terminar(chefe, outra.id, cChefe)
      await vi.waitFor(() => expect(nativos.map((n) => n.tipo).slice(2).sort()).toEqual(['chamada', 'fim', 'perdida']))

      resultado = 'invalido'
      await expect(testarNotificacoes(s.id)).rejects.toMatchObject({ statusCode: 409 })
      expect(await contar('dispositivos_nativos')).toBe(0)
    } finally {
      vi.useRealTimers()
      definirEnvioNativo()
      limparChamadas()
    }
  })

  it('o aviso de teste vai só para o próprio dispositivo e diz quando falha', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const [s, outra] = [await sessao(ana), await sessao(ana)]
    await expect(testarNotificacoes(s.id)).rejects.toMatchObject({ statusCode: 409 })
    await ativarNotificacoes(s.id, subscricao('este'), 'pt')
    await ativarNotificacoes(outra.id, subscricao('outro'), 'pt')
    await testarNotificacoes(s.id)
    expect(enviados.map((e) => e.endpoint.split('/').at(-1))).toEqual(['este'])
    let codigo = 500
    definirEnvioPush(async () => {
      throw Object.assign(new Error('x'), { statusCode: codigo })
    })
    await expect(testarNotificacoes(s.id)).rejects.toMatchObject({ statusCode: 502 })
    expect(await contar('subscricoes_push')).toBe(2)
    codigo = 410
    await expect(testarNotificacoes(s.id)).rejects.toMatchObject({ statusCode: 409 })
    expect(await contar('subscricoes_push')).toBe(1)
    vi.restoreAllMocks()
  })

  it('as chaves VAPID são geradas uma vez, cifradas, e resistem à troca de chave', async () => {
    const [a, b] = await Promise.all([chavesVapid(), chavesVapid()])
    expect(a).toEqual(b)
    const { rows } = await executor.consulta('SELECT valor FROM config_servidor')
    expect(Buffer.from(rows[0]!.valor as Uint8Array).includes(a.publicKey)).toBe(false)
    await enviarVoz(ana, [chefe.id], webm(), 1000)
    process.env.PM_CHAVES_DADOS_ANTERIORES = 'a'.repeat(64)
    process.env.PM_CHAVE_DADOS = 'b'.repeat(64)
    definirBd(executor)
    await bd()
    delete process.env.PM_CHAVES_DADOS_ANTERIORES
    expect(await chavesVapid()).toEqual(a)
    const [m] = (await lerConversa(ana, chefe.id)).mensagens
    expect((await lerAudio(ana, m!.id)).tipo).toBe('audio/webm')
  })
})

describe('mensagens de voz', { timeout: 30_000 }, () => {
  it('guarda o som cifrado e só o dá a quem vê a mensagem', async () => {
    const som = webm(500)
    await enviarVoz(ana, [String(chefe.id)], som, 4200)
    const [m] = (await lerConversa(chefe, ana.id)).mensagens
    expect(m).toMatchObject({ texto: '', apagada: false, audio: { duracaoMs: 4200 } })
    expect((await listarConversas(chefe))[0]!.ultima!.audio).toEqual({ duracaoMs: 4200 })
    expect(Buffer.from((await lerAudio(chefe, m!.id)).bytes).equals(Buffer.from(som))).toBe(true)
    await expect(lerAudio(eva, m!.id)).rejects.toMatchObject({ statusCode: 404 })
    const { rows } = await executor.consulta('SELECT dados FROM mensagens_audio')
    expect(Buffer.from(rows[0]!.dados as Uint8Array).includes(Buffer.from(som.subarray(0, 50)))).toBe(false)
  })

  it('as mesmas regras de quem escreve a quem, e recusa ficheiros que não são som', async () => {
    await expect(enviarVoz(ana, [eva.id], webm(), 1000)).rejects.toMatchObject({ statusCode: 403 })
    await expect(enviarVoz(ana, 'todos', webm(), 1000)).rejects.toMatchObject({ statusCode: 403 })
    await expect(enviarVoz(ana, [chefe.id], Buffer.from('<html><script></script>'), 1000)).rejects.toMatchObject({ statusCode: 400 })
    await expect(enviarVoz(ana, [chefe.id], undefined, 1000)).rejects.toMatchObject({ statusCode: 400 })
    await expect(enviarVoz(ana, [chefe.id], webm(), 'x')).rejects.toMatchObject({ statusCode: 400 })
    await expect(enviarVoz(ana, [chefe.id], webm(), 200_000)).rejects.toMatchObject({ statusCode: 413 })
    await expect(enviarVoz(ana, [chefe.id], webm(MAX_BYTES_AUDIO), 1000)).rejects.toMatchObject({ statusCode: 413 })
    expect(await contar('mensagens_audio')).toBe(0)
  })

  it('um envio a várias pessoas guarda um só som, apagado com a última mensagem', async () => {
    await enviarVoz(chefe, 'todos', webm(), 1000)
    expect(await contar('mensagens_audio')).toBe(1)
    const daAna = (await lerConversa(chefe, ana.id)).mensagens[0]!.id
    await apagarMensagem(chefe, daAna, 'todos')
    await expect(lerAudio(ana, daAna)).rejects.toMatchObject({ statusCode: 404 })
    const daEva = (await lerConversa(eva, chefe.id)).mensagens[0]!.id
    expect((await lerAudio(eva, daEva)).tipo).toBe('audio/webm')
    await apagarMensagem(eva, daEva, 'mim')
    await expect(lerAudio(eva, daEva)).rejects.toMatchObject({ statusCode: 404 })
    expect(await contar('mensagens_audio')).toBe(1)
    await apagarMensagem(chefe, daEva, 'mim')
    expect(await contar('mensagens_audio')).toBe(0)
  })

  it('reconhece os formatos e lê os intervalos', () => {
    expect(tipoDeAudio(Buffer.from('\0\0\0\x18ftypisom'))).toBe('audio/mp4')
    expect(tipoDeAudio(Buffer.from('OggS00000000'))).toBe('audio/ogg')
    expect(tipoDeAudio(Buffer.from('RIFF0000WAVE'))).toBeNull()
    expect(lerIntervalo(undefined, 100)).toBeNull()
    expect(lerIntervalo('bytes=0-1', 100)).toEqual({ de: 0, ate: 1 })
    expect(lerIntervalo('bytes=50-', 100)).toEqual({ de: 50, ate: 99 })
    expect(lerIntervalo('bytes=-10', 100)).toEqual({ de: 90, ate: 99 })
    expect(lerIntervalo('bytes=0-999', 100)).toEqual({ de: 0, ate: 99 })
    expect(lerIntervalo('bytes=100-', 100)).toBe('invalido')
  })
})
