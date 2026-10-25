import { describe, expect, it } from 'vitest'
import type { Conta } from '../../app/types/dominio'
import { gerarRelatorio } from '../../app/utils/relatorio'

function conta(campos: Partial<Conta> = {}): Conta {
  return {
    id_conta: 1,
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    subtipo_de_conta: null,
    iban_id: 'PT50',
    valor: 100000,
    valor_investido: 0,
    valor_atual: 0,
    nome: 'Conta',
    id_conta_mae: null,
    ...campos,
  }
}

describe('relatório PDF (gerarRelatorio)', () => {
  it('gera um PDF válido com contas', async () => {
    const bytes = await gerarRelatorio([
      conta({ id_conta: 1, nome: 'Ordem' }),
      conta({ id_conta: 2, tipo_de_conta: 'Investimento', nome: 'Corretora', valor_atual: 50000 }),
    ])

    const assinatura = String.fromCharCode(...bytes.slice(0, 5))
    expect(assinatura).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(1000)
  })

  it('gera um PDF válido mesmo sem contas', async () => {
    const bytes = await gerarRelatorio([])
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
  })
})
