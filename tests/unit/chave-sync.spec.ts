import { describe, expect, it } from 'vitest'
import {
  cifrarTexto,
  decifrarTexto,
  ehChaveSyncValida,
  gerarChaveSyncHex,
  importarChaveSync,
} from '../../app/db/chave-sync'

describe('chave-sync (cifra ponta-a-ponta dos eventos)', () => {
  it('gera chaves hex de 64 caracteres e valida o formato', () => {
    expect(gerarChaveSyncHex()).toMatch(/^[0-9a-f]{64}$/)
    expect(ehChaveSyncValida(gerarChaveSyncHex())).toBe(true)
    expect(ehChaveSyncValida('abc')).toBe(false)
    expect(ehChaveSyncValida('g'.repeat(64))).toBe(false)
  })

  it('faz round-trip do payload com a chave de sincronização', async () => {
    const chave = await importarChaveSync(gerarChaveSyncHex())
    const original = JSON.stringify({ id_evento: 1, tipo: 'criar', recurso: 'contas' })
    const payload = await cifrarTexto(chave, original)
    expect(await decifrarTexto(chave, payload)).toBe(original)
  })

  it('gera um nonce diferente a cada encriptação (não determinístico)', async () => {
    const chave = await importarChaveSync(gerarChaveSyncHex())
    const a = await cifrarTexto(chave, 'x')
    const b = await cifrarTexto(chave, 'x')
    expect(a).not.toBe(b)
  })

  it('falha ao desencriptar com a chave errada (tag GCM)', async () => {
    const chave = await importarChaveSync(gerarChaveSyncHex())
    const outra = await importarChaveSync(gerarChaveSyncHex())
    const payload = await cifrarTexto(chave, 'segredo')
    await expect(decifrarTexto(outra, payload)).rejects.toThrow()
  })
})
