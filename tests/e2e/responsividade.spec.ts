import { expect, test } from './ajudantes'

const PAGINAS = [
  '/',
  '/contas',
  '/planos',
  '/gastos',
  '/rendimentos',
  '/desafios',
  '/poupanca',
  '/desafios/simular',
  '/backup',
  '/partilha',
  '/conta',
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
    const botaoMenu = page.locator('.topo__botao')
    const menu = page.locator('.menu')

    // O menu é hambúrguer em todos os tamanhos: botão visível, menu recolhido;
    // abre ao clicar.
    await expect(botaoMenu).toBeVisible()
    await expect(menu).toBeHidden()
    await botaoMenu.click()
    await expect(menu).toBeVisible()
  })
})
