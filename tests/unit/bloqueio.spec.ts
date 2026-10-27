import { beforeEach, describe, expect, it } from 'vitest'
import {
  registarBloqueio,
  bloqueado,
  marcarParAEscrever,
  executarComBloqueio,
} from '../../app/composables/useBloqueioEscrita'

describe('bloqueio de escrita', () => {
  beforeEach(() => {
    marcarParAEscrever(false)
    registarBloqueio(() => {}, async () => {})
  })

  it('bloqueado reflete o estado marcado para o par', () => {
    expect(bloqueado()).toBe(false)
    marcarParAEscrever(true)
    expect(bloqueado()).toBe(true)
    marcarParAEscrever(false)
    expect(bloqueado()).toBe(false)
  })

  it('executarComBloqueio bloqueia, escreve, sincroniza e desbloqueia', async () => {
    const ordem: string[] = []
    registarBloqueio(
      (msg) => ordem.push(String(msg.tipo)),
      async () => {
        ordem.push('sincronizar')
      },
    )

    await executarComBloqueio(async () => {
      ordem.push('escrever')
    })

    expect(ordem).toEqual(['bloqueio-escrita', 'escrever', 'sincronizar', 'desbloqueio-escrita'])
  })

  it('executarComBloqueio desbloqueia mesmo se a escrita falhar', async () => {
    const ordem: string[] = []
    registarBloqueio((msg) => ordem.push(String(msg.tipo)), async () => {})

    await expect(
      executarComBloqueio(async () => {
        throw new Error('falha')
      }),
    ).rejects.toThrow('falha')

    expect(ordem).toEqual(['bloqueio-escrita', 'desbloqueio-escrita'])
  })
})
