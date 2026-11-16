import { describe, expect, it } from 'vitest'
import {
  euroDeCentimos,
  formatarData,
  formatarDataHoraUtc,
  formatarDiaMesAno,
  formatarDinheiro,
  formatarDuracao,
  formatarNumero,
  formatarPercentagem,
  indiceMesAno,
  inputParaMesAno,
  mesesEntre,
  mesAnoParaInput,
  nomeDoMes,
  paraCentimos,
  percentagemDeDecimal,
  proximoMesAno,
  simboloDeMoeda,
  somarAnos,
} from '../../app/utils/formato'

describe('formatarDinheiro', () => {
  it('formata cêntimos em euros', () => {
    expect(formatarDinheiro(1050)).toContain('10,50')
    expect(formatarDinheiro(1050)).toContain('€')
  })

  it('trata null/undefined como zero', () => {
    expect(formatarDinheiro(null)).toContain('0,00')
    expect(formatarDinheiro(undefined)).toContain('0,00')
  })

  it('formata noutras moedas', () => {
    expect(formatarDinheiro(1234, 'USD')).toContain('US$')
  })

  it('faz fallback para sigla desconhecida', () => {
    expect(formatarDinheiro(100, 'ZZZ')).toContain('1,00')
    expect(formatarDinheiro(100, 'ZZZ')).toContain('ZZZ')
  })
})

describe('paraCentimos', () => {
  it('aceita "1234,56" (vírgula decimal)', () => expect(paraCentimos('1234,56')).toBe(123456))
  it('aceita "1234.56" (ponto decimal)', () => expect(paraCentimos('1234.56')).toBe(123456))
  it('aceita número', () => expect(paraCentimos(1234.56)).toBe(123456))
  it('aceita "10 €"', () => expect(paraCentimos('10 €')).toBe(1000))
  it('vazio/null -> 0', () => {
    expect(paraCentimos(null)).toBe(0)
    expect(paraCentimos('')).toBe(0)
  })
})

describe('euroDeCentimos', () => {
  it('converte cêntimos para euros', () => {
    expect(euroDeCentimos(1050)).toBe(10.5)
    expect(euroDeCentimos(null)).toBe(0)
  })
})

describe('percentagemDeDecimal', () => {
  it('converte decimal para %', () => {
    expect(percentagemDeDecimal(0.1)).toBe(10)
    expect(percentagemDeDecimal(null)).toBe(0)
  })
})

describe('formatarPercentagem', () => {
  it('formata decimal como %', () => {
    expect(formatarPercentagem(0.1)).toBe('10%')
  })
})

describe('nomeDoMes', () => {
  it('"10-2026" -> "Outubro 2026"', () => expect(nomeDoMes('10-2026')).toBe('Outubro 2026'))
  it('null -> "—"', () => expect(nomeDoMes(null)).toBe('—'))
})

describe('formatarData', () => {
  it('"2026-10-24" -> "24/10/2026"', () => expect(formatarData('2026-10-24')).toBe('24/10/2026'))
  it('null -> "—"', () => expect(formatarData(null)).toBe('—'))
})

describe('mesAnoParaInput / inputParaMesAno', () => {
  it('converte "10-2026" para "2026-10"', () => expect(mesAnoParaInput('10-2026')).toBe('2026-10'))
  it('converte "2026-10" para "10-2026"', () => expect(inputParaMesAno('2026-10')).toBe('10-2026'))
})

describe('indiceMesAno', () => {
  it('calcula o índice (ano*12 + mês-1)', () => {
    expect(indiceMesAno('10-2026')).toBe(2026 * 12 + 9)
  })
})

describe('proximoMesAno', () => {
  it('"12-2026" -> "01-2027"', () => expect(proximoMesAno('12-2026')).toBe('01-2027'))
  it('"06-2026" -> "07-2026"', () => expect(proximoMesAno('06-2026')).toBe('07-2026'))
})

describe('mesesEntre', () => {
  it('calcula a diferença em meses', () => {
    expect(mesesEntre(1, 2026, 4, 2026)).toBe(3)
    expect(mesesEntre(10, 2026, 2, 2027)).toBe(4)
  })
})

describe('simboloDeMoeda', () => {
  it('devolve o símbolo', () => {
    expect(simboloDeMoeda('EUR')).toBe('€')
    expect(simboloDeMoeda('USD')).toBe('$')
    expect(simboloDeMoeda('GBP')).toBe('£')
  })
  it('faz fallback para a sigla', () => {
    expect(simboloDeMoeda('ZZZ')).toBe('ZZZ')
  })
})

describe('formatarNumero', () => {
  it('formata com locale pt-PT', () => {
    expect(formatarNumero(6.5)).toBe('6,5')
  })
})

describe('formatarDuracao', () => {
  it('anos e meses', () => {
    expect(formatarDuracao(12)).toBe('1 ano')
    expect(formatarDuracao(24)).toBe('2 anos')
    expect(formatarDuracao(13)).toBe('1 ano e 1 mês')
    expect(formatarDuracao(5)).toBe('5 meses')
  })
  it('0 -> "—"', () => {
    expect(formatarDuracao(0)).toBe('—')
  })
})

describe('somarAnos / formatarDiaMesAno', () => {
  it('soma anos a uma data (29 de fevereiro passa a 28)', () => {
    expect(somarAnos('2026-10-30', 1)).toBe('2027-10-30')
    expect(somarAnos('2026-10-30', 2)).toBe('2028-10-30')
    expect(somarAnos('2028-02-29', 1)).toBe('2029-02-28')
    expect(somarAnos('', 1)).toBe('')
  })

  it('formata "30 Out 2027" na língua da app', () => {
    expect(formatarDiaMesAno('2027-10-30', 'en')).toBe('30 Oct 2027')
    expect(formatarDiaMesAno('2027-10-30', 'pt')).toBe('30 Out 2027')
    expect(formatarDiaMesAno('2027-10-05', 'de')).toBe('5 Okt 2027')
  })
})

describe('formatarDataHoraUtc', () => {
  it('converte o datetime UTC do SQLite para a hora local', () => {
    const esperado = new Date(Date.UTC(2026, 10, 16, 14, 32, 5))
    const d = (n: number) => String(n).padStart(2, '0')
    expect(formatarDataHoraUtc('2026-11-16 14:32:05')).toBe(
      `${d(esperado.getDate())}/${d(esperado.getMonth() + 1)}/${esperado.getFullYear()} ${d(esperado.getHours())}:${d(esperado.getMinutes())}`,
    )
  })
  it('sem valor -> "—"', () => expect(formatarDataHoraUtc(null)).toBe('—'))
  it('valor inválido fica como está', () => expect(formatarDataHoraUtc('ontem')).toBe('ontem'))
})
