import { describe, expect, it } from 'vitest'
import {
  chavesIguais,
  derivarChave,
  desencriptarComPin,
  desencriptarComRecuperacao,
  desencriptarComMk,
  ehPinValido,
  encriptarComPin,
  estaEncriptado,
  gerarChaveMestre,
  gerarSalt,
  precisaMigrar,
  reaplicarPin,
  verificarPin,
  VERSAO_ENCRIPTADA,
  VERSAO_PBKDF2,
} from '../../app/db/cifra'

function dados(texto = 'conteúdo sensível'): Uint8Array {
  return new TextEncoder().encode(texto)
}

describe('cifra (chave-mestre + PIN + chave de recuperação)', () => {
  it('faz round-trip com o PIN', async () => {
    const { blob, chaveRecuperacao } = await encriptarComPin(dados(), '123456')

    expect(estaEncriptado(blob)).toBe(true)
    expect(chaveRecuperacao).toMatch(/^[0-9a-f]{32}$/)

    const { dbBytes } = await desencriptarComPin(blob, '123456')
    expect(new TextDecoder().decode(dbBytes)).toBe('conteúdo sensível')
  })

  it('desencripta com a chave de recuperação', async () => {
    const { blob, chaveRecuperacao } = await encriptarComPin(dados(), '123456')
    const { dbBytes } = await desencriptarComRecuperacao(blob, chaveRecuperacao)
    expect(new TextDecoder().decode(dbBytes)).toBe('conteúdo sensível')
  })

  it('desencripta com a chave-mestre desembrulhada (sessão persistente)', async () => {
    const { blob, mk } = await encriptarComPin(dados(), '123456')
    const dbBytes = await desencriptarComMk(blob, mk)
    expect(new TextDecoder().decode(dbBytes)).toBe('conteúdo sensível')
  })

  it('falha ao desencriptar com uma chave-mestre errada (tag GCM)', async () => {
    const { blob } = await encriptarComPin(dados(), '123456')
    const outra = await gerarChaveMestre()
    await expect(desencriptarComMk(blob, outra)).rejects.toThrow()
  })

  it('falha com PIN incorreto', async () => {
    const { blob } = await encriptarComPin(dados('x'), '123456')
    await expect(desencriptarComPin(blob, '000000')).rejects.toThrow('PIN incorreto.')
  })

  it('falha com chave de recuperação inválida', async () => {
    const { blob } = await encriptarComPin(dados('x'), '123456')
    await expect(desencriptarComRecuperacao(blob, 'f'.repeat(32))).rejects.toThrow(
      'Chave mestre inválida.',
    )
  })

  it('re-aplica o PIN mantendo a chave de recuperação', async () => {
    const { blob, chaveRecuperacao, mk } = await encriptarComPin(dados(), '123456')
    const novoBlob = await reaplicarPin(blob, mk, '654321')

    expect(new TextDecoder().decode((await desencriptarComPin(novoBlob, '654321')).dbBytes)).toBe(
      'conteúdo sensível',
    )
    expect(
      new TextDecoder().decode(
        (await desencriptarComRecuperacao(novoBlob, chaveRecuperacao)).dbBytes,
      ),
    ).toBe('conteúdo sensível')
    await expect(desencriptarComPin(novoBlob, '123456')).rejects.toThrow('PIN incorreto.')
  })

  it('chaves derivadas da mesma password+salt são iguais', async () => {
    const salt = gerarSalt()
    const a = await derivarChave('abc', salt)
    const b = await derivarChave('abc', salt)
    expect(await chavesIguais(a, b)).toBe(true)

    const c = await derivarChave('outra', salt)
    expect(await chavesIguais(a, c)).toBe(false)
  })

  it('valida PIN de 6 algarismos', () => {
    expect(ehPinValido('123456')).toBe(true)
    expect(ehPinValido('000000')).toBe(true)
    expect(ehPinValido('12345')).toBe(false)
    expect(ehPinValido('1234567')).toBe(false)
    expect(ehPinValido('12a456')).toBe(false)
    expect(ehPinValido('')).toBe(false)
  })
})

describe('formato v3 (Argon2id) e migração de v2 (PBKDF2)', () => {
  /** Converte um blob v3 num blob v2 equivalente (PIN embrulhado com PBKDF2). */
  async function paraV2(blob: Uint8Array, mk: CryptoKey, pin: string): Promise<Uint8Array> {
    const salt = gerarSalt()
    const chave = await derivarChave(pin, salt)
    const nonce = crypto.getRandomValues(new Uint8Array(12))
    const embrulhada = new Uint8Array(await crypto.subtle.wrapKey('raw', mk, chave, { name: 'AES-GCM', iv: nonce }))
    const v2 = new Uint8Array(blob)
    v2[0] = VERSAO_PBKDF2
    v2.set(salt, 1)
    v2.set(nonce, 17)
    v2.set(embrulhada, 29)
    return v2
  }

  it('os ficheiros novos são v3 e não precisam de migração', async () => {
    const { blob } = await encriptarComPin(dados(), '123456')
    expect(blob[0]).toBe(VERSAO_ENCRIPTADA)
    expect(VERSAO_ENCRIPTADA).toBe(3)
    expect(precisaMigrar(blob)).toBe(false)
  })

  it('abre um ficheiro v2 e migra-o para v3 sem perder dados', async () => {
    const { blob, mk, chaveRecuperacao } = await encriptarComPin(dados(), '123456')
    const v2 = await paraV2(blob, mk, '123456')

    expect(estaEncriptado(v2)).toBe(true)
    expect(precisaMigrar(v2)).toBe(true)
    const aberto = await desencriptarComPin(v2, '123456')
    expect(new TextDecoder().decode(aberto.dbBytes)).toBe('conteúdo sensível')
    await expect(desencriptarComPin(v2, '000000')).rejects.toThrow('PIN incorreto.')
    expect(await verificarPin(v2, '123456', mk)).toBe(true)

    const v3 = await reaplicarPin(v2, aberto.mk, '123456')
    expect(v3[0]).toBe(VERSAO_ENCRIPTADA)
    expect(precisaMigrar(v3)).toBe(false)
    const reaberto = await desencriptarComPin(v3, '123456')
    expect(new TextDecoder().decode(reaberto.dbBytes)).toBe('conteúdo sensível')
    // A chave de recuperação continua a funcionar depois da migração.
    const recuperado = await desencriptarComRecuperacao(v3, chaveRecuperacao)
    expect(new TextDecoder().decode(recuperado.dbBytes)).toBe('conteúdo sensível')
  })
})
