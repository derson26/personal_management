import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { LembreteGasto, LembreteRendimento } from '../../app/types/dominio'
import { contarLembretes, diasAte, filtrarLembretes, ordenarLembretes, proximoLembrete, quandoLembrete, temFiltrosLembretes } from '../../app/utils/lembretes'
import { gerarPdfLembretes } from '../../app/utils/pdf-lembretes'

function lembrete(campos: Partial<LembreteGasto>): LembreteGasto {
  return {
    id_lembrete: 1,
    mes_ano: '12-2026',
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_gasto: 'Necessidade',
    subtipo: 'Habitação',
    valor: 65000,
    descricao: 'Renda',
    data: '2026-12-08',
    ...campos,
  }
}

describe('lembretes: datas e PDF', () => {
  const hoje = '2026-12-17'

  it('diz quanto falta para cada lembrete', () => {
    expect(diasAte('2026-12-20', hoje)).toBe(3)
    expect(quandoLembrete('2026-12-17', hoje)).toEqual({ texto: 'Hoje', estado: 'hoje' })
    expect(quandoLembrete('2026-12-18', hoje).texto).toBe('Amanhã')
    expect(quandoLembrete('2026-12-20', hoje)).toEqual({ texto: 'Faltam 3 dias', estado: 'breve' })
    expect(quandoLembrete('2026-12-31', hoje).estado).toBe('futuro')
    expect(quandoLembrete('2026-12-16', hoje).texto).toBe('Ontem')
    expect(quandoLembrete('2026-12-08', hoje)).toEqual({ texto: 'Há 9 dias', estado: 'passou' })
  })

  it('ordena pela data e encontra o próximo', () => {
    const lista = [
      lembrete({ id_lembrete: 1, data: '2026-12-31', descricao: 'Ginásio' }),
      lembrete({ id_lembrete: 2, data: '2026-12-08', descricao: 'Renda' }),
      lembrete({ id_lembrete: 3, data: '2026-12-20', descricao: 'Internet' }),
    ]
    expect(ordenarLembretes(lista).map((l) => l.descricao)).toEqual(['Renda', 'Internet', 'Ginásio'])
    expect(proximoLembrete(lista, hoje)?.descricao).toBe('Internet')
    expect(proximoLembrete(lista, '2027-01-01')).toBeNull()
  })

  it('conta os que já passaram e os por vir (hoje é por vir)', () => {
    const lista = ['2026-12-01', '2026-12-16', '2026-12-17', '2026-12-18', '2027-01-02'].map((data) => ({ data }) as LembreteGasto)
    expect(contarLembretes(lista, hoje)).toEqual({ passados: 2, porVir: 3 })
    expect(contarLembretes([], hoje)).toEqual({ passados: 0, porVir: 0 })
  })

  it('filtra por pesquisa, tipo, subtipo e quando', () => {
    const lista = [
      lembrete({ id_lembrete: 1, data: '2026-12-08', descricao: 'Renda', subtipo: 'Habitação' }),
      lembrete({ id_lembrete: 2, data: '2026-12-20', descricao: 'Ginásio', tipo_de_gasto: 'Lazer', subtipo: 'Pessoais' }),
      lembrete({ id_lembrete: 3, data: '2026-12-28', descricao: 'Internet e telemóvel', subtipo: 'Serviços' }),
    ]
    const ids = (f: Parameters<typeof filtrarLembretes>[1]) => filtrarLembretes(lista, f, hoje).map((l) => l.id_lembrete)
    expect(ids({})).toEqual([1, 2, 3])
    expect(ids({ pesquisa: 'GINASIO' })).toEqual([2])
    expect(ids({ pesquisa: 'habitacao' })).toEqual([1])
    expect(ids({ tipo: 'Necessidade' })).toEqual([1, 3])
    expect(ids({ subtipo: 'Serviços' })).toEqual([3])
    expect(ids({ quando: 'porVir' })).toEqual([2, 3])
    expect(ids({ quando: 'passados' })).toEqual([1])
    expect(ids({ tipo: 'Necessidade', quando: 'porVir' })).toEqual([3])
    expect(temFiltrosLembretes({ pesquisa: '  ' })).toBe(false)
    expect(temFiltrosLembretes({ quando: 'passados' })).toBe(true)
  })

  it('gera um PDF válido, com e sem lembretes', async () => {
    const bytes = await gerarPdfLembretes({
      plano: 'Dezembro 2026 (EUR)',
      sigla: 'EUR',
      lembretes: [lembrete({}), lembrete({ id_lembrete: 2, tipo_de_gasto: 'Lazer', descricao: 'Ginásio', data: '2026-12-31' })],
      hoje,
    })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getTitle()).toBe('Lembretes de gastos')
    const vazio = await gerarPdfLembretes({ plano: 'Dezembro 2026 (EUR)', sigla: 'EUR', lembretes: [] })
    expect((await PDFDocument.load(vazio)).getPageCount()).toBe(1)
  })

  it('rendimentos: filtra pelo tipo e pela categoria e gera o PDF', async () => {
    const base = { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR', valor: 150000, data: '2026-12-30' }
    const lista: LembreteRendimento[] = [
      { ...base, id_lembrete: 1, tipo_de_rendimento: 'Salario', categoria: null, descricao: 'Empresa' },
      { ...base, id_lembrete: 2, tipo_de_rendimento: 'Por Categoria', categoria: 'Lazer', descricao: 'Prenda', data: '2026-12-01' },
    ]
    const ids = (f: Parameters<typeof filtrarLembretes>[1]) => filtrarLembretes(lista, f, hoje).map((l) => l.id_lembrete)
    expect(ids({ tipo: 'Salario' })).toEqual([1])
    expect(ids({ pesquisa: 'salário' })).toEqual([1])
    expect(ids({ pesquisa: 'lazer' })).toEqual([2])
    expect(ids({ quando: 'passados' })).toEqual([2])
    const doc = await PDFDocument.load(
      await gerarPdfLembretes({ seccao: 'rendimentos', plano: 'Dezembro 2026 (EUR)', sigla: 'EUR', lembretes: lista, hoje }),
    )
    expect(doc.getTitle()).toBe('Lembretes de rendimentos')
  })
})
