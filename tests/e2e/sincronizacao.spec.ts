import { expect, test } from '@playwright/test'
import { esperarChaveSync, gerarChaveSync, gerarConvite } from './ajudantes'

test('sincroniza dados entre dois dispositivos (base central + E2E)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageB.goto('/conexao')

  // B emparelha com A.
  await gerarChaveSync(pageA)
  await pageB.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  // A recarrega para ver o emparelhamento (o estado não é empurrado em tempo real).
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)
  // A partilha a chave de sincronização automaticamente com os pares.
  await esperarChaveSync(pageB)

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

  // B vê a conta automaticamente (sem botões de sincronizar): a leitura vai à
  // base central (fonte de verdade) e a réplica local é refrescada em segundo plano.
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

  await gerarChaveSync(pageA)
  await pageB.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)
  // A partilha a chave de sincronização automaticamente com os pares.
  await esperarChaveSync(pageB)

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

  // B e C emparelham com A. O emparelhamento é transitivo: ao emparelhar com A,
  // C fica automaticamente ligado também a B (que já estava emparelhado com A).
  await gerarChaveSync(pageA)
  await pageB.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageC.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageC.click('button:has-text("Emparelhar")')
  // C fica ligado a A e a B (transitivo).
  await expect(pageC.locator('.conexao-par')).toHaveCount(2)

  // A recarrega para ver os dois pares.
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(2)
  // A partilha a chave de sincronização automaticamente com os pares.
  await esperarChaveSync(pageB)
  await esperarChaveSync(pageC)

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

  // A sincronização é automática: B e C recebem a conta criada por A.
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


  // A emparelha com B.
  await pageA.fill('#conexao-codigo', await gerarConvite(pageB))
  await pageA.click('button:has-text("Emparelhar")')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)

  // C emparelha com B: fica automaticamente ligado também a A (transitivo).
  await pageC.fill('#conexao-codigo', await gerarConvite(pageB))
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

  await gerarChaveSync(pageA)
  await pageB.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)
  // A partilha a chave de sincronização automaticamente com os pares.
  await esperarChaveSync(pageB)

  // A cria um plano (chave textual `mes_ano`).
  await pageA.evaluate(async () => {
    await window.__db!.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
  })

  // B recebe o plano automaticamente.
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

  // A recebe a remoção automaticamente e deixa de ver o plano.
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
  await gerarChaveSync(pageA)
  await pageB.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)

  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)
  // A partilha a chave de sincronização automaticamente com os pares.
  await esperarChaveSync(pageB)

  // A sincronização é automática (merge): os dois passam a ter as duas contas.
  await expect
    .poll(async () => pageA.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 60_000,
    })
    .toBe(2)
  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 60_000,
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

test('sincroniza históricos grandes em lotes (mais de 200 eventos)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await pageA.waitForFunction(() => Boolean(window.__db))
  // A cria 450 contas antes de emparelhar: o envio tem de ser feito em lotes.
  await pageA.evaluate(async () => {
    for (let i = 0; i < 450; i += 1) {
      await window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: `PT${i}`,
        valor: 100,
        nome: `Conta ${i}`,
      })
    }
  })
  await pageB.goto('/conexao')

  await gerarChaveSync(pageA)
  await pageB.fill('#conexao-codigo', await gerarConvite(pageA))
  await pageB.click('button:has-text("Emparelhar")')
  await expect(pageB.locator('.conexao-par')).toHaveCount(1)
  await pageA.reload()
  await pageA.waitForLoadState('networkidle')
  await expect(pageA.locator('.conexao-par')).toHaveCount(1)
  await esperarChaveSync(pageB)

  await expect
    .poll(async () => pageB.evaluate(async () => (await window.__db!.listar('contas')).length), {
      timeout: 60_000,
    })
    .toBe(450)

  await ctxA.close()
  await ctxB.close()
})

test('importa a chave de sincronização à mão (e recusa chaves inválidas)', async ({ browser }) => {
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  await pageA.goto('/conexao')
  await gerarChaveSync(pageA)
  const chave = (await pageA.locator('.codigo-chave-sync').textContent())!.trim()

  await pageB.goto('/conexao')
  await pageB.fill('#conexao-chave', 'isto-nao-e-uma-chave')
  await pageB.click('button:has-text("Guardar chave")')
  await expect(pageB.locator('.codigo-chave-sync')).toHaveCount(0)

  await pageB.fill('#conexao-chave', chave.toUpperCase())
  await pageB.click('button:has-text("Guardar chave")')
  await expect(pageB.locator('.codigo-chave-sync')).toHaveText(chave)
  await expect(pageB.locator('#conexao-chave')).toHaveValue('')

  await ctxA.close()
  await ctxB.close()
})
