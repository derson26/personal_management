import { describe, expect, it } from 'vitest'
import { anoDoMes, anosDosMeses, mesNoAno, planoDaMoedaNoAno } from '../../app/utils/anos'
import type { Plano } from '../../app/types/dominio'

const plano = (mes_ano: string, estado: Plano['estado'], sigla = 'EUR'): Plano => ({
  id_plano: `${mes_ano}|${sigla}`,
  mes_ano,
  moeda: sigla,
  sigla_da_moeda: sigla,
  estado,
})

describe('filtro por ano', () => {
  it('tira o ano do mês e lista os anos do mais recente para o mais antigo', () => {
    expect(anoDoMes('11-2026')).toBe('2026')
    expect(anosDosMeses(['12-2025', '01-2027', '11-2025', '03-2026'])).toEqual(['2027', '2026', '2025'])
    expect(anosDosMeses([])).toEqual([])
  })

  it('sem ano escolhido todos os meses passam', () => {
    expect(mesNoAno('11-2026')).toBe(true)
    expect(mesNoAno('11-2026', '')).toBe(true)
    expect(mesNoAno('11-2026', '2026')).toBe(true)
    expect(mesNoAno('11-2026', '2025')).toBe(false)
  })

  it('escolhe o plano Ativo do ano ou, sem ele, o mais recente desse ano', () => {
    const planos = [
      plano('11-2025', 'Arquivado'),
      plano('12-2025', 'Anterior'),
      plano('01-2026', 'Ativo'),
      plano('02-2026', 'Ativo', 'USD'),
    ]
    expect(planoDaMoedaNoAno(planos, 'EUR', '')?.id_plano).toBe('01-2026|EUR')
    expect(planoDaMoedaNoAno(planos, 'EUR', '2025')?.id_plano).toBe('12-2025|EUR')
    expect(planoDaMoedaNoAno(planos, 'USD', '2026')?.id_plano).toBe('02-2026|USD')
    expect(planoDaMoedaNoAno(planos, 'USD', '2025')).toBeNull()
  })
})
