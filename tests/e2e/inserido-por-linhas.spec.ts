import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { esperarDados, novaConta } from './ajudantes'

const caixa = async (page: Page, seletor: string) => (await page.getByTestId('inserido-por').locator(seletor).boundingBox())!

async function gastoDe(page: Page, nome: string) {
  await novaConta(page, nome)
  await page.evaluate(async () => {
    const db = window.__db!
    const b = { moeda: 'Euro', sigla_da_moeda: 'EUR' }
    const conta = await db.criar('contas', { ...b, valor: 100000, tipo_de_conta: 'Ordem', iban_id: 'PT50000201231234567890154', nome: 'ActivoBank Ordem' })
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
  await expect(rodape).not.toHaveClass(/rodape--quebrado/)
  expect((await caixa(page, 'strong')).y).toBeCloseTo((await caixa(page, '[data-testid=inserido-hora]')).y, -1)

  // Estreito: rótulo | nome e, por baixo, data | hora.
  await page.setViewportSize({ width: 360, height: 800 })
  await expect(rodape).toHaveClass(/rodape--quebrado/)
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

  // Voltar a alargar repõe a linha única.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(rodape).not.toHaveClass(/rodape--quebrado/)
})

/** Duas partes nas margens do card: a primeira à esquerda, a segunda à direita. */
async function nasMargens(card: Locator, esquerda: string | null, direita: string) {
  const limites = (await card.locator('.acoes').boundingBox())!
  const rodape = (await card.getByTestId('inserido-por').boundingBox())!
  if (esquerda) expect(Math.abs((await card.getByTestId(esquerda).boundingBox())!.x - limites.x)).toBeLessThan(2)
  const d = (await card.getByTestId(direita).boundingBox())!
  expect(Math.abs(d.x + d.width - (rodape.x + rodape.width))).toBeLessThan(2)
}

test('gastos e rendimentos: tipo | plano e conta | IBAN quando não cabem numa linha', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await gastoDe(page, 'Maria Fernandes dos Santos Costa')
  const gasto = page.locator('.item', { hasText: 'Café' })
  const y = async (card: Locator, id: string) => (await card.getByTestId(id).boundingBox())!.y

  await page.setViewportSize({ width: 360, height: 800 })
  await expect(gasto.getByTestId('linha-movimento')).toHaveClass(/movimento--quebrado/)
  await nasMargens(gasto, 'movimento-tipo', 'movimento-plano')
  await nasMargens(gasto, 'movimento-conta', 'movimento-extra')
  // Cada par na mesma linha, mesmo que o texto da esquerda continue por baixo.
  for (const [e, d] of [['movimento-tipo', 'movimento-plano'], ['movimento-conta', 'movimento-extra']] as const) {
    expect(Math.abs((await y(gasto, e)) - (await y(gasto, d)))).toBeLessThan(6)
  }
  expect(await y(gasto, 'movimento-conta')).toBeGreaterThan(await y(gasto, 'movimento-tipo'))
  // Entre a descrição e os botões.
  expect((await gasto.locator('.acoes').boundingBox())!.y).toBeGreaterThan(await y(gasto, 'movimento-extra'))

  await page.goto('/rendimentos')
  await esperarDados(page)
  const rendimento = page.locator('.item', { has: page.getByTestId('rendimento-banco') })
  await expect(rendimento.getByTestId('linha-movimento')).toHaveClass(/movimento--quebrado/)
  await nasMargens(rendimento, 'movimento-tipo', 'movimento-plano')
  await expect(rendimento.getByTestId('inserido-por')).toHaveClass(/rodape--quebrado/)
  await nasMargens(rendimento, 'inserido-em', 'inserido-hora')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  // Largo: cabe tudo numa só linha.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(rendimento.getByTestId('linha-movimento')).not.toHaveClass(/movimento--quebrado/)
  expect(Math.abs((await y(rendimento, 'movimento-tipo')) - (await y(rendimento, 'movimento-conta')))).toBeLessThan(3)
})

test('gastos e rendimentos: secções do card separadas por um traço e botões ao centro', async ({ page }) => {
  await gastoDe(page, 'Ana')
  const cards = [
    { rota: '/gastos', texto: 'Café', seccoes: ['.item__valor', '[data-testid=linha-movimento]', '.acoes', '[data-testid=inserido-por]'] },
    {
      rota: '/rendimentos',
      texto: 'Creditado em',
      seccoes: ['.item__valor', '[data-testid=linha-movimento]', '.acoes', '.subdivisao', '[data-testid=rendimento-banco]'],
    },
  ]
  for (const { rota, texto, seccoes } of cards) {
    await page.goto(rota)
    await esperarDados(page)
    const card = page.locator('.item', { hasText: texto })
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      // Tudo medido no mesmo instante (a página ainda se ajusta depois de mudar a largura).
      await expect(async () => {
        const { caixas, tracos, folgas } = await card.evaluate((el, seletores) => {
          const partes = seletores.map((s) => el.querySelector(s)!)
          const acoes = el.querySelector('.acoes')!
          const limites = acoes.getBoundingClientRect()
          // Os botões podem ocupar mais do que uma linha: cada uma fica ao centro.
          const linhas = new Map<number, DOMRect[]>()
          for (const botao of acoes.children) {
            const caixa = botao.getBoundingClientRect()
            const linha = Math.round(caixa.top + caixa.height / 2)
            linhas.set(linha, [...(linhas.get(linha) ?? []), caixa])
          }
          return {
            caixas: partes.map((p) => ({ cima: p.getBoundingClientRect().top, baixo: p.getBoundingClientRect().bottom })),
            tracos: partes.map((p) => `${getComputedStyle(p).borderTopWidth} ${getComputedStyle(p).borderTopStyle}`),
            folgas: [...linhas.values()].map((l) => [l[0]!.left - limites.left, limites.right - l.at(-1)!.right]),
          }
        }, seccoes)
        // De cima para baixo, cada secção (menos o cabeçalho) com o seu traço.
        for (let i = 1; i < caixas.length; i++) {
          expect(caixas[i]!.cima).toBeGreaterThanOrEqual(caixas[i - 1]!.baixo)
          expect(tracos[i]).toBe('2px dashed')
        }
        for (const [esquerda, direita] of folgas) expect(Math.abs(esquerda! - direita!)).toBeLessThan(2)
      }).toPass({ timeout: 5000 })
    }
  }
})

test('gastos: subtipo ao centro; se for comprido, à direita com o plano por baixo', async ({ page }) => {
  await gastoDe(page, 'Ana')
  await page.evaluate(async () => {
    const db = window.__db!
    const [conta] = await db.listar('contas')
    const g = { mes_ano: '11-2026', id_conta: conta!.id_conta, moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_gasto: 'Necessidade', valor: 40 }
    await db.criar('gastos', { ...g, subtipo: 'Saúde', descricao: 'Curto' })
    await db.criar('gastos', { ...g, subtipo: 'Comunicação e Subscrição', descricao: 'Comprido' })
  })
  await page.goto('/gastos')
  await esperarDados(page)
  // 430 px e «Saúde» dão folga: a letra do sistema (e a sua largura) varia.
  for (const width of [430, 1280, 430]) {
    await page.setViewportSize({ width, height: 800 })
    for (const descricao of ['Curto', 'Comprido']) {
      const card = page.locator('.item', { hasText: descricao })
      await expect(async () => {
        const m = await card.evaluate((el) => {
          const c = (id: string) => el.querySelector(`[data-testid=${id}]`)!.getBoundingClientRect().toJSON() as DOMRect
          return {
            quebrado: !!el.querySelector('.movimento--quebrado'),
            card: c('inserido-por'), tipo: c('movimento-tipo'), subtipo: c('movimento-subtipo'), plano: c('movimento-plano'), conta: c('movimento-conta'),
          }
        })
        if (!m.quebrado) {
          expect(width).toBe(1280)
          expect(Math.abs(m.tipo.y - m.conta.y)).toBeLessThan(6)
          return
        }
        expect(Math.abs(m.tipo.x - m.card.x)).toBeLessThan(2)
        expect(Math.abs(m.plano.right - m.card.right)).toBeLessThan(2)
        expect(Math.abs(m.subtipo.y - m.tipo.y)).toBeLessThan(6)
        expect(m.conta.y).toBeGreaterThanOrEqual(m.plano.bottom - 1)
        if (descricao === 'Comprido' && width === 430) {
          expect(Math.abs(m.subtipo.right - m.card.right)).toBeLessThan(2)
          expect(m.plano.y).toBeGreaterThanOrEqual(m.subtipo.bottom - 1)
        } else {
          expect(Math.abs(m.plano.y - m.subtipo.y)).toBeLessThan(6)
          expect(Math.abs((m.subtipo.x + m.subtipo.right) / 2 - (m.card.x + m.card.right) / 2)).toBeLessThan(12)
        }
      }).toPass({ timeout: 5000 })
    }
  }
})
