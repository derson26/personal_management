import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { esperarDados, novaConta } from './ajudantes'

const caixa = async (page: Page, seletor: string) => (await page.getByTestId('inserido-por').locator(seletor).boundingBox())!

async function gastoDe(page: Page, nome: string) {
  await novaConta(page, nome)
  await page.evaluate(async () => {
    const db = window.__db!
    const b = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...b, valor: 100000, tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Ordem' })
    await db.criar('planos', { mes_ano: '11-2026', ...b })
    await db.criar('percentagens-plano', {
      mes_ano: '11-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 50, percentagem_lazer: 30, percentagem_poupanca: 20,
    })
    await db.criar('rendimentos', {
      mes_ano: '11-2026', id_conta: conta.id_conta, ...b, tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Salário',
    })
    await db.criar('gastos', {
      mes_ano: '11-2026', id_conta: conta.id_conta, ...b, tipo_de_gasto: 'Lazer', subtipo: 'Outros', valor: 500, descricao: 'Café',
    })
  })
  await page.goto('/gastos')
  await esperarDados(page)
  await expect(page.getByTestId('inserido-por')).toBeVisible()
}

test('gastos: «Inserido por» numa linha se couber; senão em duas, alinhadas às margens', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await gastoDe(page, 'Maria Fernandes dos Santos Costa')
  const rodape = page.getByTestId('inserido-por')

  // Largo: tudo na mesma linha.
  await expect(rodape).not.toHaveClass(/autor--quebrado/)
  expect((await caixa(page, 'strong')).y).toBeCloseTo((await caixa(page, '[data-testid=inserido-hora]')).y, -1)

  // Estreito: rótulo | nome e, por baixo, data | hora.
  await page.setViewportSize({ width: 360, height: 800 })
  await expect(rodape).toHaveClass(/autor--quebrado/)
  await expect(page.getByTestId('inserido-em')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/)
  await expect(page.getByTestId('inserido-hora')).toHaveText(/^\d{2}:\d{2}$/)
  const tudo = (await rodape.boundingBox())!
  const rotulo = await caixa(page, 'span >> nth=0')
  const nome = await caixa(page, 'strong')
  const data = await caixa(page, '[data-testid=inserido-em]')
  const hora = await caixa(page, '[data-testid=inserido-hora]')
  expect(Math.abs(rotulo.x - tudo.x)).toBeLessThan(2)
  expect(Math.abs(data.x - tudo.x)).toBeLessThan(2)
  for (const c of [nome, hora]) expect(Math.abs(c.x + c.width - (tudo.x + tudo.width))).toBeLessThan(2)
  expect(data.y).toBeGreaterThanOrEqual(nome.y + nome.height - 1)
  expect(Math.abs(data.y - hora.y)).toBeLessThan(2)
  if (process.env.CAPTURAS) await page.locator('.item', { hasText: 'Café' }).screenshot({ path: `${process.env.CAPTURAS}/estreito.png` })

  // Voltar a alargar repõe a linha única.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(rodape).not.toHaveClass(/autor--quebrado/)
  if (process.env.CAPTURAS) await page.locator('.item', { hasText: 'Café' }).screenshot({ path: `${process.env.CAPTURAS}/largo.png` })
})
