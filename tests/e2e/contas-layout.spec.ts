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
      // Valores do resumo: uma só linha e dentro do cartão.
      for (const valor of document.querySelectorAll<HTMLElement>('.grelha--categorias .indicador__valor, .resumo-total__valor')) {
        if (valor.getClientRects().length !== 1 || valor.getBoundingClientRect().height > 40) {
          erros.push(`valor partido: ${valor.textContent}`)
        }
        const cartao = valor.closest('.cartao')!.getBoundingClientRect()
        if (valor.getBoundingClientRect().right > cartao.right) erros.push(`fora do cartão: ${valor.textContent}`)
      }
      return erros
    })
    expect(problemas).toEqual([])
  })
}
