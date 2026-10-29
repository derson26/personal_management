import { afterEach, describe, expect, it } from 'vitest'
import { LINGUAS, MAPA_ERROS, mensagens } from '~/i18n'
import { definirLingua, traduzir } from '~/composables/useI18n'

afterEach(() => definirLingua('pt'))

describe('tradução de erros (MAPA_ERROS)', () => {
  it('traduz mensagens conhecidas nas 4 línguas', () => {
    const casos: Array<[string, string, string, string, string]> = [
      ['Saldo insuficiente', 'Saldo insuficiente', 'Insufficient balance', 'Solde insuffisant', 'Unzureichender Saldo'],
      ['PIN incorreto.', 'PIN incorreto.', 'Incorrect PIN.', 'Code incorrect.', 'Falsche PIN.'],
      ['Conta não encontrada', 'Conta não encontrada', 'Account not found', 'Compte introuvable', 'Konto nicht gefunden'],
      ['Já existe um desafio nesta moeda.', 'Já existe um desafio nesta moeda.', 'A challenge already exists for this currency.', 'Un défi existe déjà pour cette devise.', 'Für diese Währung existiert bereits eine Herausforderung.'],
    ]

    for (const [mensagem, pt, en, fr, de] of casos) {
      const chave = MAPA_ERROS[mensagem]
      expect(chave, `falta mapear "${mensagem}"`).toBeTruthy()

      definirLingua('pt')
      expect(traduzir(chave)).toBe(pt)
      definirLingua('en')
      expect(traduzir(chave)).toBe(en)
      definirLingua('fr')
      expect(traduzir(chave)).toBe(fr)
      definirLingua('de')
      expect(traduzir(chave)).toBe(de)
    }
  })

  it('todas as chaves mapeadas existem nas 4 línguas', () => {
    for (const chave of Object.values(MAPA_ERROS)) {
      for (const { codigo } of LINGUAS) {
        expect(mensagens[codigo][chave], `falta "${chave}" em ${codigo}`).toBeTruthy()
      }
    }
  })

  it('erros.inesperado traduz nas 4 línguas', () => {
    definirLingua('en')
    expect(traduzir('erros.inesperado')).toBe('An unexpected error occurred.')
    definirLingua('fr')
    expect(traduzir('erros.inesperado')).toBe('Une erreur inattendue est survenue.')
  })
})
