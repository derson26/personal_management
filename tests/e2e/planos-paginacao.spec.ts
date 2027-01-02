import { expect, test } from './ajudantes'

test('a paginação dos planos fica fixa no fundo do ecrã, ao centro, e não tapa o último plano', async ({ page }) => {
  await page.evaluate(async () => {
    const db = window.__db!
    for (const mes of ['09-2026', '10-2026', '11-2026', '12-2026']) {
      await db.criar('planos', { mes_ano: mes, moeda: 'Euro', sigla_da_moeda: 'EUR' })
      await db.criar('percentagens-plano', {
        mes_ano: mes, sigla_da_moeda: 'EUR', percentagem_necessidade: 65, percentagem_lazer: 5, percentagem_poupanca: 30,
      })
    }
  })
  await page.goto('/planos')
  await expect(page.getByTestId('plano')).toHaveCount(4)

  const barra = page.getByTestId('planos-paginacao')
  const ecra = page.viewportSize()!
  const noFundo = async () => {
    const caixa = (await barra.boundingBox())!
    expect(Math.abs(caixa.y + caixa.height - ecra.height)).toBeLessThanOrEqual(1)
  }
  const aoCentro = async () => {
    // Centro do conjunto em cada linha da barra.
    const desvios = await barra.evaluate((el) => {
      const linhas = new Map<number, DOMRect[]>()
      for (const filho of el.children) {
        const r = filho.getBoundingClientRect()
        const meio = Math.round((r.top + r.height / 2) / 10)
        linhas.set(meio, [...(linhas.get(meio) ?? []), r])
      }
      const centro = el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2
      return [...linhas.values()].map((rs) =>
        Math.abs((Math.min(...rs.map((r) => r.left)) + Math.max(...rs.map((r) => r.right))) / 2 - centro),
      )
    })
    for (const desvio of desvios) expect(desvio).toBeLessThanOrEqual(2)
  }
  const irAoFim = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const ultimoVisivel = async () => {
    const plano = (await page.getByTestId('plano').last().boundingBox())!
    expect(plano.y + plano.height).toBeLessThanOrEqual((await barra.boundingBox())!.y)
  }

  // Visível logo no topo e também no fim da lista.
  await noFundo()
  await aoCentro()
  await irAoFim()
  await noFundo()
  await ultimoVisivel()

  // Com navegação: mudar de página a meio da lista volta ao princípio.
  await page.selectOption('#por-pagina', '2')
  await expect(page.getByTestId('plano')).toHaveCount(2)
  await aoCentro()
  await irAoFim()
  await ultimoVisivel()
  await barra.getByRole('button', { name: 'Seguinte' }).click()
  await expect(barra).toContainText('2 de 2')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await noFundo()
})

test('as categorias do cartão do plano ficam empilhadas em todos os ecrãs', async ({ page }) => {
  await page.evaluate(async () => {
    const db = window.__db!
    await db.criar('planos', { mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await db.criar('percentagens-plano', {
      mes_ano: '12-2026', sigla_da_moeda: 'EUR', percentagem_necessidade: 65, percentagem_lazer: 5, percentagem_poupanca: 30,
    })
  })
  await page.goto('/planos')
  const caixa = async (tipo: string) => (await page.getByTestId(`plano-categoria-${tipo}`).boundingBox())!
  const necessidade = await caixa('Necessidade')
  const lazer = await caixa('Lazer')
  const poupanca = await caixa('Poupanca')
  expect(lazer.x).toBe(necessidade.x)
  expect(poupanca.x).toBe(necessidade.x)
  expect(lazer.y).toBeGreaterThanOrEqual(necessidade.y + necessidade.height - 1)
  expect(poupanca.y).toBeGreaterThanOrEqual(lazer.y + lazer.height - 1)
})
