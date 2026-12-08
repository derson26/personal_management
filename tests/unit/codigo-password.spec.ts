import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bd, definirBd, executorPglite } from '../../server/lib/bd'
import { autenticarUtilizador, criarSessao, obterSessao, registarUtilizador } from '../../server/lib/contas'
import { definirEnvioEmail, type Email } from '../../server/lib/email'
import { confirmarCodigoPassword, emailDoCodigo, pedirCodigoPassword } from '../../server/lib/codigo-password'

const opcoes = { timeout: 30_000 }
let enviados: Email[] = []
const codigoDe = (email: Email) => /\n(\d{6})\n/.exec(email.texto)![1]!
const outroCodigo = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, '0')

beforeEach(async () => {
  enviados = []
  definirEnvioEmail(async (email) => {
    enviados.push(email)
  })
  definirBd(await executorPglite())
}, 30_000)

afterEach(() => definirEnvioEmail())

async function contaComSessoes() {
  const u = await registarUtilizador('ana@x.pt', 'Ana', 'password-antiga')
  const atual = await criarSessao(u.id, 'Portátil', 'Chrome')
  const outra = await criarSessao(u.id, 'Telemóvel', 'Safari')
  const idAtual = (await obterSessao(atual))!.idSessao
  return { u, atual, outra, idAtual }
}

describe('nova password com sessão, por código no email', opcoes, () => {
  it('envia o código, define a password sem a atual e termina só as outras sessões', async () => {
    const { u, atual, outra, idAtual } = await contaComSessoes()
    await pedirCodigoPassword(u.id, 'pt')
    expect(enviados).toHaveLength(1)
    expect(enviados[0]!.para).toBe('ana@x.pt')
    const codigo = codigoDe(enviados[0]!)
    expect(enviados[0]!.html).toContain(codigo)

    // Na BD só fica o hash.
    const { rows } = await (await bd()).consulta('SELECT codigo_hash FROM codigos_password')
    expect(rows[0]!.codigo_hash).not.toContain(codigo)

    await confirmarCodigoPassword(u.id, ` ${codigo.slice(0, 3)} ${codigo.slice(3)} `, 'password-nova', idAtual)
    expect((await autenticarUtilizador('ana@x.pt', 'password-nova')).id).toBe(u.id)
    expect(await obterSessao(atual)).not.toBeNull()
    expect(await obterSessao(outra)).toBeNull()
    // Só serve uma vez.
    await expect(confirmarCodigoPassword(u.id, codigo, 'outra-password', idAtual)).rejects.toThrow(/inválido ou expirou/)
  })

  it('código errado conta tentativas; à 5.ª o código deixa de servir', async () => {
    const { u, idAtual } = await contaComSessoes()
    await pedirCodigoPassword(u.id)
    const codigo = codigoDe(enviados[0]!)
    for (let i = 0; i < 4; i++) {
      await expect(confirmarCodigoPassword(u.id, outroCodigo(codigo), 'password-nova', idAtual)).rejects.toThrow(/Código errado/)
    }
    await expect(confirmarCodigoPassword(u.id, outroCodigo(codigo), 'password-nova', idAtual)).rejects.toThrow(/inválido ou expirou/)
    await expect(confirmarCodigoPassword(u.id, codigo, 'password-nova', idAtual)).rejects.toThrow(/inválido ou expirou/)
    expect((await autenticarUtilizador('ana@x.pt', 'password-antiga')).id).toBe(u.id)
  })

  it('só o código mais recente funciona, no máximo 3 por hora, e expira', async () => {
    const { u, idAtual } = await contaComSessoes()
    await pedirCodigoPassword(u.id)
    await pedirCodigoPassword(u.id)
    const [primeiro, segundo] = enviados.map(codigoDe)
    if (primeiro !== segundo) {
      await expect(confirmarCodigoPassword(u.id, primeiro, 'password-nova', idAtual)).rejects.toThrow(/Código errado/)
    }
    await pedirCodigoPassword(u.id)
    await expect(pedirCodigoPassword(u.id)).rejects.toMatchObject({ statusCode: 429 })
    expect(enviados).toHaveLength(3)

    await (await bd()).consulta(`UPDATE codigos_password SET expira_em = now() - interval '1 minute'`)
    await expect(confirmarCodigoPassword(u.id, codigoDe(enviados[2]!), 'password-nova', idAtual)).rejects.toThrow(
      /inválido ou expirou/,
    )
    expect(segundo).toMatch(/^\d{6}$/)
  })

  it('recusa passwords curtas e códigos mal formados; o código de outra conta não serve', async () => {
    const { u, idAtual } = await contaComSessoes()
    const rui = await registarUtilizador('rui@x.pt', 'Rui', 'password1')
    await pedirCodigoPassword(u.id)
    const codigo = codigoDe(enviados[0]!)
    await expect(confirmarCodigoPassword(u.id, codigo, 'curta', idAtual)).rejects.toMatchObject({ statusCode: 400 })
    await expect(confirmarCodigoPassword(u.id, 'abc', 'password-nova', idAtual)).rejects.toThrow(/Código errado/)
    await expect(confirmarCodigoPassword(rui.id, codigo, 'password-nova', idAtual)).rejects.toThrow(/inválido ou expirou/)
  })

  it('falha no envio devolve 502; o email vem na língua pedida e escapa o nome', async () => {
    const { u } = await contaComSessoes()
    definirEnvioEmail(async () => {
      throw new Error('sem rede')
    })
    await expect(pedirCodigoPassword(u.id)).rejects.toMatchObject({ statusCode: 502 })
    const en = emailDoCodigo('<Ana>', '123456', 'en')
    expect(en.assunto).toContain('new password')
    expect(en.html).toContain('&lt;Ana&gt;')
    expect(en.html).toContain('123456')
  })
})
