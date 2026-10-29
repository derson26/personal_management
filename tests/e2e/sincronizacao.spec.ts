import { expect, test } from '@playwright/test'

test('sincroniza dados entre dois dispositivos (base central + E2E)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')

  // O código do dispositivo A (partilhado com B) — espera o registo assíncrono.
  let codigoA = ''
  await expect
    .poll(async () => (codigoA = (await pageA.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)

  // B emparelha com A.
  await pageB.fill('#conexao-codigo', codigoA)
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  // A recarrega para ver o emparelhamento (o estado não é empurrado em tempo real).
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)

  // A cria uma conta (gera um evento de sincronização).
  await pageA.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Conta Sincronizada',
    })
    // A cria também um plano + percentagens (dois eventos com FK entre si).
    await window.__db!.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    await window.__db!.criar('percentagens-plano', {
      mes_ano: '10-2026',
      percentagem_lazer: 50,
      percentagem_poupanca: 30,
      percentagem_necessidade: 20,
      reforco_lazer: 0,
      reforco_poupanca: 0,
      reforco_necessidade: 0,
    })
  })

  // B vê a conta imediatamente (a leitura vai à base central, fonte de verdade).
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(1)

  // Ambos sincronizam (refresca também a réplica local para offline).
  await pageA.locator('.conexao-par button.btn--primario').click()
  await pageB.locator('.conexao-par button.btn--primario').click()

  // Espera a sincronização em ambos.
  await expect(pageA.locator('span.badge', { hasText: 'Sincronizado' })).toBeVisible({ timeout: 60_000 })
  await expect(pageB.locator('span.badge', { hasText: 'Sincronizado' })).toBeVisible({ timeout: 60_000 })

  // Espera a fusão: B passa a ter a conta criada por A.
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(1)

  const contasB = await pageB.evaluate(async () => window.__db!.listar('contas'))
  expect(contasB[0].nome).toBe('Conta Sincronizada')

  // O plano deve chegar a B com as percentagens (valores convertidos para decimal).
  const percentagensB = await pageB.evaluate(async () =>
    window.__db!.listar('percentagens-plano', { mes_ano: '10-2026' }),
  )
  expect(percentagensB).toHaveLength(1)
  expect(Number(percentagensB[0].percentagem_lazer)).toBeCloseTo(0.5)
  expect(Number(percentagensB[0].percentagem_poupanca)).toBeCloseTo(0.3)
  expect(Number(percentagensB[0].percentagem_necessidade)).toBeCloseTo(0.2)

  await ctxA.close()
  await ctxB.close()
})

test('sincroniza automaticamente (polling) sem refresh manual', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')

  let codigoA = ''
  await expect
    .poll(async () => (codigoA = (await pageA.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)

  await pageB.fill('#conexao-codigo', codigoA)
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)

  // A cria uma conta (vai para a base central).
  await pageA.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Conta Automática',
    })
  })

  // B deve receber automaticamente (sem clicar em Sincronizar), via polling.
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 25_000,
    })
    .toBe(1)

  const contasB = await pageB.evaluate(async () => window.__db!.listar('contas'))
  expect(contasB[0].nome).toBe('Conta Automática')

  await ctxA.close()
  await ctxB.close()
})

test('sincroniza dados entre três dispositivos (grupo)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const ctxC = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()
  const pageC = await ctxC.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')
  await pageC.goto('/conexao')

  // Código do dispositivo A (partilhado com B e C).
  let codigoA = ''
  await expect
    .poll(async () => (codigoA = (await pageA.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)

  // B e C emparelham com A. O emparelhamento é transitivo: ao emparelhar com A,
  // C fica automaticamente ligado também a B (que já estava emparelhado com A).
  await pageB.fill('#conexao-codigo', codigoA)
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageC.fill('#conexao-codigo', codigoA)
  await pageC.click('button:has-text("Emparelhar")')
  // C fica ligado a A e a B (transitivo).
  await expect(pageC.locator('.conexao-par')).toHaveCount(2)

  // A recarrega para ver os dois pares.
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(2)

  // A cria uma conta (vai para a base central do grupo).
  await pageA.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Conta Grupo',
    })
  })

  // B e C veem a conta imediatamente (leitura vai à base central).
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(1)
  await expect
    .poll(async () => pageC.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(1)

  // Os três sincronizam.
  await pageA.locator('.conexao-par button.btn--primario').first().click()
  await pageB.locator('.conexao-par button.btn--primario').first().click()
  await pageC.locator('.conexao-par button.btn--primario').first().click()

  // B e C passam a ter a conta criada por A.
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(1)
  await expect
    .poll(async () => pageC.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(1)

  const contasB = await pageB.evaluate(async () => window.__db!.listar('contas'))
  expect(contasB[0].nome).toBe('Conta Grupo')
  const contasC = await pageC.evaluate(async () => window.__db!.listar('contas'))
  expect(contasC[0].nome).toBe('Conta Grupo')

  await ctxA.close()
  await ctxB.close()
  await ctxC.close()
})

test('emparelhamento transitivo: C liga a B e fica automaticamente ligado a A', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const ctxC = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()
  const pageC = await ctxC.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')
  await pageC.goto('/conexao')

  let codigoA = ''
  await expect
    .poll(async () => (codigoA = (await pageA.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)
  let codigoB = ''
  await expect
    .poll(async () => (codigoB = (await pageB.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)

  // A emparelha com B.
  await pageA.fill('#conexao-codigo', codigoB)
  await pageA.click('button:has-text("Emparelhar")')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)

  // C emparelha com B: fica automaticamente ligado também a A (transitivo).
  await pageC.fill('#conexao-codigo', codigoB)
  await pageC.click('button:has-text("Emparelhar")')
  await expect(pageC.locator('.conexao-par')).toHaveCount(2)

  // B passa a ver A e C.
  await pageB.reload()
  await pageB.waitForLoadState('networkidle')
  await expect(pageB.locator('.conexao-par')).toHaveCount(2)

  await ctxA.close()
  await ctxB.close()
  await ctxC.close()
})

test('apaga um plano sincronizado e propaga a remoção', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')

  let codigoA = ''
  await expect
    .poll(async () => (codigoA = (await pageA.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)

  await pageB.fill('#conexao-codigo', codigoA)
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)

  // A cria um plano (chave textual `mes_ano`).
  await pageA.evaluate(async () => {
    await window.__db!.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  })

  // B sincroniza e vê o plano.
  await pageB.locator('.conexao-par button.btn--primario').click()
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('planos')).length), {
      timeout: 30_000,
    })
    .toBe(1)

  // B apaga o plano — deve ter sucesso (o registo existe na base central).
  const apagou = await pageB.evaluate(async () => {
    try {
      await window.__db!.remover('planos', '10-2026')
      return true
    } catch {
      return false
    }
  })
  expect(apagou).toBe(true)

  // A sincroniza de novo e deixa de ver o plano.
  await pageA.locator('.conexao-par button.btn--primario').click()
  await expect
    .poll(async () => pageA.evaluate(async () => (await window.__db!.listar('planos')).length), {
      timeout: 30_000,
    })
    .toBe(0)

  await ctxA.close()
  await ctxB.close()
})

test('funde dados criados antes de emparelhar (merge)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  // A cria uma conta enquanto ainda NÃO está emparelhado.
  await pageA.goto('/conexao')
  await pageA.waitForLoadState('networkidle')
  await pageA.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 100000,
      nome: 'Conta A',
    })
  })

  // B cria uma conta enquanto ainda NÃO está emparelhado.
  await pageB.goto('/conexao')
  await pageB.waitForLoadState('networkidle')
  await pageB.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 200000,
      nome: 'Conta B',
    })
  })

  // Cada um tem a sua conta local.
  expect(await pageA.evaluate(async () => (await window.__db!.listar('contas')).length)).toBe(1)
  expect(await pageB.evaluate(async () => (await window.__db!.listar('contas')).length)).toBe(1)

  // B emparelha com A.
  let codigoA = ''
  await expect
    .poll(async () => (codigoA = (await pageA.locator('.codigo-conexao').textContent())!.trim()), {
      timeout: 15_000,
    })
    .toMatch(/^[A-Z2-9]{6}$/)
  await pageB.fill('#conexao-codigo', codigoA)
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)

  // Ambos sincronizam.
  await pageA.locator('.conexao-par button.btn--primario').first().click()
  await pageB.locator('.conexao-par button.btn--primario').first().click()

  // Merge: os dois passam a ter as duas contas (nenhuma foi perdida).
  await expect
    .poll(async () => pageA.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(2)
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 30_000,
    })
    .toBe(2)

  const nomesA = await pageA.evaluate(async () =>
    (await window.__db!.listar('contas')).map((c) => c.nome).sort(),
  )
  const nomesB = await pageB.evaluate(async () =>
    (await window.__db!.listar('contas')).map((c) => c.nome).sort(),
  )
  expect(nomesA).toEqual(['Conta A', 'Conta B'])
  expect(nomesB).toEqual(['Conta A', 'Conta B'])

  await ctxA.close()
  await ctxB.close()
})
