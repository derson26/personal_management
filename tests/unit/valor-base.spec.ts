import { describe, expect, it } from 'vitest'
import { agruparValorBase, type ContaValorBase } from '../../server/utils/valor-base'

function conta(parcial: Partial<ContaValorBase> & { id_conta: number }): ContaValorBase {
  return {
    nome: 'Conta',
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Poupança',
    subtipo_de_conta: 'Poupança Normal',
    valor: 0,
    valor_atual: 0,
    ...parcial,
  }
}

describe('agruparValorBase', () => {
  it('Poupança Normal contribui com o saldo', () => {
    const grupos = agruparValorBase([
      conta({ id_conta: 1, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', valor: 300000 }),
    ])
    expect(grupos[0].poupanca).toBe(300000)
    expect(grupos[0].investimento).toBe(0)
    expect(grupos[0].valor_base).toBe(300000)
  })

  it('conta de investimento contribui com saldo líquido + valor atual', () => {
    const grupos = agruparValorBase([
      conta({
        id_conta: 1,
        tipo_de_conta: 'Investimento',
        subtipo_de_conta: null,
        valor: 156000,
        valor_atual: 100000,
      }),
    ])
    expect(grupos[0].investimento).toBe(256000)
    expect(grupos[0].valor_base).toBe(256000)
  })

  it('Poupança Investimento contribui com saldo + valor atual', () => {
    const grupos = agruparValorBase([
      conta({
        id_conta: 1,
        tipo_de_conta: 'Poupança',
        subtipo_de_conta: 'Poupança Investimento',
        valor: 10000,
        valor_atual: 20000,
      }),
    ])
    expect(grupos[0].investimento).toBe(30000)
  })

  it('agrupa por moeda', () => {
    const grupos = agruparValorBase([
      conta({ id_conta: 1, sigla_da_moeda: 'EUR', valor: 100000 }),
      conta({
        id_conta: 2,
        sigla_da_moeda: 'USD',
        moeda: 'Dólar dos Estados Unidos',
        valor: 50000,
      }),
    ])
    expect(grupos).toHaveLength(2)
    expect(grupos.find((g) => g.sigla_da_moeda === 'EUR')?.valor_base).toBe(100000)
    expect(grupos.find((g) => g.sigla_da_moeda === 'USD')?.valor_base).toBe(50000)
  })

  it('exclui contas com contribuição zero da lista', () => {
    const grupos = agruparValorBase([
      conta({
        id_conta: 1,
        tipo_de_conta: 'Poupança',
        subtipo_de_conta: 'Poupança Investimento',
        valor: 0,
        valor_atual: 0,
      }),
    ])
    expect(grupos[0].contas).toEqual([])
    expect(grupos[0].valor_base).toBe(0)
  })
})
