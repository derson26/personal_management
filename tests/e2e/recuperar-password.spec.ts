import { expect, test } from '@playwright/test'
import { emailUnico, novaConta } from './ajudantes'

test('esqueci-me da password: pedir o link (mesma resposta, exista ou não a conta)', async ({ page }) => {
  await page.goto('/entrar')
  await page.getByTestId('esqueci-password').click()
  await expect(page).toHaveURL(/\/recuperar$/)
  await page.fill('#recuperar-email', emailUnico())
  await page.getByTestId('recuperar-pedir').click()
  await expect(page.getByTestId('recuperar-enviado')).toContainText('Se existir uma conta com este email')
  await page.getByTestId('recuperar-voltar').click()
  await expect(page).toHaveURL(/\/entrar$/)
})

test('recuperar: um link inválido mostra o aviso e o atalho para pedir outro', async ({ page }) => {
  await page.goto(`/recuperar?token=${'a'.repeat(64)}`)
  await expect(page.getByTestId('recuperar-link-invalido')).toContainText('inválido ou expirou')
  await page.getByRole('link', { name: 'Pedir um novo link' }).click()
  await expect(page.locator('#recuperar-email')).toBeVisible()
})

test('com sessão, a página de recuperação também abre (não redireciona)', async ({ page }) => {
  await novaConta(page)
  await page.goto('/recuperar')
  await expect(page.getByTestId('recuperar')).toBeVisible()
})
