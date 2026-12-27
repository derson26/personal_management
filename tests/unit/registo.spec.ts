import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bd, definirBd, executorPglite } from '../../server/lib/bd'
import { autenticarUtilizador, listarEspacos } from '../../server/lib/contas'
import { definirEnvioEmail, type Email } from '../../server/lib/email'
import { concluirRegisto, confirmarCodigoRegisto, pedirCodigoRegisto } from '../../server/lib/registo'
import { tipoDeDispositivo } from '../../app/utils/dispositivo'

const DADOS = { nome: ' Ana ', apelido: 'da  Costa', email: ' Ana@X.pt ' }
const outroCodigo = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, '0')
let enviados: Email[] = []

beforeEach(async () => {
  enviados = []
  definirEnvioEmail(async (email) => {
    enviados.push(email)
  })
  definirBd(await executorPglite())
}, 30_000)

afterEach(() => definirEnvioEmail())

describe('criar conta com o email confirmado', { timeout: 30_000 }, () => {
  it('nome, apelido e email → código → password', async () => {
    const { pedido, codigo } = await pedirCodigoRegisto(DADOS, 'pt')
    expect(enviados[0]!.para).toBe('ana@x.pt')
    expect(enviados[0]!.texto).toContain(codigo)
    const { rows } = await (await bd()).consulta('SELECT * FROM registos_pendentes')
    expect(JSON.stringify(rows)).not.toContain(pedido)
    expect(rows[0]!.codigo_hash).not.toContain(codigo)

    // Sem confirmar o código não há conta.
    await expect(concluirRegisto(pedido, 'password-boa')).rejects.toThrow(/expirou/)
    await confirmarCodigoRegisto(pedido, `${codigo.slice(0, 3)} ${codigo.slice(3)}`)
    await expect(concluirRegisto(pedido, 'curta')).rejects.toThrow(/8 caracteres/)
    const u = await concluirRegisto(pedido, 'password-boa')
    expect(u).toMatchObject({ email: 'ana@x.pt', nome: 'Ana da Costa' })
    expect((await autenticarUtilizador('ana@x.pt', 'password-boa')).id).toBe(u.id)
    expect(await listarEspacos(u.id)).toHaveLength(1)

    // O pedido só serve uma vez e o email já tem conta.
    await expect(concluirRegisto(pedido, 'password-boa')).rejects.toThrow(/expirou/)
    await expect(pedirCodigoRegisto(DADOS)).rejects.toThrow(/Já existe/)
  })

  it('o código só serve para o seu pedido; à 5.ª tentativa errada deixa de servir', async () => {
    const a = await pedirCodigoRegisto(DADOS)
    const b = await pedirCodigoRegisto({ ...DADOS, email: 'rui@x.pt' })
    if (a.codigo !== b.codigo) await expect(confirmarCodigoRegisto(b.pedido, a.codigo)).rejects.toThrow(/errado/)
    await expect(confirmarCodigoRegisto('inventado', a.codigo)).rejects.toThrow(/inválido/)
    for (let i = 0; i < 4; i++) await expect(confirmarCodigoRegisto(a.pedido, outroCodigo(a.codigo))).rejects.toThrow(/errado/)
    await expect(confirmarCodigoRegisto(a.pedido, outroCodigo(a.codigo))).rejects.toThrow(/inválido/)
    await expect(confirmarCodigoRegisto(a.pedido, a.codigo)).rejects.toThrow(/inválido/)
  })

  it('o código e a confirmação expiram', async () => {
    const a = await pedirCodigoRegisto(DADOS)
    const expirar = async () => (await bd()).consulta(`UPDATE registos_pendentes SET expira_em = now() - interval '1 second'`)
    await expirar()
    await expect(confirmarCodigoRegisto(a.pedido, a.codigo)).rejects.toThrow(/inválido/)
    const b = await pedirCodigoRegisto(DADOS)
    await confirmarCodigoRegisto(b.pedido, b.codigo)
    await expirar()
    await expect(concluirRegisto(b.pedido, 'password-boa')).rejects.toThrow(/expirou/)
  })

  it('no máximo 3 códigos por hora; um envio falhado não conta; os campos são obrigatórios', async () => {
    await expect(pedirCodigoRegisto({ ...DADOS, nome: ' ' })).rejects.toThrow('Indica o nome.')
    await expect(pedirCodigoRegisto({ ...DADOS, apelido: '' })).rejects.toThrow('Indica o apelido.')
    await expect(pedirCodigoRegisto({ ...DADOS, email: 'x' })).rejects.toThrow('Email inválido.')
    definirEnvioEmail(async () => {
      throw new Error('falhou')
    })
    await expect(pedirCodigoRegisto(DADOS)).rejects.toMatchObject({ statusCode: 502 })
    definirEnvioEmail(async () => {})
    for (let i = 0; i < 3; i++) await pedirCodigoRegisto(DADOS)
    await expect(pedirCodigoRegisto(DADOS)).rejects.toThrow(/vários códigos/)
  })
})

it('tipoDeDispositivo: o iPad que se apresenta como Mac é um iPad', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'
  expect(tipoDeDispositivo(mac)).toBe('Mac')
  expect(tipoDeDispositivo(mac, 5)).toBe('iPad')
  expect(tipoDeDispositivo('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('iPhone')
  expect(tipoDeDispositivo('Mozilla/5.0 (Linux; Android 15; K)')).toBe('Android')
  expect(tipoDeDispositivo('Mozilla/5.0 (Windows NT 10.0)')).toBe('Windows')
})
