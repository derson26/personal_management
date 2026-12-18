import { describe, expect, it } from 'vitest'
import { escolherPlural } from '~/composables/useI18n'

describe('escolherPlural', () => {
  it('escolhe o singular só para 1 em português', () => {
    expect(escolherPlural('{n} gasto | {n} gastos', 'pt', { n: 1 })).toBe('{n} gasto')
    expect(escolherPlural('{n} gasto | {n} gastos', 'pt', { n: 2 })).toBe('{n} gastos')
    expect(escolherPlural('{n} gasto | {n} gastos', 'pt', { n: 0 })).toBe('{n} gastos')
  })
  it('em francês, 0 também é singular', () => {
    expect(escolherPlural('{n} dépense | {n} dépenses', 'fr', { n: 0 })).toBe('{n} dépense')
  })
  it('usa o primeiro parâmetro numérico quando não há n', () => {
    expect(escolherPlural('{contas} conta | {contas} contas', 'pt', { contas: 1 })).toBe('{contas} conta')
  })
  it('deixa as mensagens sem plural como estão', () => {
    expect(escolherPlural('Total', 'pt', { n: 1 })).toBe('Total')
  })
})
