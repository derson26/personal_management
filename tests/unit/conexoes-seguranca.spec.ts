import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { ehCodigoValido, ehTokenValido, gerarCodigo, hashToken, hashesIguais } from '../../server/utils/codigo'
import { criarArmazenamentoConvites, VALIDADE_CONVITE_MS } from '../../server/utils/convites'
import { criarLimitador, regraPara } from '../../server/utils/limite'

const dir = mkdtempSync(join(tmpdir(), 'pm-conexoes-'))
process.env.PM_DATA_DIR = dir
delete process.env.DATABASE_URL
const c = await import('../../server/utils/conexoes')

const token = (n: number) => n.toString(16).padStart(64, '0')
const meta = { browser: 'Chrome', pais: 'PT' }

afterAll(() => rmSync(dir, { recursive: true, force: true }))
beforeEach(() => rmSync(join(dir, 'conexoes.json'), { force: true }))

describe('códigos e tokens', () => {
  it('gera códigos válidos e rejeita formatos estranhos', () => {
    expect(ehCodigoValido(gerarCodigo())).toBe(true)
    expect(ehCodigoValido(gerarCodigo(8), 8)).toBe(true)
    expect(ehCodigoValido('ABC0O1')).toBe(false)
    expect(ehCodigoValido('ABCDEFG')).toBe(false)
  })

  it('valida tokens (64 hex) e compara hashes em tempo constante', () => {
    expect(ehTokenValido(token(1))).toBe(true)
    expect(ehTokenValido('xyz')).toBe(false)
    expect(hashesIguais(hashToken(token(1)), hashToken(token(1)))).toBe(true)
    expect(hashesIguais(hashToken(token(1)), hashToken(token(2)))).toBe(false)
  })
})

describe('registo com token', () => {
  it('não devolve o hash do token e só aceita o mesmo token para o mesmo id', async () => {
    const d = await c.registarDispositivo('A', meta, hashToken(token(1)))
    expect(d).not.toHaveProperty('token_hash')
    expect(await c.verificarToken(d.id, hashToken(token(1)))).toBe('ok')
    expect(await c.verificarToken(d.id, hashToken(token(2)))).toBe('invalido')
    expect(await c.verificarToken('ZZZZZZ', hashToken(token(1)))).toBe('inexistente')

    // Re-registo com o mesmo id: só com o token certo.
    await expect(c.registarDispositivo('A', meta, hashToken(token(1)), d.id)).resolves.toMatchObject({ id: d.id })
    await expect(c.registarDispositivo('X', meta, hashToken(token(2)), d.id)).rejects.toMatchObject({
      statusCode: 403,
    })
  })

  it('um dispositivo antigo (sem token) fica com o primeiro token apresentado', async () => {
    writeFileSync(
      join(dir, 'conexoes.json'),
      JSON.stringify({
        dispositivos: [{ id: 'ANTIGO', nome: 'A', criado_em: '2026-01-01T00:00:00.000Z', ip: '1.2.3.4' }],
        emparelhamentos: [],
      }),
    )
    expect(await c.verificarToken('ANTIGO', hashToken(token(1)))).toBe('invalido')
    const d = await c.registarDispositivo('A', meta, hashToken(token(1)), 'ANTIGO')
    expect(d).not.toHaveProperty('ip')
    expect(await c.verificarToken('ANTIGO', hashToken(token(1)))).toBe('ok')
    await expect(c.registarDispositivo('A', meta, hashToken(token(2)), 'ANTIGO')).rejects.toMatchObject({
      statusCode: 403,
    })
    // O IP legado deixa de estar guardado.
    expect(readFileSync(join(dir, 'conexoes.json'), 'utf-8')).not.toContain('1.2.3.4')
  })

  it('recria um id perdido (deploy) mas recusa ids mal formados', async () => {
    await expect(c.registarDispositivo('A', meta, hashToken(token(1)), 'ABCDEF')).resolves.toMatchObject({
      id: 'ABCDEF',
    })
    await expect(c.registarDispositivo('A', meta, hashToken(token(1)), 'abc')).rejects.toMatchObject({
      statusCode: 400,
    })
  })
})

describe('emparelhamento e re-emparelhamento', () => {
  it('a vista de par não expõe a chave cifrada nem o token', async () => {
    const a = await c.registarDispositivo('A', meta, hashToken(token(1)))
    const b = await c.registarDispositivo('B', meta, hashToken(token(2)))
    await c.definirChaveSyncCifrada(b.id, 'segredo')
    await c.emparelhar(a.id, b.id)
    const [par] = await c.obterPares(a.id)
    expect(par.id).toBe(b.id)
    expect(par).not.toHaveProperty('chave_sync_cifrada')
    expect(par).not.toHaveProperty('token_hash')
    // O próprio continua a ver a sua chave cifrada.
    expect((await c.obterDispositivo(b.id))?.chave_sync_cifrada).toBe('segredo')
  })

  it('restabelecer só liga quando os dois lados o pedem', async () => {
    const a = await c.registarDispositivo('A', meta, hashToken(token(1)))
    const b = await c.registarDispositivo('B', meta, hashToken(token(2)))
    const intruso = await c.registarDispositivo('I', meta, hashToken(token(3)))

    // O intruso pede para se ligar a A: sem o pedido de A, nada acontece.
    await c.restabelecer(intruso.id, [a.id])
    expect(await c.estaoEmparelhados(intruso.id, a.id)).toBe(false)

    await c.restabelecer(a.id, [b.id])
    expect(await c.estaoEmparelhados(a.id, b.id)).toBe(false)
    await c.restabelecer(b.id, [a.id])
    expect(await c.estaoEmparelhados(a.id, b.id)).toBe(true)
    expect(await c.estaoEmparelhados(intruso.id, a.id)).toBe(false)
  })

  it('desemparelhar apaga também os pedidos pendentes', async () => {
    const a = await c.registarDispositivo('A', meta, hashToken(token(1)))
    const b = await c.registarDispositivo('B', meta, hashToken(token(2)))
    await c.restabelecer(a.id, [b.id])
    await c.desemparelhar(a.id, b.id)
    await c.restabelecer(b.id, [a.id])
    expect(await c.estaoEmparelhados(a.id, b.id)).toBe(false)
  })
})

describe('convites de emparelhamento', () => {
  it('são de uso único', () => {
    const convites = criarArmazenamentoConvites()
    const { codigo } = convites.criar('AAAAAA')
    expect(ehCodigoValido(codigo, 8)).toBe(true)
    expect(convites.consumir(codigo)).toBe('AAAAAA')
    expect(convites.consumir(codigo)).toBeNull()
  })

  it('expiram e um convite novo substitui o anterior', () => {
    let agora = 1_000
    const convites = criarArmazenamentoConvites(() => agora)
    const primeiro = convites.criar('AAAAAA').codigo
    const segundo = convites.criar('AAAAAA').codigo
    expect(convites.consumir(primeiro)).toBeNull()
    agora += VALIDADE_CONVITE_MS + 1
    expect(convites.consumir(segundo)).toBeNull()
  })
})

describe('limite de pedidos', () => {
  it('bloqueia acima do máximo e liberta na janela seguinte', () => {
    let agora = 0
    const limitador = criarLimitador(() => agora)
    const regra = { maximo: 2, janelaMs: 1000 }
    expect(limitador.registar('ip', regra)).toBe(0)
    expect(limitador.registar('ip', regra)).toBe(0)
    expect(limitador.registar('ip', regra)).toBeGreaterThan(0)
    expect(limitador.registar('outro', regra)).toBe(0)
    agora += 1000
    expect(limitador.registar('ip', regra)).toBe(0)
  })

  it('aplica regras mais apertadas ao emparelhamento', () => {
    expect(regraPara('/api/conexao/emparelhar')?.regra.maximo).toBeLessThan(regraPara('/api/sync')!.regra.maximo)
    expect(regraPara('/pagina')).toBeNull()
  })
})

describe('presença em memória', () => {
  it('só pede para persistir quando muda algo ou passa o intervalo', async () => {
    const { criarPresenca, INTERVALO_PERSISTIR_MS } = await import('../../server/utils/presenca')
    let agora = 1_000_000
    const p = criarPresenca(() => agora)
    expect(p.registar('A', { browser: 'Chrome', pais: 'PT' })).toBe(true)
    agora += 5_000
    expect(p.registar('A', { browser: 'Chrome', pais: 'PT' })).toBe(false)
    expect(p.registar('A', { browser: 'Firefox', pais: 'PT' })).toBe(true)
    agora += INTERVALO_PERSISTIR_MS
    expect(p.registar('A', { browser: 'Firefox', pais: 'PT' })).toBe(true)

    // A leitura usa o heartbeat mais recente (em memória) em vez do gravado.
    const lido = p.aplicar({ id: 'A', nome: 'A', criado_em: '', visto_em: new Date(0).toISOString() })
    expect(Date.parse(lido.visto_em!)).toBe(agora)
    expect(lido.browser).toBe('Firefox')
  })

  it('o estado devolve o dispositivo como online sem reescrever o ficheiro a cada heartbeat', async () => {
    const a = await c.registarDispositivo('A', meta, hashToken(token(9)))
    await c.marcarPresenca(a.id, meta)
    const antes = readFileSync(join(dir, 'conexoes.json'), 'utf-8')
    await c.marcarPresenca(a.id, meta)
    expect(readFileSync(join(dir, 'conexoes.json'), 'utf-8')).toBe(antes)
    const d = await c.obterDispositivo(a.id)
    expect(Date.now() - Date.parse(d!.visto_em!)).toBeLessThan(2_000)
  })
})
