import { expect, test } from './ajudantes'

test('câmbios: inserir vários, ver, editar e remover', async ({ page }) => {
  await page.goto('/cambios')
  await expect(page.getByTestId('cambios-vazio')).toBeVisible()

  await page.goto('/cambios/inserir')
  await page.selectOption('#cambio-de-0', 'EUR')
  await page.fill('#cambio-valor-0', '0,92569')
  await page.selectOption('#cambio-para-0', 'USD')
  await page.getByTestId('cambio-adicionar').click()
  await page.selectOption('#cambio-de-1', 'EUR')
  await page.fill('#cambio-valor-1', '24.5')
  await page.selectOption('#cambio-para-1', 'STN')
  // Uma terceira linha, removida antes de guardar.
  await page.getByTestId('cambio-adicionar').click()
  await expect(page.getByTestId('cambio-linha-2')).toBeVisible()
  await page.getByTestId('cambio-remover-2').click()
  await expect(page.getByTestId('cambio-linha-2')).toHaveCount(0)
  await page.locator('button[type="submit"]').click()
  // Abre o Ver com os câmbios guardados em destaque.
  await expect(page).toHaveURL(/\/cambios\?guardados=/)
  await expect(page.locator('.aviso--ok')).toContainText('Câmbios guardados: 2.')
  await expect(page.locator('[data-testid="cambio"][data-guardado="1"]')).toHaveCount(2)
  await expect(page.getByTestId('total-cambios')).toHaveText('2')
  await expect(page.getByTestId('cambio-texto')).toHaveText(['1 EUR = 24,5 STN', '1 EUR = 0,92569 USD'])
  // Sem contas nestas moedas: assinalados.
  await expect(page.getByTestId('cambio-sem-uso').first()).toContainText('EUR')

  // Inserir o mesmo par ao contrário atualiza o existente (não duplica).
  await page.goto('/cambios/inserir')
  await page.selectOption('#cambio-de-0', 'STN')
  await page.selectOption('#cambio-para-0', 'EUR')
  await expect(page.getByTestId('cambio-existente-0')).toBeVisible()
  await page.fill('#cambio-valor-0', '0,04')
  await page.locator('button[type="submit"]').click()
  await expect(page.locator('.aviso--ok')).toBeVisible()
  // Fica no sentido em que foi escrito, primeiro e em destaque.
  await expect(page.getByTestId('total-cambios')).toHaveText('2')
  await expect(page.getByTestId('cambio-texto').first()).toHaveText('1 STN = 0,04 EUR')
  await expect(page.locator('[data-testid="cambio"][data-guardado="1"]')).toHaveCount(1)

  // Editar e remover.
  await page.getByTestId('cambio').filter({ hasText: 'USD' }).getByRole('link', { name: 'Editar' }).click()
  await expect(page.locator('#cambio-valor-0')).toHaveValue('0,92569')
  await page.fill('#cambio-valor-0', '0,93')
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/cambios\?guardados=/)
  await expect(page.getByTestId('cambio').filter({ hasText: 'USD' }).getByTestId('cambio-texto')).toHaveText('1 EUR = 0,93 USD')
  await page.getByTestId('cambio').filter({ hasText: 'USD' }).getByRole('button', { name: 'Remover' }).click()
  await page.click('.modal button:has-text("Confirmar")')
  await expect(page.getByTestId('total-cambios')).toHaveText('1')
})

test('câmbios: preenchem a taxa nas ações e nas transferências, e as novas ficam guardadas', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const ids = await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('taxas-cambio', { sigla_destino: 'EUR', sigla_moeda: 'USD', valor: 1.25 })
    const corretora = await db.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Investimento', iban_id: 'PT70', valor: 0, nome: 'Corretora',
    })
    const eur = await db.criar('contas', { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 100000, nome: 'Ordem EUR' })
    const stn = await db.criar('contas', { moeda: 'Dobra', sigla_da_moeda: 'STN', tipo_de_conta: 'Ordem', iban_id: 'ST01', valor: 0, nome: 'Ordem STN' })
    return { corretora: corretora.id_conta, eur: eur.id_conta, stn: stn.id_conta }
  })

  // Ação em USD numa conta em EUR: 1 USD = 1 ÷ 1,25 = 0,8 EUR (câmbio guardado ao contrário).
  await page.goto(`/contas/posicao-inserir?id_conta=${ids.corretora}`)
  await page.selectOption('#posicao-moeda', 'USD')
  await expect(page.locator('#posicao-taxa-cambio')).toHaveValue('0,8')
  await expect(page.getByTestId('posicao-cambio-guardado')).toBeVisible()
  // Moeda sem câmbio: o campo fica vazio e a taxa usada é guardada.
  await page.selectOption('#posicao-moeda', 'GBP')
  await expect(page.locator('#posicao-taxa-cambio')).toHaveValue('')
  await expect(page.getByTestId('posicao-cambio-novo')).toBeVisible()
  await page.fill('#posicao-nome', 'Unilever')
  await page.fill('#posicao-industria', 'Consumo')
  await page.fill('#posicao-quantidade', '3')
  await page.fill('#posicao-taxa-cambio', '1,15')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByText('Ação «Unilever» registada.')).toBeVisible()

  // Transferência EUR → STN sem câmbio: fica guardado; a seguinte já vem preenchida.
  await page.goto(`/contas/movimentar?operacao=transferencia&origem=${ids.eur}`)
  await page.locator('#trans-destino').selectOption(String(ids.stn))
  await expect(page.locator('#trans-cambio-valor')).toHaveValue('')
  await expect(page.getByTestId('trans-cambio-novo')).toBeVisible()
  await page.fill('#trans-valor', '10')
  await page.fill('#trans-cambio-valor', '24,5')
  await page.click('button[type="submit"]')
  await expect(page.getByTestId('operacao-resultado')).toContainText('Transferência registada')

  await page.goto(`/contas/movimentar?operacao=transferencia&origem=${ids.eur}`)
  await page.locator('#trans-destino').selectOption(String(ids.stn))
  await expect(page.locator('#trans-cambio-valor')).toHaveValue('24,5')
  await expect(page.getByTestId('trans-cambio-guardado')).toBeVisible()

  await page.goto('/cambios')
  await expect(page.getByTestId('cambio-texto')).toHaveText(['1 EUR = 24,5 STN', '1 EUR = 1,25 USD', '1 GBP = 1,15 EUR'])
})
