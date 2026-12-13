import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aoMudarProgresso,
  comProgresso,
  concluirProgresso,
  definirProgresso,
  faseProgresso,
  iniciarProgresso,
  obterProgresso,
} from '../../app/utils/progresso'

describe('progresso global (anel com a percentagem)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    concluirProgresso()
    vi.useRealTimers()
  })

  it('começa no valor dado e nunca desce enquanto está ativo', () => {
    iniciarProgresso(null, 5)
    expect(obterProgresso()).toMatchObject({ ativo: true, valor: 5 })
    definirProgresso(40)
    definirProgresso(20)
    expect(obterProgresso().valor).toBe(40)
    definirProgresso(150)
    expect(obterProgresso().valor).toBe(100)
  })

  it('numa fase avança sozinho sem chegar ao fim e usa a fração real', () => {
    iniciarProgresso()
    const fracao = faseProgresso(10, 50)
    vi.advanceTimersByTime(60_000)
    const v = obterProgresso().valor
    expect(v).toBeGreaterThan(40)
    expect(v).toBeLessThan(50)
    fracao(1)
    expect(obterProgresso().valor).toBe(50)
  })

  it('concluir mostra 100% e desativa; os ouvintes recebem as mudanças', () => {
    const valores: number[] = []
    const parar = aoMudarProgresso((e) => valores.push(e.valor))
    iniciarProgresso(null, 5)
    concluirProgresso()
    parar()
    expect(valores).toContain(100)
    expect(obterProgresso().ativo).toBe(false)
  })

  it('sem carregamento ativo, definir não faz nada', () => {
    definirProgresso(70)
    expect(obterProgresso()).toMatchObject({ ativo: false })
  })

  it('comProgresso ativa durante a tarefa e junta-se a um carregamento já ativo', async () => {
    const durante = await comProgresso(null, async () => obterProgresso().ativo)
    expect(durante).toBe(true)
    expect(obterProgresso().ativo).toBe(false)

    iniciarProgresso(null, 30)
    await comProgresso(null, async () => {})
    expect(obterProgresso()).toMatchObject({ ativo: true, valor: 30 })
  })
})
