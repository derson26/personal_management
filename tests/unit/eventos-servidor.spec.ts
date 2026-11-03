import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import { criarArmazenamentoEventos } from '../../server/utils/eventos'
import { LIMITES_SYNC, paginar, validarEventos } from '../../server/utils/limites-sync'

const dirs: string[] = []

function criarDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'eventos-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('armazenamento de eventos do servidor (append-only)', () => {
  it('atribui seq monotónico e dedup por id_evento', () => {
    const arm = criarArmazenamentoEventos(criarDir())

    const r1 = arm.guardar('SALA1', [
      { id_evento: 10, payload: 'a' },
      { id_evento: 20, payload: 'b' },
    ])
    expect(r1.map((e) => e.seq)).toEqual([1, 2])

    // Reenviar os mesmos eventos não duplica nem muda o seq.
    const r2 = arm.guardar('SALA1', [{ id_evento: 10, payload: 'a' }])
    expect(r2).toHaveLength(2)
    expect(r2[0]).toMatchObject({ id_evento: 10, seq: 1 })

    // Eventos novos continuam a sequência.
    const r3 = arm.guardar('SALA1', [{ id_evento: 30, payload: 'c' }])
    expect(r3.map((e) => e.seq)).toEqual([1, 2, 3])
  })

  it('isola as salas', () => {
    const arm = criarArmazenamentoEventos(criarDir())
    arm.guardar('SALA1', [{ id_evento: 1, payload: 'x' }])
    arm.guardar('SALA2', [{ id_evento: 1, payload: 'y' }])

    expect(arm.listar('SALA1')).toHaveLength(1)
    expect(arm.listar('SALA2')).toHaveLength(1)
  })

  it('persiste em NDJSON e recarrega numa nova instância', () => {
    const dir = criarDir()
    const arm1 = criarArmazenamentoEventos(dir)
    arm1.guardar('SALA1', [
      { id_evento: 10, payload: 'a' },
      { id_evento: 20, payload: 'b' },
    ])

    // Uma nova instância (simula reinício do processo) lê o ficheiro.
    const arm2 = criarArmazenamentoEventos(dir)
    const eventos = arm2.listar('SALA1')
    expect(eventos.map((e) => e.id_evento)).toEqual([10, 20])
    expect(eventos.map((e) => e.seq)).toEqual([1, 2])

    // E continua a atribuir seq a partir do último guardado.
    const r = arm2.guardar('SALA1', [{ id_evento: 30, payload: 'c' }])
    expect(r.map((e) => e.seq)).toEqual([1, 2, 3])
  })

  it('migra o formato antigo (eventos.json) para NDJSON', () => {
    const dir = criarDir()
    writeFileSync(
      join(dir, 'eventos.json'),
      JSON.stringify({
        SALA1: [
          { id_evento: 10, seq: 1, payload: 'a' },
          { id_evento: 20, seq: 2, payload: 'b' },
        ],
      }),
    )

    const arm = criarArmazenamentoEventos(dir)
    expect(arm.listar('SALA1').map((e) => e.id_evento)).toEqual([10, 20])

    // O ficheiro NDJSON passou a existir.
    expect(existsSync(join(dir, 'eventos.ndjson'))).toBe(true)
  })

  it('anexa apenas as linhas novas (não reescreve o ficheiro)', () => {
    const dir = criarDir()
    const arm = criarArmazenamentoEventos(dir)
    arm.guardar('SALA1', [{ id_evento: 1, payload: 'a' }])

    const ficheiro = join(dir, 'eventos.ndjson')
    const antes = readFileSync(ficheiro, 'utf-8')

    arm.guardar('SALA1', [{ id_evento: 2, payload: 'b' }])
    const depois = readFileSync(ficheiro, 'utf-8')

    // A linha antiga mantém-se e a nova foi acrescentada no fim.
    expect(depois.startsWith(antes.trimEnd())).toBe(true)
    expect(depois.split('\n').filter(Boolean)).toHaveLength(2)
  })

  it('gera um epoch estável por diretório e novo quando o diretório é novo', () => {
    const dir = criarDir()
    const a1 = criarArmazenamentoEventos(dir)
    const a2 = criarArmazenamentoEventos(dir)
    // Mesmo diretório -> mesmo epoch (o servidor não "reiniciou").
    expect(a1.epoch).toBeTruthy()
    expect(a2.epoch).toBe(a1.epoch)

    // Diretório novo (disco perdido) -> epoch diferente (sinaliza reenvio total).
    const outra = criarDir()
    const b = criarArmazenamentoEventos(outra)
    expect(b.epoch).not.toBe(a1.epoch)
  })
})

describe('limites da sincronização', () => {
  it('recusa um lote que passe a quota da sala, sem guardar nada', () => {
    const arm = criarArmazenamentoEventos(criarDir(), { eventos: 3, bytes: 1000 })
    arm.guardar('S', [
      { id_evento: 1, payload: 'a' },
      { id_evento: 2, payload: 'b' },
    ])
    expect(() =>
      arm.guardar('S', [
        { id_evento: 3, payload: 'c' },
        { id_evento: 4, payload: 'd' },
      ]),
    ).toThrow(/limite/)
    expect(arm.listar('S')).toHaveLength(2)
    // Reenviar eventos já guardados não conta para a quota.
    expect(arm.guardar('S', [{ id_evento: 1, payload: 'a' }, { id_evento: 3, payload: 'c' }])).toHaveLength(3)
  })

  it('aplica a quota de bytes e conta os eventos já gravados após reiniciar', () => {
    const dir = criarDir()
    criarArmazenamentoEventos(dir).guardar('S', [{ id_evento: 1, payload: 'x'.repeat(60) }])
    const arm = criarArmazenamentoEventos(dir, { eventos: 100, bytes: 100 })
    expect(() => arm.guardar('S', [{ id_evento: 2, payload: 'y'.repeat(50) }])).toThrow(/limite/)
    expect(() => arm.guardar('OUTRA', [{ id_evento: 2, payload: 'y'.repeat(50) }])).not.toThrow()
  })

  it('valida os eventos do pedido', () => {
    expect(validarEventos(undefined)).toEqual([])
    expect(validarEventos([{ id_evento: 1, payload: 'QUJD', extra: 1 }])).toEqual([{ id_evento: 1, payload: 'QUJD' }])
    expect(() => validarEventos('x')).toThrow()
    expect(() => validarEventos([{ id_evento: -1, payload: 'QUJD' }])).toThrow()
    expect(() => validarEventos([{ id_evento: 1.5, payload: 'QUJD' }])).toThrow()
    expect(() => validarEventos([{ id_evento: 1, payload: '<script>' }])).toThrow()
    expect(() => validarEventos([{ id_evento: 1, payload: 'A'.repeat(LIMITES_SYNC.bytesPayload + 4) }])).toThrow(
      /grande/,
    )
    const muitos = Array.from({ length: LIMITES_SYNC.eventosPorPedido + 1 }, (_, i) => ({ id_evento: i + 1, payload: 'QQ==' }))
    expect(() => validarEventos(muitos)).toThrow(/Demasiados/)
  })

  it('pagina a resposta e indica onde continuar', () => {
    const todos = Array.from({ length: 5 }, (_, i) => ({ id_evento: 100 + i, seq: i + 1, payload: 'p' }))
    const p1 = paginar(todos, 0, 2)
    expect(p1.eventos.map((e) => e.seq)).toEqual([1, 2])
    expect(p1).toMatchObject({ versao: 2, mais: true })
    const p3 = paginar(todos, 4, 2)
    expect(p3.eventos.map((e) => e.seq)).toEqual([5])
    expect(p3).toMatchObject({ versao: 5, mais: false })
    expect(paginar([], 7, 2)).toMatchObject({ eventos: [], versao: 7, mais: false })
  })
})
