import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bd, definirBd, executorPglite } from '../../server/lib/bd'
import { autenticarUtilizador, criarSessao, obterSessao, registarUtilizador } from '../../server/lib/contas'
import { definirEnvioEmail, type Email } from '../../server/lib/email'
import {
  concluirRecuperacao,
  emailDeRecuperacao,
  pedirRecuperacao,
  tokenRecuperacaoValido,
} from '../../server/lib/recuperar'

const opcoes = { timeout: 30_000 }
let enviados: Email[] = []
const tokenDe = (email: Email) => /token=([0-9a-f]{64})/.exec(email.texto)![1]!

beforeEach(async () => {
  enviados = []
  definirEnvioEmail(async (email) => {
    enviados.push(email)
  })
  definirBd(await executorPglite())
}, 30_000)

afterEach(() => definirEnvioEmail())

describe('recuperar a password por email', opcoes, () => {
  it('envia o link, muda a password, termina as sessões e o link só serve uma vez', async () => {
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password-antiga')
    const sessao = await criarSessao(u.id, 'Telemóvel', 'Chrome')
    await pedirRecuperacao(' ANA@x.pt ', 'https://app.exemplo.pt/', 'pt')
    expect(enviados).toHaveLength(1)
    expect(enviados[0]!.para).toBe('ana@x.pt')
    expect(enviados[0]!.texto).toContain('https://app.exemplo.pt/recuperar?token=')
    expect(enviados[0]!.html).toContain('Definir nova password')
    const token = tokenDe(enviados[0]!)

    // Na BD só fica o hash do token.
    const { rows } = await (await bd()).consulta('SELECT token_hash FROM recuperacoes_password')
    expect(rows[0]!.token_hash).not.toBe(token)

    expect(await tokenRecuperacaoValido(token)).toBe(true)
    await concluirRecuperacao(token, 'password-nova')
    expect((await autenticarUtilizador('ana@x.pt', 'password-nova')).id).toBe(u.id)
    await expect(autenticarUtilizador('ana@x.pt', 'password-antiga')).rejects.toMatchObject({ statusCode: 401 })
    expect(await obterSessao(sessao)).toBeNull()

    expect(await tokenRecuperacaoValido(token)).toBe(false)
    await expect(concluirRecuperacao(token, 'outra-password')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('não revela se o email existe e limita os pedidos por conta', async () => {
    await expect(pedirRecuperacao('ninguem@x.pt', 'https://a.pt')).resolves.toBeUndefined()
    expect(enviados).toHaveLength(0)
    await expect(pedirRecuperacao('invalido', 'https://a.pt')).rejects.toMatchObject({ statusCode: 400 })

    await registarUtilizador('rui@x.pt', 'Rui', 'password1')
    for (let i = 0; i < 5; i++) await pedirRecuperacao('rui@x.pt', 'https://a.pt')
    expect(enviados).toHaveLength(3)
    // Só o link mais recente funciona.
    expect(await tokenRecuperacaoValido(tokenDe(enviados[0]!))).toBe(false)
    expect(await tokenRecuperacaoValido(tokenDe(enviados[2]!))).toBe(true)
  })

  it('recusa links expirados, inválidos e passwords curtas', async () => {
    await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    await pedirRecuperacao('ana@x.pt', 'https://a.pt')
    const token = tokenDe(enviados[0]!)
    await expect(concluirRecuperacao(token, 'curta')).rejects.toMatchObject({ statusCode: 400 })
    await expect(concluirRecuperacao('abc', 'password-nova')).rejects.toMatchObject({ statusCode: 400 })
    await (await bd()).consulta(`UPDATE recuperacoes_password SET expira_em = now() - interval '1 minute'`)
    expect(await tokenRecuperacaoValido(token)).toBe(false)
    await expect(concluirRecuperacao(token, 'password-nova')).rejects.toThrow(/expirou/)
  })

  it('falha no envio devolve 502', async () => {
    await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    definirEnvioEmail(async () => {
      throw new Error('sem rede')
    })
    await expect(pedirRecuperacao('ana@x.pt', 'https://a.pt')).rejects.toMatchObject({ statusCode: 502 })
  })

  it('o email vem na língua pedida e escapa o nome no HTML', () => {
    const en = emailDeRecuperacao('<Ana>', 'https://a.pt/recuperar?token=x', 'en')
    expect(en.assunto).toContain('Reset your password')
    expect(en.html).toContain('&lt;Ana&gt;')
    expect(emailDeRecuperacao('Ana', 'l', 'xx').assunto).toContain('Recuperar a password')
  })
})
