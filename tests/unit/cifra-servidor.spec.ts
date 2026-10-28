import { describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { encriptarBlob, desencriptarBlob, ehEncriptado } from '../../server/utils/cifra-servidor'

describe('cifra-servidor (encriptação em repouso)', () => {
  const chave = randomBytes(32)

  it('encripta e desencripta (round-trip)', () => {
    const original = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    const cifrado = encriptarBlob(original, chave)
    expect(ehEncriptado(cifrado)).toBe(true)
    expect(cifrado.length).toBeGreaterThan(original.length)
    expect([...desencriptarBlob(cifrado, chave)]).toEqual([...original])
  })

  it('devolve o original se não estiver cifrado (retrocompatibilidade)', () => {
    const cru = Buffer.from([1, 2, 3, 4, 5])
    expect([...desencriptarBlob(cru, chave)]).toEqual([1, 2, 3, 4, 5])
  })

  it('falha ao desencriptar com a chave errada (tag GCM)', () => {
    const cifrado = encriptarBlob(new Uint8Array([1, 2, 3]), chave)
    const outraChave = randomBytes(32)
    expect(() => desencriptarBlob(cifrado, outraChave)).toThrow()
  })

  it('gera um nonce diferente a cada encriptação (não determinístico)', () => {
    const bytes = new Uint8Array([1, 2, 3])
    const a = encriptarBlob(bytes, chave)
    const b = encriptarBlob(bytes, chave)
    expect(a.equals(b)).toBe(false)
  })
})
