import { describe, expect, it } from 'vitest'
import {
  gerarParChaves,
  exportarChavePublica,
  exportarChavePrivada,
  importarChavePublica,
  importarChavePrivada,
  cifrarChaveSync,
  decifrarChaveSync,
} from '../../app/db/chave-dispositivo'
import { gerarChaveSyncHex } from '../../app/db/chave-sync'

describe('chave-dispositivo (RSA-OAEP para partilha automática da chave)', () => {
  it('cifra a chave com a pública do par e decifra com a privada local', async () => {
    const par = await gerarParChaves()
    const publica = await importarChavePublica(await exportarChavePublica(par.publicKey))
    const privada = await importarChavePrivada(await exportarChavePrivada(par.privateKey))

    const chaveSync = gerarChaveSyncHex()
    const cifrado = await cifrarChaveSync(chaveSync, publica)
    expect(await decifrarChaveSync(cifrado, privada)).toBe(chaveSync)
  })

  it('falha ao decifrar com a chave privada errada (tag RSA-OAEP)', async () => {
    const parA = await gerarParChaves()
    const parB = await gerarParChaves()
    const publicaA = await importarChavePublica(await exportarChavePublica(parA.publicKey))
    const privadaB = await importarChavePrivada(await exportarChavePrivada(parB.privateKey))

    const cifrado = await cifrarChaveSync(gerarChaveSyncHex(), publicaA)
    await expect(decifrarChaveSync(cifrado, privadaB)).rejects.toThrow()
  })

  it('exporta/importa a chave pública sem perder a capacidade de cifrar', async () => {
    const par = await gerarParChaves()
    const publica = await importarChavePublica(await exportarChavePublica(par.publicKey))
    const cifrado = await cifrarChaveSync(gerarChaveSyncHex(), publica)
    expect(cifrado).toBeTruthy()
    expect(typeof cifrado).toBe('string')
  })
})
