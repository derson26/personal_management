import { expect, test } from '@playwright/test'

test('atalho Cmd/Ctrl+L bloqueia a app (sem PIN -> /seguranca)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  // Sem PIN definido, o atalho encaminha para /seguranca (definir o PIN).
  await page.keyboard.press('Control+l')
  await expect(page).toHaveURL(/\/seguranca/)
})
