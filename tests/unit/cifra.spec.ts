import { describe, expect, it } from 'vitest'
import {
  derivarChave,
  desencriptar,
  encriptar,
  estaEncriptado,
  extrairSalt,
  gerarSalt,
  chavesIguais,
  ehPinValido,
} from '../../app/db/cifra'

describe('cifra (PBKDF2 + AES-GCM)', () => {
  it('faz round-trip encriptar/desencriptar', async () => {
    const salt = gerarSalt()
    const chave = await derivarChave('segredo123', salt)

    const dados = new TextEncoder().encode('conteúdo sensível')
    const blob = await encriptar(dados, chave, salt)

    expect(estaEncriptado(blob)).toBe(true)
    expect(extrairSalt(blob)).toEqual(salt)

    const decifrado = await desencriptar(blob, chave)
    expect(new TextDecoder().decode(decifrado)).toBe('conteúdo sensível')
  })

  it('falha ao desencriptar com a password errada', async () => {
    const salt = gerarSalt()
    const chave = await derivarChave('correta', salt)
    const chaveErrada = await derivarChave('errada', salt)

    const blob = await encriptar(new TextEncoder().encode('x'), chave, salt)

    await expect(desencriptar(blob, chaveErrada)).rejects.toThrow('Password incorreta.')
  })

  it('chaves derivadas da mesma password+salt são iguais', async () => {
    const salt = gerarSalt()
    const a = await derivarChave('abc', salt)
    const b = await derivarChave('abc', salt)
    expect(await chavesIguais(a, b)).toBe(true)

    const c = await derivarChave('outra', salt)
    expect(await chavesIguais(a, c)).toBe(false)
  })

  it('deteta ficheiro encriptado pela marca de versão', () => {
    expect(estaEncriptado(new Uint8Array([1, ...new Uint8Array(40)]))).toBe(true)
    expect(estaEncriptado(new TextEncoder().encode('SQLite format 3\0'))).toBe(false)
  })

  it('valida PIN de 6 algarismos', () => {
    expect(ehPinValido('123456')).toBe(true)
    expect(ehPinValido('000000')).toBe(true)
    expect(ehPinValido('12345')).toBe(false) // 5 algarismos
    expect(ehPinValido('1234567')).toBe(false) // 7 algarismos
    expect(ehPinValido('12a456')).toBe(false) // tem letra
    expect(ehPinValido('')).toBe(false)
  })
})
