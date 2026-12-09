import { expect, test } from './ajudantes'

for (const largura of [320, 420, 1280]) {
  test(`contas a ${largura}px: saldo grande não tapa o IBAN e os valores não partem a meio`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 1200 })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.evaluate(async () => {
      const db = window.__db!
      const base = { moeda: 'Euro', sigla_da_moeda: 'EUR', iban_id: 'PT50003500001234567890123' }
      const ordem = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', valor: 12345678901234, nome: 'Conta Principal do Banco' })
      await db.criar('contas', {
        ...base,
        tipo_de_conta: 'Poupança',
        subtipo_de_conta: 'Poupança Normal',
        id_conta_mae: ordem.id_conta,
        valor: 98765432100,
        nome: 'Poupança',
      })
    })
    await page.goto('/contas')
    await expect(page.getByTestId('conta')).toHaveCount(2)

    const problemas = await page.evaluate(() => {
      const erros: string[] = []
      const cruzam = (a: DOMRect, b: DOMRect) =>
        a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
      for (const conta of document.querySelectorAll<HTMLElement>('[data-testid="conta"]')) {
        const valor = conta.querySelector('.item__valor')!.getBoundingClientRect()
        for (const texto of conta.querySelectorAll('.item__principal > span, .item__principal small')) {
          if (cruzam(texto.getBoundingClientRect(), valor)) erros.push(`sobreposição: ${texto.textContent?.trim()}`)
        }
        if (conta.scrollWidth > conta.clientWidth + 1) erros.push('cartão da conta com scroll horizontal')
      }
      // Painel (como a Análise de Contas): a página não desliza na horizontal e os
      // valores do resumo por categoria ficam numa só linha.
      if (document.documentElement.scrollWidth > window.innerWidth + 1) erros.push('página com scroll horizontal')
      for (const valor of document.querySelectorAll<HTMLElement>('[data-testid="contas-resumo"] td.tabela__num')) {
        if (valor.getClientRects().length !== 1) erros.push(`valor partido: ${valor.textContent}`)
      }
      return erros
    })
    expect(problemas).toEqual([])
  })
}
