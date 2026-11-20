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
