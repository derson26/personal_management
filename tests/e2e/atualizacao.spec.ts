import { readFileSync } from 'node:fs'
import { expect, test } from './ajudantes'

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')) as { version: string }

test('nova versão: modal ao centro com Atualizar ou Adiar, que volta passados 5 minutos', async ({ page }) => {
  // O servidor anuncia uma versão diferente da do cliente.
  await page.route('**/api/versao', (rota) => rota.fulfill({ json: { versao: '999.0.0' } }))
  await page.goto('/')

  const modal = page.getByTestId('atualizacao-modal')
  await expect(modal).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Atualizar' })).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Adiar' })).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Fechar' })).toHaveCount(0)

  // Ao centro do ecrã e por cima da barra superior.
  const caixa = (await modal.locator('.modal').boundingBox())!
  const janela = page.viewportSize()!
  expect(Math.abs(caixa.x + caixa.width / 2 - janela.width / 2)).toBeLessThan(2)
  expect(Math.abs(caixa.y + caixa.height / 2 - janela.height / 2)).toBeLessThan(2)
  const zIndex = await modal.evaluate((el) => Number(getComputedStyle(el).zIndex))
  const zTopo = await page.locator('.topo').first().evaluate((el) => Number(getComputedStyle(el).zIndex))
  expect(zIndex).toBeGreaterThan(zTopo)

  // Adiar esconde o aviso durante 5 minutos (também após recarregar).
  const antes = Date.now()
  await modal.getByTestId('atualizacao-adiar').click()
  await expect(modal).toHaveCount(0)
  const adiadoAte = Number(await page.evaluate(() => localStorage.getItem('pm.atualizacao.adiadaAte')))
  expect(adiadoAte - antes).toBeGreaterThanOrEqual(5 * 60_000 - 1000)
  expect(adiadoAte - antes).toBeLessThanOrEqual(5 * 60_000 + 5000)
  await page.reload()
  await page.waitForLoadState('networkidle')
  await expect(page.getByTestId('atualizacao-modal')).toHaveCount(0)

  // Passados os 5 minutos, volta a aparecer.
  await page.evaluate(() => localStorage.setItem('pm.atualizacao.adiadaAte', String(Date.now() - 1)))
  await page.reload()
  await expect(page.getByTestId('atualizacao-modal')).toBeVisible()
})

test('nova versão: o aviso aparece também fora do layout (/entrar) e /api/versao não fica em cache', async ({ page }) => {
  const resposta = await page.request.get('/api/versao')
  expect(resposta.headers()['cache-control']).toContain('no-store')

  await page.route('**/api/versao', (rota) => rota.fulfill({ json: { versao: '999.0.0' } }))
  await page.goto('/entrar')
  await expect(page.getByTestId('atualizacao-modal')).toBeVisible()
})

test('nova versão: volta a verificar quando a app regressa ao ecrã', async ({ page }) => {
  // Primeiro o servidor tem a mesma versão do cliente (a do package.json).
  let versao = pkg.version
  await page.route('**/api/versao', (rota) => rota.fulfill({ json: { versao } }))
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await expect(page.getByTestId('atualizacao-modal')).toHaveCount(0)

  // Entretanto houve um deploy; a app volta do segundo plano.
  versao = '999.0.0'
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByTestId('atualizacao-modal')).toBeVisible()
})
