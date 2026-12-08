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

test('conta: sem a password atual, pede um código por email e recusa um código errado', async ({ page }) => {
  await novaConta(page)
  await page.goto('/conta')
  await page.getByTestId('esqueci-password-atual').click()
  const bloco = page.getByTestId('password-por-codigo')
  await expect(bloco).toContainText('código de 6 dígitos')
  await expect(page.locator('#conta-atual')).toHaveCount(0)
  await page.getByTestId('enviar-codigo').click()
  await expect(bloco).toContainText('Código enviado para')
  await page.fill('#conta-codigo', '000000')
  await page.fill('#conta-codigo-nova', 'password-nova-1')
  await page.fill('#conta-codigo-confirmar', 'password-nova-1')
  await page.getByTestId('confirmar-codigo').click()
  // O código verdadeiro só vai no email: 000000 é (quase sempre) errado.
  await expect(bloco).toContainText(/Código errado|inválido ou expirou/)
  await page.getByTestId('cancelar-codigo').click()
  await expect(page.locator('#conta-atual')).toBeVisible()
})
