import { esperarDados, expect, test } from './ajudantes'

test('sem internet: mostra a última fotografia e não deixa escrever', async ({ page, context }) => {
  await page.evaluate(async () =>
    window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 1000,
      nome: 'Conta Offline',
    }),
  )

  await context.setOffline(true)
  await expect(page.locator('.aviso-offline')).toBeVisible()

  const resultado = await page.evaluate(async () => {
    const nomes = (await window.__db!.listar('contas')).map((c) => c.nome)
    let erro = ''
    try {
      await window.__db!.criar('planos', { mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
    } catch (e) {
      erro = (e as Error).message
    }
    return { nomes, erro }
  })
  expect(resultado.nomes).toEqual(['Conta Offline'])
  expect(resultado.erro).toContain('só-leitura')

  await context.setOffline(false)
})

test('abre a fotografia guardada no browser quando o servidor não responde', async ({ page }) => {
  await page.evaluate(async () =>
    window.__db!.criar('contas', {
      moeda: 'Euro',
      sigla_da_moeda: 'EUR',
      tipo_de_conta: 'Ordem',
      iban_id: 'PT50',
      valor: 1000,
      nome: 'Guardada no Browser',
    }),
  )

  // Sem acesso à API: a app tem de abrir com a cópia guardada no OPFS.
  await page.route('**/api/**', (rota) => rota.abort('internetdisconnected'))
  await page.reload()
  await esperarDados(page)
  const nomes = await page.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.nome))
  expect(nomes).toEqual(['Guardada no Browser'])
  await expect(page.locator('.topo')).toBeVisible()
})
