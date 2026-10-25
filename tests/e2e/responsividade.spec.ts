import { expect, test } from '@playwright/test'

const PAGINAS = [
  '/',
  '/contas',
  '/planos',
  '/gastos',
  '/rendimentos',
  '/desafios',
  '/desafios/simular',
  '/backup',
]

test.describe('Responsividade', () => {
  for (const pagina of PAGINAS) {
    test(`sem overflow horizontal: ${pagina}`, async ({ page }) => {
      await page.goto(pagina)
      const semOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      )
      expect(semOverflow).toBe(true)
    })
  }

  test('menu superior adapta-se ao tamanho do ecrã', async ({ page }) => {
    await page.goto('/')
    // Aguarda a hidratação (os listeners Vue) antes de clicar.
    await page.waitForLoadState('networkidle')
    const largura = (await page.viewportSize())?.width ?? 0
    const botaoMenu = page.locator('.topo__botao')
    const menu = page.locator('.menu')

    if (largura < 768) {
      // Ecrã pequeno: botão "Menu" visível e menu recolhido; abre ao clicar.
      await expect(botaoMenu).toBeVisible()
      await expect(menu).toBeHidden()
      await botaoMenu.click()
      await expect(menu).toBeVisible()
    } else {
      // Ecrã grande: menu em linha e botão "Menu" escondido.
      await expect(botaoMenu).toBeHidden()
      await expect(menu).toBeVisible()
      await expect(page.locator('.menu__link')).toHaveCount(8)
    }
  })
})
