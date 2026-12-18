import { afterEach, describe, expect, it, vi } from 'vitest'
import { ehErroDeLigacao, executorSobrePool, type PoolPg } from '../../server/lib/bd'
import { comErroHttp, ERRO_SERVIDOR } from '../../server/utils/sessao'
import { ErroRecurso } from '../../app/db/repositorio'
import { erroDaApi } from '../../app/db/cliente'
import { mensagemDeErro } from '../../app/composables/useRecursos'
import { definirLingua } from '../../app/composables/useI18n'

afterEach(() => {
  definirLingua('pt')
  vi.restoreAllMocks()
})

const ligacaoCaiu = () => Object.assign(new Error('Connection terminated unexpectedly'), {})

/** Pool falso: `falhas` diz quantas vezes cada passo falha antes de funcionar. */
function poolFalso(falhas: { query?: number; begin?: number; commit?: number } = {}) {
  const contagem = { query: 0, begin: 0, commit: 0, rollback: 0, ligacoes: 0, destruidas: 0 }
  const restantes = { query: 0, begin: 0, commit: 0, ...falhas }
  const pool: PoolPg = {
    async query() {
      contagem.query++
      if (restantes.query-- > 0) throw ligacaoCaiu()
      return { rows: [{ ok: 1 }] }
    },
    async connect() {
      contagem.ligacoes++
      return {
        async query(sql: string) {
          if (sql === 'BEGIN') {
            contagem.begin++
            if (restantes.begin-- > 0) throw ligacaoCaiu()
          }
          if (sql === 'COMMIT') {
            contagem.commit++
            if (restantes.commit-- > 0) throw ligacaoCaiu()
          }
          if (sql === 'ROLLBACK') contagem.rollback++
          return { rows: [{ ok: 1 }] }
        },
        release(destruir?: boolean | Error) {
          if (destruir) contagem.destruidas++
        },
      }
    },
  }
  return { pool, contagem }
}

describe('ligação ao Postgres', () => {
  it('reconhece os erros de ligação (e só esses)', () => {
    expect(ehErroDeLigacao(new Error('Connection terminated unexpectedly'))).toBe(true)
    expect(ehErroDeLigacao(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe(true)
    expect(ehErroDeLigacao(Object.assign(new Error('x'), { code: '57P01' }))).toBe(true)
    expect(ehErroDeLigacao(new Error('duplicate key value violates unique constraint'))).toBe(false)
    expect(ehErroDeLigacao(null)).toBe(false)
  })

  it('repete uma consulta quando a ligação caiu', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { pool, contagem } = poolFalso({ query: 1 })
    const res = await executorSobrePool(pool).consulta('SELECT 1')
    expect(res.rows).toEqual([{ ok: 1 }])
    expect(contagem.query).toBe(2)
  })

  it('desiste depois da segunda falha', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { pool, contagem } = poolFalso({ query: 5 })
    await expect(executorSobrePool(pool).consulta('SELECT 1')).rejects.toThrow('Connection terminated')
    expect(contagem.query).toBe(2)
  })

  it('repete a transação que falhou antes do COMMIT, com uma ligação nova', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { pool, contagem } = poolFalso({ begin: 1 })
    const fn = vi.fn(async () => 'feito')
    await expect(executorSobrePool(pool).transacao(fn)).resolves.toBe('feito')
    expect(contagem.ligacoes).toBe(2)
    expect(contagem.destruidas).toBe(1) // a ligação estragada não volta ao pool
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('não repete a transação se a ligação caiu no COMMIT (pode ter ficado gravada)', async () => {
    const { pool, contagem } = poolFalso({ commit: 1 })
    await expect(executorSobrePool(pool).transacao(async () => 'x')).rejects.toThrow('Connection terminated')
    expect(contagem.ligacoes).toBe(1)
  })

  it('erros que não são de ligação fazem ROLLBACK e não se repetem', async () => {
    const { pool, contagem } = poolFalso()
    await expect(
      executorSobrePool(pool).transacao(async () => {
        throw new Error('regra')
      }),
    ).rejects.toThrow('regra')
    expect(contagem.ligacoes).toBe(1)
    expect(contagem.rollback).toBe(1)
    expect(contagem.destruidas).toBe(0)
  })
})

describe('mensagens dos erros do servidor', () => {
  it('um erro inesperado do servidor chega com mensagem (500)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const erro = await comErroHttp(async () => {
      throw ligacaoCaiu()
    }).catch((e) => e)
    expect(erro.statusCode).toBe(500)
    expect(erro.data).toEqual({ mensagem: ERRO_SERVIDOR })
  })

  it('os erros das regras continuam a ir como estão (400)', async () => {
    const erro = await comErroHttp(async () => {
      throw new ErroRecurso('Saldo insuficiente', 400)
    }).catch((e) => e)
    expect(erro.statusCode).toBe(400)
    expect(erro.data).toEqual({ mensagem: 'Saldo insuficiente' })
  })

  it('no cliente, um 5xx sem mensagem (ex.: 502 do alojamento) mostra a do servidor, traduzida', () => {
    const fetchError = Object.assign(new Error('[POST] "/api/espacos/1/operacao": 502 '), {
      name: 'FetchError',
      statusCode: 502,
      statusMessage: '',
      data: '<html>Bad Gateway</html>',
    })
    const erro = erroDaApi(fetchError)
    expect(erro.message).toBe(ERRO_SERVIDOR)
    expect(mensagemDeErro(erro)).toBe('O servidor não conseguiu concluir o pedido. Tenta de novo dentro de momentos.')
    definirLingua('en')
    expect(mensagemDeErro(erro)).toBe("The server couldn't complete the request. Try again in a moment.")
  })

  it('um statusMessage vazio não esconde a mensagem seguinte', () => {
    expect(mensagemDeErro({ data: { statusMessage: '', message: 'Saldo insuficiente' } })).toBe('Saldo insuficiente')
    expect(mensagemDeErro({ statusMessage: '' })).toBe('Ocorreu um erro inesperado.')
  })
})
