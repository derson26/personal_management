import { expect, test } from './ajudantes'

test('só um menu aberto de cada vez (menu principal e Ações das contas)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 1000,
    })
  })
  await page.goto('/contas')

  const menu = page.locator('#menu-principal')
  const abrirMenuPrincipal = async () => {
    const botao = page.locator('.topo__botao')
    await expect(botao).toBeVisible()
    if ((await botao.getAttribute('aria-expanded')) !== 'true') await botao.click()
    await expect(botao).toHaveAttribute('aria-expanded', 'true')
  }
  const submenu = (nome: string) => menu.locator('.menu__link--botao', { hasText: nome })

  // Abrir «Inserir» e depois «Ver»: o «Inserir» fecha.
  await abrirMenuPrincipal()
  await submenu('Inserir').click()
  await expect(submenu('Inserir')).toHaveAttribute('aria-expanded', 'true')
  await submenu('Ver').click()
  await expect(submenu('Ver')).toHaveAttribute('aria-expanded', 'true')
  await expect(submenu('Inserir')).toHaveAttribute('aria-expanded', 'false')
  await expect(menu.locator('.menu__submenu')).toHaveCount(1)
  // «Idioma» também fecha o «Ver».
  await submenu('Idioma').click()
  await expect(submenu('Ver')).toHaveAttribute('aria-expanded', 'false')
  await expect(menu.locator('.menu__submenu')).toHaveCount(1)

  // Fechar o painel do menu (o submenu «Idioma» fica marcado como aberto) e abrir
  // o menu «Ações» de uma conta: o submenu do menu principal fecha.
  await page.locator('.topo__botao').click()
  await expect(menu.locator('.menu__submenu')).toHaveCount(1)
  await page.locator('.menu-acoes > button').first().click()
  await expect(page.locator('.menu__lista')).toBeVisible()
  await expect(menu.locator('.menu__submenu')).toHaveCount(0)

  // E abrir um submenu do menu principal fecha o menu «Ações».
  await abrirMenuPrincipal()
  await submenu('Inserir').click()
  await expect(submenu('Inserir')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.menu__lista')).toHaveCount(0)
})

test('menu «Ações» de uma conta abre ao centro, com o nome da conta, e fecha ao clicar fora', async ({ page }) => {
  for (const tamanho of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(tamanho)
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.evaluate(async () => {
      const contas = await window.__db!.listar('contas')
      if (!contas.length) {
        await window.__db!.criar('contas', {
          moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 1000,
        })
      }
    })
    await page.goto('/contas')

    await page.locator('.menu-acoes > button').first().click()
    const cartao = page.getByTestId('menu-acoes-conta')
    await expect(cartao).toBeVisible()
    await expect(cartao.locator('.menu__cabecalho')).toContainText('Banco')

    // Cartão fixo ao centro e inteiro dentro do ecrã.
    const caixa = (await cartao.boundingBox())!
    expect(caixa.x).toBeGreaterThanOrEqual(0)
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(tamanho.width)
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(tamanho.height)
    expect(Math.abs(caixa.x + caixa.width / 2 - tamanho.width / 2)).toBeLessThan(2)
    await expect(page.locator('.menu-fundo')).toHaveCSS('position', 'fixed')

    // Clicar dentro do cartão (no cabeçalho) não fecha; clicar fora fecha.
    await cartao.locator('.menu__titulo').click()
    await expect(cartao).toBeVisible()
    await page.mouse.click(5, tamanho.height - 5)
    await expect(cartao).toHaveCount(0)
  }
})
