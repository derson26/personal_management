import { expect, test } from './ajudantes'

test('páginas de análise renderizam', async ({ page }) => {
  const alvos = [
    { url: '/planos/analise', titulo: 'Plano por mês' },
    { url: '/contas/analise', titulo: 'Saldo por conta' },
    { url: '/gastos/analise', titulo: 'Gastos por plano' },
    { url: '/rendimentos/analise', titulo: 'Rendimento por plano' },
  ]

  for (const alvo of alvos) {
    await page.goto(alvo.url)
    await page.waitForLoadState('networkidle')
    await expect(page.locator('h2', { hasText: alvo.titulo })).toBeVisible({ timeout: 15_000 })
  }
})

test('análise de rendimentos e de gastos mostra também os cards de cada registo', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const mes = new Date().toISOString().slice(0, 7).split('-').reverse().join('-')
  await page.evaluate(async (mes_ano) => {
    const db = window.__db!
    const base = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...base, tipo_de_conta: 'Ordem', iban_id: 'LU56 0030', nome: 'BGL', valor: 0 })
    await db.criar('planos', { mes_ano, ...base })
    await db.criar('percentagens-plano', {
      mes_ano, sigla_da_moeda: 'EUR', percentagem_necessidade: 65, percentagem_lazer: 5, percentagem_poupanca: 30,
    })
    await db.criar('rendimentos', {
      mes_ano, id_conta: conta.id_conta, ...base, tipo_de_rendimento: 'Salario', valor: 200000, descricao: 'Salarie Autocars Meyers',
    })
    await db.criar('gastos', {
      mes_ano, id_conta: conta.id_conta, ...base, tipo_de_gasto: 'Necessidade', subtipo: 'Alimentação', valor: 4520, descricao: 'Supermercado',
    })
  }, mes)

  await page.goto('/rendimentos/analise')
  await expect(page.locator('h2', { hasText: 'Rendimento por plano' })).toBeVisible()
  const rendimento = page.locator('li.item', { hasText: 'Salarie Autocars Meyers' })
  await expect(rendimento).toBeVisible()
  await expect(rendimento).toContainText('2000,00')
  await expect(rendimento.getByTestId('rendimento-banco')).toContainText('BGL')
  await expect(rendimento.getByTestId('inserido-por')).toBeVisible()
  // Só os cards: sem o cabeçalho da lista (total, Inserir, PDF) nem os filtros.
  await expect(page.getByTestId('rendimentos-total')).toHaveCount(0)
  await expect(page.locator('#filtro-rend-mes')).toHaveCount(0)
  await expect(page.getByTestId('pdf-descarregar')).toHaveCount(0)
  // O PDF da análise leva tudo: a tabela por plano e cada rendimento.
  const pdfRend = await textoDoPdf(page)
  expect(pdfRend).toContain('Rendimentos registados')
  expect(pdfRend).toContain('Salarie Autocars Meyers')
  await rendimento.getByTestId('ver-rendimento').click()
  await expect(page.getByTestId('rendimento-detalhe')).toBeVisible()

  await page.goto('/gastos/analise')
  await expect(page.locator('h2', { hasText: 'Gastos por plano' })).toBeVisible()
  const gasto = page.locator('li.item', { hasText: 'Supermercado' })
  await expect(gasto).toBeVisible()
  await expect(gasto).toContainText('45,20')
  await expect(gasto.getByTestId('inserido-por')).toBeVisible()
  await expect(page.getByTestId('gastos-total')).toHaveCount(0)
  await expect(page.locator('#filtro-mes')).toHaveCount(0)
  const pdfGastos = await textoDoPdf(page)
  expect(pdfGastos).toContain('Supermercado')
  expect(pdfGastos).toContain('Alimenta')
})

/** Descarrega o PDF da análise e devolve o texto (streams descomprimidos; o texto vem em hexadecimal). */
async function textoDoPdf(page: import('@playwright/test').Page): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descarregar PDF' }).click(),
  ])
  const { readFile } = await import('node:fs/promises')
  const { inflateSync } = await import('node:zlib')
  const bytes = await readFile((await download.path())!)
  const bruto = bytes.toString('latin1')
  const conteudos: string[] = []
  for (const m of bruto.matchAll(/stream\r?\n/g)) {
    const inicio = m.index! + m[0].length
    const fim = bruto.indexOf('endstream', inicio)
    try {
      conteudos.push(inflateSync(bytes.subarray(inicio, fim)).toString('latin1'))
    } catch {
      conteudos.push(bruto.slice(inicio, fim))
    }
  }
  return conteudos
    .flatMap((c) => [...c.matchAll(/<([0-9A-Fa-f]+)> Tj/g)].map((x) => Buffer.from(x[1]!, 'hex').toString('latin1')))
    .join(' ')
}
