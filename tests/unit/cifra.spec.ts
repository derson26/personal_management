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
  reaplicarPin,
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
